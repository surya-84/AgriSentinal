from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path
from typing import Any, Dict, List

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    precision_recall_fscore_support,
)
import torch
from torch.utils.data import DataLoader

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.config import (
    PLANT_IMAGE_SIZE,
    PLANT_METADATA_PATH,
    PLANT_MODEL_PATH,
    PREPARED_DATASET_DIR,
    REPORTS_DIR,
)
from app.services.dataset_service import parse_plantvillage_label
from app.services.training_service import PlantManifestDataset, build_model, get_transforms

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


def evaluate_on_test_set(
    model_path: Path = PLANT_MODEL_PATH,
    prepared_dir: Path = PREPARED_DATASET_DIR,
    reports_dir: Path = REPORTS_DIR,
    batch_size: int = 64,
    num_workers: int = 4,
) -> Dict[str, Any]:
    """Evaluate best saved model on the independent held-out test set ONLY."""
    test_csv = prepared_dir / "test.csv"
    if not test_csv.is_file():
        raise FileNotFoundError(f"Test manifest not found at {test_csv}")
    if not model_path.is_file():
        raise FileNotFoundError(f"Trained checkpoint not found at {model_path}")

    checkpoint = torch.load(model_path, map_location="cpu", weights_only=False)
    architecture = checkpoint["architecture"]
    num_classes = int(checkpoint["num_classes"])
    idx_to_class = {int(k): v for k, v in checkpoint["idx_to_class"].items()}
    class_names = [idx_to_class[i] for i in range(num_classes)]

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = build_model(architecture, num_classes=num_classes, pretrained=False)
    model.load_state_dict(checkpoint["state_dict"])
    model.to(device).eval()

    _, eval_tf = get_transforms(int(checkpoint.get("image_size", PLANT_IMAGE_SIZE)))
    test_ds = PlantManifestDataset(test_csv, transform=eval_tf)
    effective_workers = num_workers if len(test_ds) > 500 else 0
    test_loader = DataLoader(
        test_ds,
        batch_size=batch_size,
        shuffle=False,
        num_workers=effective_workers,
        pin_memory=(device.type == "cuda"),
    )

    all_preds: List[int] = []
    all_targets: List[int] = []
    all_confs: List[float] = []

    with torch.no_grad():
        for images, targets in test_loader:
            images = images.to(device, non_blocking=True)
            with torch.amp.autocast(device_type=device.type, enabled=(device.type == "cuda")):
                logits = model(images)
                probs = torch.softmax(logits, dim=1)
            confs, preds = probs.max(dim=1)
            all_preds.extend(preds.cpu().tolist())
            all_targets.extend(targets.tolist())
            all_confs.extend(confs.cpu().tolist())

    test_acc = float(accuracy_score(all_targets, all_preds))
    prec_macro, rec_macro, f1_macro, _ = precision_recall_fscore_support(
        all_targets, all_preds, average="macro", zero_division=0
    )
    prec_weighted, rec_weighted, f1_weighted, _ = precision_recall_fscore_support(
        all_targets, all_preds, average="weighted", zero_division=0
    )

    cls_report = classification_report(
        all_targets,
        all_preds,
        labels=list(range(num_classes)),
        target_names=class_names,
        output_dict=True,
        zero_division=0,
    )

    cm = confusion_matrix(all_targets, all_preds, labels=list(range(num_classes)))
    cm_norm = cm.astype(np.float64) / np.maximum(1, cm.sum(axis=1, keepdims=True))

    reports_dir.mkdir(parents=True, exist_ok=True)
    fig, ax = plt.subplots(figsize=(18, 15))
    short_labels = [f"{parse_plantvillage_label(c)[0]}: {parse_plantvillage_label(c)[1]}"[:34] for c in class_names]
    sns.heatmap(
        cm_norm,
        ax=ax,
        cmap="Greens",
        xticklabels=short_labels,
        yticklabels=short_labels,
        cbar_kws={"label": "Recall (Row-Normalized)"},
    )
    ax.set_xlabel("Predicted Class")
    ax.set_ylabel("True Class")
    ax.set_title(f"AgriSentinel Test Confusion Matrix ({architecture}, Test Acc={test_acc*100:.2f}%)")
    plt.xticks(rotation=90, fontsize=7)
    plt.yticks(rotation=0, fontsize=7)
    plt.tight_layout()
    fig.savefig(reports_dir / "confusion_matrix.png", dpi=160)
    plt.close(fig)

    per_class = []
    for i, cname in enumerate(class_names):
        m = cls_report[cname]
        per_class.append(
            {
                "class_name": cname,
                "precision": round(float(m["precision"]), 4),
                "recall": round(float(m["recall"]), 4),
                "f1_score": round(float(m["f1-score"]), 4),
                "support": int(m["support"]),
            }
        )

    struggling_classes = sorted(per_class, key=lambda x: x["f1_score"])[:5]

    # Top off-diagonal confusions
    confused_pairs = []
    for i in range(num_classes):
        for j in range(num_classes):
            if i != j and cm[i, j] > 0:
                confused_pairs.append(
                    {
                        "true_class": class_names[i],
                        "predicted_class": class_names[j],
                        "count": int(cm[i, j]),
                    }
                )
    confused_pairs.sort(key=lambda x: x["count"], reverse=True)

    eval_report = {
        "architecture": architecture,
        "test_samples": len(all_targets),
        "test_accuracy": round(test_acc, 4),
        "macro_precision": round(float(prec_macro), 4),
        "macro_recall": round(float(rec_macro), 4),
        "macro_f1": round(float(f1_macro), 4),
        "weighted_precision": round(float(prec_weighted), 4),
        "weighted_recall": round(float(rec_weighted), 4),
        "weighted_f1": round(float(f1_weighted), 4),
        "mean_prediction_confidence": round(float(np.mean(all_confs)), 4),
        "struggling_classes_lowest_f1": struggling_classes,
        "top_misclassified_pairs": confused_pairs[:10],
        "per_class_metrics": per_class,
        "confusion_matrix": cm.tolist(),
    }

    (reports_dir / "test_evaluation_report.json").write_text(json.dumps(eval_report, indent=2), encoding="utf-8")

    md = [
        "# AgriSentinel AI — Independent Test Set Evaluation Report",
        "",
        f"- **Architecture:** `{architecture}`",
        f"- **Independent Test Samples:** {len(all_targets):,}",
        f"- **Test Accuracy:** {test_acc * 100:.2f}%",
        f"- **Macro Precision / Recall / F1:** {prec_macro * 100:.2f}% / {rec_macro * 100:.2f}% / {f1_macro * 100:.2f}%",
        f"- **Weighted Precision / Recall / F1:** {prec_weighted * 100:.2f}% / {rec_weighted * 100:.2f}% / {f1_weighted * 100:.2f}%",
        "",
        "## Classes With Lowest Test F1-Score",
        "",
        "| Class | Precision | Recall | F1-Score | Support |",
        "| --- | ---: | ---: | ---: | ---: |",
    ]
    for item in struggling_classes:
        md.append(
            f"| `{item['class_name']}` | {item['precision']:.4f} | {item['recall']:.4f} | {item['f1_score']:.4f} | {item['support']} |"
        )
    md.extend(["", "## Top Misclassified Class Pairs", "", "| True Class | Predicted Class | Count |", "| --- | --- | ---: |"])
    for pair in confused_pairs[:10]:
        md.append(f"| `{pair['true_class']}` | `{pair['predicted_class']}` | {pair['count']} |")

    md.extend(["", "## Full Per-Class Test Metrics", "", "| Class | Precision | Recall | F1-Score | Support |", "| --- | ---: | ---: | ---: | ---: |"])
    for item in per_class:
        md.append(
            f"| `{item['class_name']}` | {item['precision']:.4f} | {item['recall']:.4f} | {item['f1_score']:.4f} | {item['support']} |"
        )

    (reports_dir / "test_evaluation_report.md").write_text("\n".join(md), encoding="utf-8")

    # Update model metadata with verified held-out test metrics
    if PLANT_METADATA_PATH.is_file():
        meta = json.loads(PLANT_METADATA_PATH.read_text(encoding="utf-8"))
        meta["test_accuracy"] = eval_report["test_accuracy"]
        meta["test_macro_f1"] = eval_report["macro_f1"]
        meta["tested_on_samples"] = eval_report["test_samples"]
        PLANT_METADATA_PATH.write_text(json.dumps(meta, indent=2), encoding="utf-8")

    logger.info("Test Evaluation complete: Test Acc=%.4f, Macro F1=%.4f", test_acc, f1_macro)
    return eval_report


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate trained plant classifier on independent test set.")
    parser.add_argument("--model-path", type=Path, default=PLANT_MODEL_PATH)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--num-workers", type=int, default=4)
    args = parser.parse_args()

    res = evaluate_on_test_set(model_path=args.model_path, batch_size=args.batch_size, num_workers=args.num_workers)
    summary = {k: v for k, v in res.items() if k not in ("confusion_matrix", "per_class_metrics")}
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
