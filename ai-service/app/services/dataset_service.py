from __future__ import annotations

import collections
import hashlib
import json
import logging
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image

from app.config import (
    DEFAULT_ZIP_PATH,
    PLANT_CLASSES_PATH,
    PLANT_IMAGE_SIZE,
    PREPARED_DATASET_DIR,
    RANDOM_SEED,
    RAW_DATASET_DIR,
    REPORTS_DIR,
)

logger = logging.getLogger(__name__)
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def parse_plantvillage_label(raw_label: str) -> Tuple[str, str, bool]:
    """Parse 'Crop___Disease_name' folder name into human-readable crop, condition, and healthy flag."""
    if "___" in raw_label:
        crop_raw, cond_raw = raw_label.split("___", 1)
    else:
        crop_raw, cond_raw = "Unknown", raw_label
    crop_clean = crop_raw.replace("_", " ").replace("  ", " ").strip()
    cond_clean = cond_raw.replace("_", " ").replace("  ", " ").strip()
    is_healthy = cond_clean.casefold() == "healthy"
    return crop_clean, cond_clean, is_healthy


def compute_dhash(img: Image.Image, hash_size: int = 8) -> int:
    """Compute 64-bit difference hash (dHash) for near-duplicate perceptual detection."""
    gray = img.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.BILINEAR)
    arr = np.asarray(gray, dtype=np.int16)
    diff = arr[:, 1:] > arr[:, :-1]
    bits = diff.flatten()
    val = 0
    for b in bits:
        val = (val << 1) | int(b)
    return val


def extract_dataset_zip(zip_path: Path = DEFAULT_ZIP_PATH, extract_dir: Path = RAW_DATASET_DIR, force: bool = False) -> Path:
    """Safely extract dataset ZIP into ai-service/dataset/raw without overwriting existing app files."""
    if not zip_path.is_file():
        raise FileNotFoundError(f"Dataset ZIP not found at {zip_path}")

    marker = extract_dir / ".extracted_ok"
    if marker.is_file() and not force:
        logger.info("Dataset already extracted at %s (skipping re-extraction).", extract_dir)
        return extract_dir

    extract_dir.mkdir(parents=True, exist_ok=True)
    base_resolved = extract_dir.resolve()

    logger.info("Extracting %s -> %s ...", zip_path.name, extract_dir)
    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in zf.infolist():
            target = (extract_dir / member.filename).resolve()
            if not str(target).startswith(str(base_resolved)):
                raise ValueError(f"Unsafe path in ZIP archive: {member.filename}")
        zf.extractall(extract_dir)

    marker.write_text("ok", encoding="utf-8")
    logger.info("Extraction complete.")
    return extract_dir


def discover_variants(raw_dir: Path) -> Dict[str, Dict[str, List[Path]]]:
    """Discover dataset sub-variants (e.g., color, grayscale, segmented) and their class folders."""
    variants: Dict[str, Dict[str, List[Path]]] = {}

    for p in sorted(raw_dir.rglob("*")):
        if not p.is_file():
            continue
        if p.name.startswith("."):
            continue
        ext = p.suffix.lower()
        if ext not in IMAGE_EXTENSIONS:
            continue
        rel = p.relative_to(raw_dir)
        parts = rel.parts
        if len(parts) >= 3:
            variant = parts[-3]
            cls_name = parts[-2]
        elif len(parts) == 2:
            variant = "default"
            cls_name = parts[0]
        else:
            variant = "default"
            cls_name = "uncategorized"
        variants.setdefault(variant, {}).setdefault(cls_name, []).append(p)

    return variants


class _UnionFind:
    def __init__(self, n: int) -> None:
        self.parent = list(range(n))

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: int, b: int) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra


def _specimen_stem(filename: str) -> str:
    """Extract normalized PlantVillage specimen ID suffix if present after '___'."""
    stem = Path(filename).stem
    if "___" in stem:
        suffix = stem.split("___", 1)[1]
        suffix = re.sub(r"(_flip.*|_rot.*|_aug.*|\(\d+\))$", "", suffix, flags=re.IGNORECASE)
        return suffix.strip().lower()
    return stem.lower()


@dataclass
class AuditRecord:
    orig_path: Path
    prepared_path: Path
    class_name: str
    crop: str
    condition: str
    is_healthy: bool
    width: int
    height: int
    img_format: str
    sha256: str
    dhash: int
    specimen_key: str


def prepare_and_split_dataset(
    zip_path: Path = DEFAULT_ZIP_PATH,
    raw_dir: Path = RAW_DATASET_DIR,
    prepared_dir: Path = PREPARED_DATASET_DIR,
    reports_dir: Path = REPORTS_DIR,
    image_size: int = PLANT_IMAGE_SIZE,
    seed: int = RANDOM_SEED,
    preferred_variant: str = "color",
    force_extract: bool = False,
) -> Dict[str, Any]:
    """Full dataset audit, deduplication/grouping, resizing, split generation, and reporting."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import pandas as pd
    from sklearn.model_selection import StratifiedGroupKFold

    extract_dataset_zip(zip_path=zip_path, extract_dir=raw_dir, force=force_extract)
    variants = discover_variants(raw_dir)
    if not variants:
        raise RuntimeError(f"No image folders found inside {raw_dir}")

    variant_summary = {
        v: {"classes": len(cls_map), "files": sum(len(paths) for paths in cls_map.values())}
        for v, cls_map in variants.items()
    }
    logger.info("Discovered dataset variants: %s", variant_summary)

    selected_variant = preferred_variant if preferred_variant in variants else next(iter(variants))
    class_map = variants[selected_variant]
    sorted_classes = sorted(class_map.keys())
    class_to_idx = {cls_name: idx for idx, cls_name in enumerate(sorted_classes)}

    images_224_dir = prepared_dir / "images_224"
    images_224_dir.mkdir(parents=True, exist_ok=True)
    reports_dir.mkdir(parents=True, exist_ok=True)

    valid_records: List[AuditRecord] = []
    corrupted_files: List[Dict[str, str]] = []
    dimension_counter: collections.Counter = collections.Counter()
    format_counter: collections.Counter = collections.Counter()
    non_standard_files: List[str] = []

    logger.info("Validating and resizing %s images to %dx%d ...", selected_variant, image_size, image_size)

    for cls_name in sorted_classes:
        cls_out_dir = images_224_dir / cls_name
        cls_out_dir.mkdir(parents=True, exist_ok=True)
        crop, condition, is_healthy = parse_plantvillage_label(cls_name)

        for src_path in sorted(class_map[cls_name]):
            if src_path.suffix.lower() != ".jpg":
                non_standard_files.append(str(src_path.relative_to(raw_dir)))

            try:
                raw_bytes = src_path.read_bytes()
                if not raw_bytes:
                    corrupted_files.append({"file": str(src_path.relative_to(raw_dir)), "reason": "Empty 0-byte file"})
                    continue
                sha = hashlib.sha256(raw_bytes).hexdigest()

                with Image.open(src_path) as im:
                    im_format = (im.format or "UNKNOWN").upper()
                    im.verify()

                with Image.open(src_path) as im2:
                    rgb = im2.convert("RGB")
                    w, h = rgb.size
                    if w < 32 or h < 32:
                        corrupted_files.append(
                            {"file": str(src_path.relative_to(raw_dir)), "reason": f"Dimensions too small: {w}x{h}"}
                        )
                        continue
                    dimension_counter[f"{w}x{h}"] += 1
                    format_counter[im_format] += 1
                    dh = compute_dhash(rgb)

                    out_name = f"{src_path.stem}.jpg"
                    out_path = cls_out_dir / out_name
                    if not out_path.is_file():
                        resized = rgb.resize((image_size, image_size), Image.Resampling.BILINEAR)
                        resized.save(out_path, format="JPEG", quality=95)

                valid_records.append(
                    AuditRecord(
                        orig_path=src_path,
                        prepared_path=out_path,
                        class_name=cls_name,
                        crop=crop,
                        condition=condition,
                        is_healthy=is_healthy,
                        width=w,
                        height=h,
                        img_format=im_format,
                        sha256=sha,
                        dhash=dh,
                        specimen_key=f"{cls_name}::{_specimen_stem(src_path.name)}",
                    )
                )
            except Exception as exc:
                corrupted_files.append(
                    {"file": str(src_path.relative_to(raw_dir)), "reason": str(exc)}
                )

    n = len(valid_records)
    logger.info("Validated %d valid images; %d corrupted/unreadable.", n, len(corrupted_files))

    # Duplicate & near-duplicate detection + leakage-free grouping
    uf = _UnionFind(n)
    sha_buckets: Dict[str, List[int]] = collections.defaultdict(list)
    specimen_buckets: Dict[str, List[int]] = collections.defaultdict(list)
    dhash_prefix_buckets: Dict[Tuple[str, int], List[int]] = collections.defaultdict(list)

    for idx, rec in enumerate(valid_records):
        sha_buckets[rec.sha256].append(idx)
        specimen_buckets[rec.specimen_key].append(idx)
        # Split 64-bit dhash into 4 16-bit bands for fast Hamming<=3 candidate search within class
        for band in range(4):
            band_val = (rec.dhash >> (band * 16)) & 0xFFFF
            dhash_prefix_buckets[(f"{rec.class_name}:{band}", band_val)].append(idx)

    exact_duplicate_groups = 0
    exact_duplicate_images = 0
    for idxs in sha_buckets.values():
        if len(idxs) > 1:
            exact_duplicate_groups += 1
            exact_duplicate_images += len(idxs) - 1
            for other in idxs[1:]:
                uf.union(idxs[0], other)

    for idxs in specimen_buckets.values():
        if len(idxs) > 1:
            for other in idxs[1:]:
                uf.union(idxs[0], other)

    near_dup_pairs = 0
    checked_pairs = set()
    for idxs in dhash_prefix_buckets.values():
        if len(idxs) < 2 or len(idxs) > 200:
            continue
        for i in range(len(idxs)):
            a = idxs[i]
            for j in range(i + 1, len(idxs)):
                b = idxs[j]
                pair = (min(a, b), max(a, b))
                if pair in checked_pairs:
                    continue
                checked_pairs.add(pair)
                if (valid_records[a].dhash ^ valid_records[b].dhash).bit_count() <= 3:
                    near_dup_pairs += 1
                    uf.union(a, b)

    groups = [uf.find(i) for i in range(n)]
    labels = [class_to_idx[r.class_name] for r in valid_records]

    # 20-fold StratifiedGroupKFold -> 14 folds (70%) train, 3 folds (15%) val, 3 folds (15%) test
    sgkf = StratifiedGroupKFold(n_splits=20, shuffle=True, random_state=seed)
    split_names = [""] * n
    for fold_idx, (_, fold_val_idx) in enumerate(sgkf.split(np.zeros(n), labels, groups)):
        target_split = "train" if fold_idx < 14 else ("val" if fold_idx < 17 else "test")
        for idx in fold_val_idx:
            split_names[idx] = target_split

    train_groups = {groups[i] for i in range(n) if split_names[i] == "train"}
    val_groups = {groups[i] for i in range(n) if split_names[i] == "val"}
    test_groups = {groups[i] for i in range(n) if split_names[i] == "test"}
    assert not (train_groups & val_groups), "Group leakage detected between train and val!"
    assert not (train_groups & test_groups), "Group leakage detected between train and test!"
    assert not (val_groups & test_groups), "Group leakage detected between val and test!"

    rows = []
    for idx, rec in enumerate(valid_records):
        rows.append(
            {
                "split": split_names[idx],
                "image_path": str(rec.prepared_path),
                "raw_path": str(rec.orig_path),
                "class_name": rec.class_name,
                "class_idx": class_to_idx[rec.class_name],
                "crop": rec.crop,
                "condition": rec.condition,
                "is_healthy": rec.is_healthy,
                "width": rec.width,
                "height": rec.height,
                "format": rec.img_format,
                "sha256": rec.sha256,
                "group_id": groups[idx],
            }
        )

    df = pd.DataFrame(rows)
    for split in ("train", "val", "test"):
        sub = df[df["split"] == split].drop(columns=["split"])
        sub.to_csv(prepared_dir / f"{split}.csv", index=False)

    PLANT_CLASSES_PATH.parent.mkdir(parents=True, exist_ok=True)
    with PLANT_CLASSES_PATH.open("w", encoding="utf-8") as f:
        json.dump(
            {
                "class_to_idx": class_to_idx,
                "idx_to_class": {str(v): k for k, v in class_to_idx.items()},
                "classes": [
                    {
                        "index": class_to_idx[c],
                        "raw_label": c,
                        "crop": parse_plantvillage_label(c)[0],
                        "condition": parse_plantvillage_label(c)[1],
                        "is_healthy": parse_plantvillage_label(c)[2],
                    }
                    for c in sorted_classes
                ],
            },
            f,
            indent=2,
        )

    class_counts = df["class_name"].value_counts().reindex(sorted_classes, fill_value=0)
    split_counts_by_class = (
        df.groupby(["class_name", "split"]).size().unstack(fill_value=0).reindex(sorted_classes, fill_value=0)
    )

    min_count = int(class_counts.min())
    max_count = int(class_counts.max())
    imbalance_ratio = round(max_count / max(1, min_count), 2)

    class_distribution = []
    for cls_name in sorted_classes:
        cnt = int(class_counts[cls_name])
        crop, cond, is_h = parse_plantvillage_label(cls_name)
        class_distribution.append(
            {
                "class_name": cls_name,
                "crop": crop,
                "condition": cond,
                "is_healthy": is_h,
                "total": cnt,
                "pct": round((cnt / max(1, n)) * 100, 2),
                "train": int(split_counts_by_class.loc[cls_name].get("train", 0)),
                "val": int(split_counts_by_class.loc[cls_name].get("val", 0)),
                "test": int(split_counts_by_class.loc[cls_name].get("test", 0)),
            }
        )

    # Save horizontal bar plot of class distribution
    fig, ax = plt.subplots(figsize=(12, 11))
    ordered = sorted(class_distribution, key=lambda x: x["total"])
    names = [f"{item['crop']} - {item['condition']}" for item in ordered]
    totals = [item["total"] for item in ordered]
    colors = ["#2e7d32" if item["is_healthy"] else "#d97706" for item in ordered]
    ax.barh(names, totals, color=colors)
    ax.set_xlabel("Image Count (Canonical Color Variant)")
    ax.set_title(f"PlantVillage Class Distribution ({len(sorted_classes)} Classes, Imbalance {imbalance_ratio}x)")
    ax.grid(axis="x", linestyle="--", alpha=0.4)
    plt.tight_layout()
    plot_path = reports_dir / "class_distribution.png"
    fig.savefig(plot_path, dpi=150)
    plt.close(fig)

    report = {
        "zip_source": str(zip_path.name),
        "discovered_variants": variant_summary,
        "selected_canonical_variant": selected_variant,
        "variant_selection_reason": (
            "The archive contains three paired representations of the same PlantVillage specimens "
            "(color, grayscale, segmented). Using only 'color' prevents cross-representation data leakage "
            "and matches real RGB smartphone uploads from farmers."
        ),
        "total_valid_images": n,
        "corrupted_images_count": len(corrupted_files),
        "corrupted_files": corrupted_files[:50],
        "non_jpg_files": non_standard_files,
        "image_formats": dict(format_counter),
        "top_original_dimensions": dict(dimension_counter.most_common(10)),
        "target_input_size": [image_size, image_size],
        "exact_duplicate_groups": exact_duplicate_groups,
        "exact_duplicate_extra_images": exact_duplicate_images,
        "near_duplicate_pairs_detected": near_dup_pairs,
        "unique_leakage_groups": len(set(groups)),
        "num_classes": len(sorted_classes),
        "species_count": len({parse_plantvillage_label(c)[0] for c in sorted_classes}),
        "split_sizes": {
            "train": int((df["split"] == "train").sum()),
            "val": int((df["split"] == "val").sum()),
            "test": int((df["split"] == "test").sum()),
        },
        "class_imbalance": {
            "min_class": str(class_counts.idxmin()),
            "min_count": min_count,
            "max_class": str(class_counts.idxmax()),
            "max_count": max_count,
            "imbalance_ratio": imbalance_ratio,
            "minority_classes_under_500": [c["class_name"] for c in class_distribution if c["total"] < 500],
            "majority_classes_over_3000": [c["class_name"] for c in class_distribution if c["total"] > 3000],
        },
        "random_seed": seed,
        "class_distribution": class_distribution,
    }

    (reports_dir / "dataset_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    md_lines = [
        "# AgriSentinel AI — Dataset Preparation Report",
        "",
        f"- **Canonical Variant Selected:** `{selected_variant}` ({n:,} valid RGB images across {len(sorted_classes)} classes / {report['species_count']} plant species)",
        f"- **All Archive Variants:** {variant_summary}",
        f"- **Corrupted / Unreadable Images:** {len(corrupted_files)}",
        f"- **Non-JPG Files Detected:** {non_standard_files}",
        f"- **Exact Duplicate Groups (SHA-256):** {exact_duplicate_groups} ({exact_duplicate_images} extra copies kept in same split)",
        f"- **Near-Duplicate Pairs (dHash <= 3 bits):** {near_dup_pairs} (kept in same split)",
        f"- **Splits (Grouped Stratified, Seed={seed}):** Train={report['split_sizes']['train']:,}, Val={report['split_sizes']['val']:,}, Test={report['split_sizes']['test']:,}",
        f"- **Class Imbalance Ratio:** {imbalance_ratio}x (`{report['class_imbalance']['min_class']}` = {min_count} vs `{report['class_imbalance']['max_class']}` = {max_count})",
        "",
        "## Per-Class Distribution",
        "",
        "| Class | Crop | Condition | Total | % | Train | Val | Test |",
        "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for item in class_distribution:
        md_lines.append(
            f"| `{item['class_name']}` | {item['crop']} | {item['condition']} | {item['total']} | {item['pct']}% | {item['train']} | {item['val']} | {item['test']} |"
        )
    (reports_dir / "dataset_report.md").write_text("\n".join(md_lines), encoding="utf-8")
    logger.info("Saved dataset report to %s", reports_dir)
    return report
