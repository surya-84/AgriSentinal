from __future__ import annotations

import json
import logging
import random
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset
from torchvision import models, transforms

from app.config import (
    MODELS_DIR,
    PLANT_CONFIDENCE_THRESHOLD,
    PLANT_IMAGE_SIZE,
    PLANT_LOW_CONFIDENCE_THRESHOLD,
    PLANT_METADATA_PATH,
    PLANT_MODEL_PATH,
    PLANT_MODEL_VERSION,
    PREPARED_DATASET_DIR,
    RANDOM_SEED,
    REPORTS_DIR,
)

logger = logging.getLogger(__name__)

IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]

SUPPORTED_ARCHITECTURES = ("efficientnet_b0", "mobilenet_v3_large", "resnet50")


def set_seed(seed: int = RANDOM_SEED) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def get_transforms(image_size: int = PLANT_IMAGE_SIZE) -> Tuple[transforms.Compose, transforms.Compose]:
    """Return (train_transform_with_augmentation, deterministic_eval_transform)."""
    train_tf = transforms.Compose(
        [
            transforms.Resize((image_size, image_size)),
            transforms.RandomHorizontalFlip(p=0.5),
            transforms.RandomVerticalFlip(p=0.3),
            transforms.RandomRotation(degrees=20),
            transforms.RandomAffine(degrees=0, translate=(0.06, 0.06), scale=(0.9, 1.1)),
            transforms.ColorJitter(brightness=0.18, contrast=0.18, saturation=0.18, hue=0.03),
            transforms.ToTensor(),
            transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
        ]
    )
    eval_tf = transforms.Compose(
        [
            transforms.Resize((image_size, image_size)),
            transforms.ToTensor(),
            transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
        ]
    )
    return train_tf, eval_tf


class PlantManifestDataset(Dataset):
    def __init__(self, csv_path: Path, transform: transforms.Compose) -> None:
        import pandas as pd
        self.df = pd.read_csv(csv_path)
        self.transform = transform
        self.paths = self.df["image_path"].tolist()
        self.labels = self.df["class_idx"].astype(int).tolist()

    def __len__(self) -> int:
        return len(self.paths)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, int]:
        with Image.open(self.paths[idx]) as img:
            rgb = img.convert("RGB")
        return self.transform(rgb), self.labels[idx]


def build_model(architecture: str, num_classes: int, pretrained: bool = True) -> nn.Module:
    """Build pretrained transfer-learning model and replace its classification head."""
    arch = architecture.lower()
    if arch == "efficientnet_b0":
        weights = models.EfficientNet_B0_Weights.IMAGENET1K_V1 if pretrained else None
        model = models.efficientnet_b0(weights=weights)
        in_features = model.classifier[1].in_features
        model.classifier = nn.Sequential(
            nn.Dropout(p=0.3, inplace=True),
            nn.Linear(in_features, num_classes),
        )
        return model

    if arch == "mobilenet_v3_large":
        weights = models.MobileNet_V3_Large_Weights.IMAGENET1K_V2 if pretrained else None
        model = models.mobilenet_v3_large(weights=weights)
        in_features = model.classifier[3].in_features
        model.classifier[3] = nn.Linear(in_features, num_classes)
        return model

    if arch == "resnet50":
        weights = models.ResNet50_Weights.IMAGENET1K_V2 if pretrained else None
        model = models.resnet50(weights=weights)
        in_features = model.fc.in_features
        model.fc = nn.Sequential(
            nn.Dropout(p=0.3),
            nn.Linear(in_features, num_classes),
        )
        return model

    raise ValueError(f"Unsupported architecture '{architecture}'. Choose from {SUPPORTED_ARCHITECTURES}.")


def set_backbone_trainable(model: nn.Module, architecture: str, mode: str) -> None:
    """Control layer freezing: mode='head_only' or 'fine_tune'."""
    arch = architecture.lower()
    for p in model.parameters():
        p.requires_grad = False

    if mode == "head_only":
        head = model.fc if arch == "resnet50" else model.classifier
        for p in head.parameters():
            p.requires_grad = True
        return

    if mode == "fine_tune":
        if arch == "efficientnet_b0":
            # Unfreeze top 4 feature blocks + classifier
            for block in list(model.features.children())[-4:]:
                for p in block.parameters():
                    p.requires_grad = True
            for p in model.classifier.parameters():
                p.requires_grad = True
        elif arch == "mobilenet_v3_large":
            for block in list(model.features.children())[-5:]:
                for p in block.parameters():
                    p.requires_grad = True
            for p in model.classifier.parameters():
                p.requires_grad = True
        elif arch == "resnet50":
            for layer in (model.layer3, model.layer4, model.fc):
                for p in layer.parameters():
                    p.requires_grad = True
        return

    raise ValueError(f"Unknown trainable mode: {mode}")


def benchmark_candidate_architectures(num_classes: int = 38) -> List[Dict[str, Any]]:
    """Measure parameter counts and single-image CPU/GPU forward latency across candidate models."""
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    dummy = torch.randn(1, 3, PLANT_IMAGE_SIZE, PLANT_IMAGE_SIZE, device=device)
    rows = []

    for arch in SUPPORTED_ARCHITECTURES:
        m = build_model(arch, num_classes=num_classes, pretrained=False).to(device).eval()
        total_params = sum(p.numel() for p in m.parameters())
        with torch.no_grad():
            for _ in range(3):
                _ = m(dummy)
            if device.type == "cuda":
                torch.cuda.synchronize()
            t0 = time.perf_counter()
            for _ in range(20):
                _ = m(dummy)
            if device.type == "cuda":
                torch.cuda.synchronize()
            avg_ms = ((time.perf_counter() - t0) / 20.0) * 1000.0
        rows.append(
            {
                "architecture": arch,
                "total_params": total_params,
                "params_millions": round(total_params / 1e6, 2),
                "avg_inference_ms": round(avg_ms, 2),
                "device": str(device),
            }
        )
    return rows


def _run_epoch(
    model: nn.Module,
    loader: DataLoader,
    criterion: nn.Module,
    device: torch.device,
    optimizer: Optional[torch.optim.Optimizer] = None,
    scaler: Optional[torch.amp.GradScaler] = None,
) -> Tuple[float, float, float]:
    from sklearn.metrics import accuracy_score, f1_score
    is_train = optimizer is not None
    model.train() if is_train else model.eval()
    total_loss = 0.0
    all_preds: List[int] = []
    all_targets: List[int] = []
    use_amp = device.type == "cuda"

    ctx = torch.enable_grad() if is_train else torch.no_grad()
    with ctx:
        for images, targets in loader:
            images = images.to(device, non_blocking=True)
            targets = targets.to(device, non_blocking=True)

            if is_train:
                optimizer.zero_grad(set_to_none=True)

            with torch.amp.autocast(device_type=device.type, enabled=use_amp):
                logits = model(images)
                loss = criterion(logits, targets)

            if is_train:
                if scaler is not None and use_amp:
                    scaler.scale(loss).backward()
                    scaler.step(optimizer)
                    scaler.update()
                else:
                    loss.backward()
                    optimizer.step()

            total_loss += float(loss.item()) * images.size(0)
            preds = logits.argmax(dim=1).detach().cpu().tolist()
            all_preds.extend(preds)
            all_targets.extend(targets.detach().cpu().tolist())

    avg_loss = total_loss / max(1, len(all_targets))
    acc = float(accuracy_score(all_targets, all_preds))
    macro_f1 = float(f1_score(all_targets, all_preds, average="macro", zero_division=0))
    return avg_loss, acc, macro_f1


def plot_training_curves(history: List[Dict[str, Any]], out_path: Path) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    epochs = [h["epoch"] for h in history]
    train_loss = [h["train_loss"] for h in history]
    val_loss = [h["val_loss"] for h in history]
    train_acc = [h["train_acc"] * 100 for h in history]
    val_acc = [h["val_acc"] * 100 for h in history]

    fig, axes = plt.subplots(1, 2, figsize=(13, 5))

    axes[0].plot(epochs, train_loss, marker="o", label="Train Loss")
    axes[0].plot(epochs, val_loss, marker="s", label="Validation Loss")
    axes[0].set_title("Training vs Validation Loss")
    axes[0].set_xlabel("Epoch")
    axes[0].set_ylabel("Cross-Entropy Loss")
    axes[0].grid(True, linestyle="--", alpha=0.4)
    axes[0].legend()

    axes[1].plot(epochs, train_acc, marker="o", label="Train Accuracy (%)")
    axes[1].plot(epochs, val_acc, marker="s", label="Validation Accuracy (%)")
    axes[1].set_title("Training vs Validation Accuracy")
    axes[1].set_xlabel("Epoch")
    axes[1].set_ylabel("Accuracy (%)")
    axes[1].grid(True, linestyle="--", alpha=0.4)
    axes[1].legend()

    plt.tight_layout()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def train_plant_classifier(
    architecture: str = "efficientnet_b0",
    prepared_dir: Path = PREPARED_DATASET_DIR,
    models_dir: Path = MODELS_DIR,
    reports_dir: Path = REPORTS_DIR,
    head_epochs: int = 3,
    finetune_epochs: int = 8,
    batch_size: int = 64,
    num_workers: int = 4,
    patience: int = 4,
    seed: int = RANDOM_SEED,
) -> Dict[str, Any]:
    """Run two-stage transfer learning (head warmup -> selective fine-tuning) with early stopping."""
    set_seed(seed)
    models_dir.mkdir(parents=True, exist_ok=True)
    reports_dir.mkdir(parents=True, exist_ok=True)

    train_csv = prepared_dir / "train.csv"
    val_csv = prepared_dir / "val.csv"
    test_csv = prepared_dir / "test.csv"
    if not train_csv.is_file() or not val_csv.is_file():
        raise FileNotFoundError("Prepared train.csv / val.csv missing. Run training/prepare_dataset.py first.")

    import pandas as pd
    train_tf, eval_tf = get_transforms(PLANT_IMAGE_SIZE)
    train_ds = PlantManifestDataset(train_csv, transform=train_tf)
    val_ds = PlantManifestDataset(val_csv, transform=eval_tf)
    test_count = len(pd.read_csv(test_csv)) if test_csv.is_file() else 0

    class_names_df = train_ds.df[["class_idx", "class_name"]].drop_duplicates().sort_values("class_idx")
    idx_to_class = {int(row.class_idx): str(row.class_name) for _, row in class_names_df.iterrows()}
    num_classes = len(idx_to_class)

    # Smoothed inverse-sqrt class weights for handling imbalance cleanly
    counts = train_ds.df["class_idx"].value_counts().reindex(range(num_classes), fill_value=1).to_numpy(dtype=np.float32)
    weights_arr = 1.0 / np.sqrt(counts)
    weights_arr = weights_arr / weights_arr.mean()

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    pin_mem = device.type == "cuda"
    effective_workers = num_workers if len(train_ds) > 500 else 0

    train_loader = DataLoader(
        train_ds,
        batch_size=batch_size,
        shuffle=True,
        num_workers=effective_workers,
        pin_memory=pin_mem,
        persistent_workers=effective_workers > 0,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=batch_size,
        shuffle=False,
        num_workers=effective_workers,
        pin_memory=pin_mem,
        persistent_workers=effective_workers > 0,
    )

    arch_benchmarks = benchmark_candidate_architectures(num_classes=num_classes)
    logger.info("Architecture benchmarks: %s", arch_benchmarks)

    model = build_model(architecture, num_classes=num_classes, pretrained=True).to(device)
    class_weight_tensor = torch.tensor(weights_arr, dtype=torch.float32, device=device)
    criterion = nn.CrossEntropyLoss(weight=class_weight_tensor, label_smoothing=0.05)
    scaler = torch.amp.GradScaler("cuda", enabled=(device.type == "cuda"))

    history: List[Dict[str, Any]] = []
    best_val_score = -1.0
    best_val_loss = float("inf")
    best_epoch = 0
    best_state = None
    epochs_no_improve = 0
    epoch_counter = 0
    t_start = time.time()

    # Stage 1: Train classification head with frozen feature backbone
    logger.info("Stage 1: Training %s classification head for %d epochs on %s...", architecture, head_epochs, device)
    set_backbone_trainable(model, architecture, "head_only")
    opt_head = torch.optim.AdamW(filter(lambda p: p.requires_grad, model.parameters()), lr=1e-3, weight_decay=1e-4)

    for _ in range(head_epochs):
        epoch_counter += 1
        ep_t0 = time.time()
        tr_loss, tr_acc, tr_f1 = _run_epoch(model, train_loader, criterion, device, opt_head, scaler)
        va_loss, va_acc, va_f1 = _run_epoch(model, val_loader, criterion, device)
        row = {
            "epoch": epoch_counter,
            "stage": "head_warmup",
            "lr": opt_head.param_groups[0]["lr"],
            "train_loss": round(tr_loss, 4),
            "val_loss": round(va_loss, 4),
            "train_acc": round(tr_acc, 4),
            "val_acc": round(va_acc, 4),
            "train_macro_f1": round(tr_f1, 4),
            "val_macro_f1": round(va_f1, 4),
            "duration_sec": round(time.time() - ep_t0, 1),
        }
        history.append(row)
        logger.info(
            "Epoch %d [head] | train_loss=%.4f val_loss=%.4f | train_acc=%.4f val_acc=%.4f val_f1=%.4f (%.1fs)",
            epoch_counter, tr_loss, va_loss, tr_acc, va_acc, va_f1, row["duration_sec"],
        )
        if va_f1 > best_val_score:
            best_val_score = va_f1
            best_val_loss = va_loss
            best_epoch = epoch_counter
            best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}

    # Stage 2: Fine-tune top backbone blocks + head with LR scheduler & early stopping
    logger.info("Stage 2: Fine-tuning %s top layers for up to %d epochs...", architecture, finetune_epochs)
    set_backbone_trainable(model, architecture, "fine_tune")
    opt_ft = torch.optim.AdamW(filter(lambda p: p.requires_grad, model.parameters()), lr=2.5e-4, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(opt_ft, mode="max", factor=0.5, patience=1)

    for _ in range(finetune_epochs):
        epoch_counter += 1
        ep_t0 = time.time()
        tr_loss, tr_acc, tr_f1 = _run_epoch(model, train_loader, criterion, device, opt_ft, scaler)
        va_loss, va_acc, va_f1 = _run_epoch(model, val_loader, criterion, device)
        scheduler.step(va_f1)

        row = {
            "epoch": epoch_counter,
            "stage": "fine_tune",
            "lr": opt_ft.param_groups[0]["lr"],
            "train_loss": round(tr_loss, 4),
            "val_loss": round(va_loss, 4),
            "train_acc": round(tr_acc, 4),
            "val_acc": round(va_acc, 4),
            "train_macro_f1": round(tr_f1, 4),
            "val_macro_f1": round(va_f1, 4),
            "duration_sec": round(time.time() - ep_t0, 1),
        }
        history.append(row)
        logger.info(
            "Epoch %d [fine_tune] | train_loss=%.4f val_loss=%.4f | train_acc=%.4f val_acc=%.4f val_f1=%.4f (%.1fs)",
            epoch_counter, tr_loss, va_loss, tr_acc, va_acc, va_f1, row["duration_sec"],
        )

        if va_f1 > best_val_score + 1e-4:
            best_val_score = va_f1
            best_val_loss = va_loss
            best_epoch = epoch_counter
            best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            epochs_no_improve = 0
        else:
            epochs_no_improve += 1
            if epochs_no_improve >= patience:
                logger.info("Early stopping triggered after %d epochs without validation Macro-F1 improvement.", patience)
                break

    if best_state is None:
        best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}

    best_row = next((h for h in history if h["epoch"] == best_epoch), history[-1])
    total_time = round(time.time() - t_start, 1)

    checkpoint = {
        "architecture": architecture,
        "model_version": PLANT_MODEL_VERSION,
        "num_classes": num_classes,
        "idx_to_class": idx_to_class,
        "image_size": PLANT_IMAGE_SIZE,
        "mean": IMAGENET_MEAN,
        "std": IMAGENET_STD,
        "state_dict": best_state,
    }
    torch.save(checkpoint, PLANT_MODEL_PATH)

    (reports_dir / "training_history.json").write_text(json.dumps(history, indent=2), encoding="utf-8")
    plot_training_curves(history, reports_dir / "loss_accuracy_curves.png")

    metadata = {
        "model_name": f"AgriSentinel-{architecture}",
        "architecture": architecture,
        "model_version": PLANT_MODEL_VERSION,
        "framework": f"PyTorch {torch.__version__}",
        "device_trained_on": torch.cuda.get_device_name(0) if device.type == "cuda" else "CPU",
        "input_size": [3, PLANT_IMAGE_SIZE, PLANT_IMAGE_SIZE],
        "num_classes": num_classes,
        "dataset_variant": "color",
        "trained_on_samples": len(train_ds),
        "validated_on_samples": len(val_ds),
        "tested_on_samples": test_count,
        "best_epoch": best_epoch,
        "best_val_accuracy": best_row["val_acc"],
        "best_val_macro_f1": best_row["val_macro_f1"],
        "best_val_loss": round(best_val_loss, 4),
        "test_accuracy": None,
        "test_macro_f1": None,
        "training_duration_sec": total_time,
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "confidence_threshold": PLANT_CONFIDENCE_THRESHOLD,
        "low_confidence_threshold": PLANT_LOW_CONFIDENCE_THRESHOLD,
        "architecture_benchmarks": arch_benchmarks,
        "notes": "Two-stage transfer learning (frozen head warmup + selective fine-tuning) with smoothed inverse-sqrt class weights.",
    }
    PLANT_METADATA_PATH.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    logger.info("Saved best checkpoint (%s, epoch %d, val_acc=%.4f) -> %s", architecture, best_epoch, best_row["val_acc"], PLANT_MODEL_PATH)
    return metadata
