from __future__ import annotations

import logging
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from app.config import MAX_IMAGE
from app.schemas.plant_schemas import (
    PlantClassesResponse,
    PlantHealthResponse,
    PlantModelInfoResponse,
    PlantPredictionResponse,
)
from app.services.model_loader import get_model_info, get_registered_classes, load_plant_model
from app.services.prediction_service import predict_plant_image

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/plant", tags=["plant"])


@router.get("/health", response_model=PlantHealthResponse)
def plant_model_health() -> PlantHealthResponse:
    """Check trained plant classification model availability."""
    loaded = load_plant_model()
    info = get_model_info()
    if loaded is None:
        return PlantHealthResponse(
            status="degraded",
            model_loaded=False,
            model_name=info["model_name"],
            model_version=info["model_version"],
            device="unavailable",
            num_classes=info["num_classes"],
            message="Trained plant model weights are not currently loaded.",
        )

    return PlantHealthResponse(
        status="ready",
        model_loaded=True,
        model_name=loaded.model_name,
        model_version=loaded.model_version,
        device=str(loaded.device),
        num_classes=len(loaded.idx_to_class),
        message="Plant image classifier loaded and ready for inference.",
    )


@router.get("/classes", response_model=PlantClassesResponse)
def plant_classes() -> PlantClassesResponse:
    """Return available plant species and disease classification classes."""
    classes = get_registered_classes()
    if not classes:
        raise HTTPException(
            status_code=503,
            detail="Class metadata is unavailable until dataset preparation or model training completes.",
        )
    return PlantClassesResponse(num_classes=len(classes), classes=classes)


@router.get("/model-info", response_model=PlantModelInfoResponse)
def plant_model_info() -> PlantModelInfoResponse:
    """Return model architecture, version, dataset counts, and evaluation metrics."""
    info = get_model_info()
    return PlantModelInfoResponse(**info)


@router.post("/predict", response_model=PlantPredictionResponse)
async def predict_plant_disease(
    file: UploadFile = File(..., description="Plant leaf photograph (JPEG, PNG, or WebP, max 8 MiB)"),
    crop: Optional[str] = Form(default=None, max_length=60),
) -> PlantPredictionResponse:
    """Upload a plant leaf image and receive top-3 predictions, confidence scores, and verification flags."""
    if not file:
        raise HTTPException(status_code=400, detail="Plant image file is required.")

    raw = await file.read(MAX_IMAGE + 1)
    if len(raw) > MAX_IMAGE:
        raise HTTPException(status_code=413, detail="Image exceeds maximum allowed size (8 MiB).")

    try:
        return await run_in_threadpool(predict_plant_image, raw, file.content_type, crop)
    except HTTPException:
        raise
    except Exception:
        logger.exception("Unexpected failure during plant prediction.")
        raise HTTPException(status_code=500, detail="Plant prediction failed.") from None
