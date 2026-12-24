from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

import torch
import torch.nn as nn
from torchvision import transforms

from app.config import (
    PLANT_CLASSES_PATH,
    PLANT_CONFIDENCE_THRESHOLD,
    PLANT_IMAGE_SIZE,
    PLANT_LOW_CONFIDENCE_THRESHOLD,
    PLANT_METADATA_PATH,
    PLANT_MODEL_PATH,
    PLANT_MODEL_VERSION,
)
from app.services.dataset_service import parse_plantvillage_label
from app.services.training_service import IMAGENET_MEAN, IMAGENET_STD, build_model

logger = logging.getLogger(__name__)


@dataclass
class LoadedPlantModel:
    model: nn.Module
    architecture: str
    model_name: str
    model_version: str
    device: torch.device
    idx_to_class: Dict[int, str]
    transform: transforms.Compose
    metadata: Dict[str, Any]


@lru_cache(maxsize=1)
def load_plant_model(model_path: str = str(PLANT_MODEL_PATH)) -> Optional[LoadedPlantModel]:
    """Thread-safe cached loader for the trained PyTorch plant classifier."""
    ckpt_path = Path(model_path)
    if not ckpt_path.is_file():
        logger.warning("Trained plant model checkpoint not found at %s", ckpt_path)
        return None

    try:
        ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=False)
        architecture = str(ckpt["architecture"])
        num_classes = int(ckpt["num_classes"])
        idx_to_class = {int(k): str(v) for k, v in ckpt["idx_to_class"].items()}
        image_size = int(ckpt.get("image_size", PLANT_IMAGE_SIZE))
        mean = ckpt.get("mean", IMAGENET_MEAN)
        std = ckpt.get("std", IMAGENET_STD)

        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        net = build_model(architecture, num_classes=num_classes, pretrained=False)
        net.load_state_dict(ckpt["state_dict"])
        net.to(device).eval()

        tf = transforms.Compose(
            [
                transforms.Resize((image_size, image_size)),
                transforms.ToTensor(),
                transforms.Normalize(mean=mean, std=std),
            ]
        )

        metadata: Dict[str, Any] = {}
        if PLANT_METADATA_PATH.is_file():
            metadata = json.loads(PLANT_METADATA_PATH.read_text(encoding="utf-8"))

        return LoadedPlantModel(
            model=net,
            architecture=architecture,
            model_name=metadata.get("model_name", f"AgriSentinel-{architecture}"),
            model_version=str(ckpt.get("model_version", PLANT_MODEL_VERSION)),
            device=device,
            idx_to_class=idx_to_class,
            transform=tf,
            metadata=metadata,
        )
    except Exception:
        logger.exception("Failed to load trained plant model checkpoint.")
        return None


def clear_model_cache() -> None:
    load_plant_model.cache_clear()


def get_registered_classes() -> List[Dict[str, Any]]:
    loaded = load_plant_model()
    if loaded is not None:
        items = []
        for idx in sorted(loaded.idx_to_class.keys()):
            raw = loaded.idx_to_class[idx]
            crop, cond, is_h = parse_plantvillage_label(raw)
            items.append(
                {
                    "index": idx,
                    "raw_label": raw,
                    "crop": crop,
                    "condition": cond,
                    "is_healthy": is_h,
                }
            )
        return items

    if PLANT_CLASSES_PATH.is_file():
        data = json.loads(PLANT_CLASSES_PATH.read_text(encoding="utf-8"))
        return data.get("classes", [])

    return []


def get_model_info() -> Dict[str, Any]:
    loaded = load_plant_model()
    meta: Dict[str, Any] = {}
    if loaded is not None:
        meta = dict(loaded.metadata)
    elif PLANT_METADATA_PATH.is_file():
        meta = json.loads(PLANT_METADATA_PATH.read_text(encoding="utf-8"))

    classes = get_registered_classes()
    return {
        "model_name": meta.get("model_name", "AgriSentinel-efficientnet_b0"),
        "architecture": meta.get("architecture", "efficientnet_b0"),
        "model_version": meta.get("model_version", PLANT_MODEL_VERSION),
        "framework": meta.get("framework", f"PyTorch {torch.__version__}"),
        "input_size": meta.get("input_size", [3, PLANT_IMAGE_SIZE, PLANT_IMAGE_SIZE]),
        "num_classes": len(classes) or meta.get("num_classes", 0),
        "dataset_variant": meta.get("dataset_variant", "color"),
        "trained_on_samples": meta.get("trained_on_samples", 0),
        "validated_on_samples": meta.get("validated_on_samples", 0),
        "tested_on_samples": meta.get("tested_on_samples", 0),
        "best_val_accuracy": meta.get("best_val_accuracy"),
        "best_val_macro_f1": meta.get("best_val_macro_f1"),
        "test_accuracy": meta.get("test_accuracy"),
        "test_macro_f1": meta.get("test_macro_f1"),
        "trained_at_utc": meta.get("trained_at_utc"),
        "confidence_threshold": meta.get("confidence_threshold", PLANT_CONFIDENCE_THRESHOLD),
        "low_confidence_threshold": meta.get("low_confidence_threshold", PLANT_LOW_CONFIDENCE_THRESHOLD),
        "notes": meta.get(
            "notes",
            "Trained model weights not yet found on disk." if loaded is None else "Trained model loaded and ready.",
        ),
    }
