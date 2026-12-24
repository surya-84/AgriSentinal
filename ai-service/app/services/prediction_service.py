from __future__ import annotations

import logging
from typing import Optional

import torch
from fastapi import HTTPException

from app.config import PLANT_CONFIDENCE_THRESHOLD, PLANT_LOW_CONFIDENCE_THRESHOLD
from app.schemas.plant_schemas import (
    FusionReadyContext,
    ImageMetadataSummary,
    PlantPredictionResponse,
    TopPredictionItem,
)
from app.services.dataset_service import parse_plantvillage_label
from app.services.model_loader import load_plant_model
from app.utils.image_validator import validate_and_decode_image

logger = logging.getLogger(__name__)


def predict_plant_image(
    raw_bytes: bytes,
    content_type: Optional[str] = None,
    selected_crop: Optional[str] = None,
) -> PlantPredictionResponse:
    """Validate uploaded plant photo, run trained CNN inference, and flag low-confidence/expert cases."""
    validated = validate_and_decode_image(raw_bytes=raw_bytes, content_type=content_type)
    loaded = load_plant_model()
    if loaded is None:
        raise HTTPException(
            status_code=503,
            detail="Trained plant classification model is currently unavailable. Train or deploy weights first.",
        )

    tensor = loaded.transform(validated.image).unsqueeze(0).to(loaded.device)
    with torch.no_grad():
        logits = loaded.model(tensor)
        probs = torch.softmax(logits, dim=1).squeeze(0).detach().cpu()

    k = min(3, probs.numel())
    top_vals, top_idxs = torch.topk(probs, k=k)

    top_3 = []
    for prob_t, idx_t in zip(top_vals.tolist(), top_idxs.tolist()):
        raw_cls = loaded.idx_to_class[int(idx_t)]
        crop, cond, is_healthy = parse_plantvillage_label(raw_cls)
        top_3.append(
            TopPredictionItem(
                class_name=raw_cls,
                crop=crop,
                condition=cond,
                is_healthy=is_healthy,
                confidence=round(float(prob_t), 4),
            )
        )

    best = top_3[0]
    second_conf = top_3[1].confidence if len(top_3) > 1 else 0.0
    margin = best.confidence - second_conf

    uncertainty_reasons = list(validated.quality_issues)
    is_low_confidence = best.confidence < PLANT_CONFIDENCE_THRESHOLD
    if best.confidence < PLANT_LOW_CONFIDENCE_THRESHOLD:
        uncertainty_reasons.append(
            f"Top prediction confidence ({best.confidence:.1%}) is below the {PLANT_LOW_CONFIDENCE_THRESHOLD:.0%} floor."
        )
    elif is_low_confidence:
        uncertainty_reasons.append(
            f"Prediction confidence ({best.confidence:.1%}) is below the {PLANT_CONFIDENCE_THRESHOLD:.0%} verification threshold."
        )

    if margin < 0.15 and len(top_3) > 1:
        uncertainty_reasons.append(
            f"Close competing class detected ({top_3[1].class_name} at {top_3[1].confidence:.1%})."
        )

    crop_matches: Optional[bool] = None
    if selected_crop and selected_crop.strip():
        norm_sel = selected_crop.strip().casefold()
        norm_pred = best.crop.casefold()
        # Handle Corn/Maize and Bell Pepper naming equivalence cleanly
        crop_matches = (
            norm_sel in norm_pred
            or norm_pred in norm_sel
            or (norm_sel in ("corn", "maize") and "maize" in norm_pred)
            or (norm_sel in ("chilli", "pepper") and "pepper" in norm_pred)
        )
        if not crop_matches:
            uncertainty_reasons.append(
                f"Selected crop '{selected_crop.strip()}' differs from visually predicted crop '{best.crop}'."
            )

    expert_needed = (
        is_low_confidence
        or not validated.quality_acceptable
        or (crop_matches is False)
        or (margin < 0.15)
    )

    if not validated.quality_acceptable:
        pred_status = "retake_recommended"
    elif is_low_confidence or expert_needed:
        pred_status = "low_confidence"
    else:
        pred_status = "predicted"

    advisory_disclaimer = (
        "Visual screening only — confidence scores do not constitute a confirmed diagnosis or pesticide prescription. "
        "Combine with weather, growth stage, field symptoms, and agricultural expert review before chemical intervention."
    )

    return PlantPredictionResponse(
        status=pred_status,
        model_name=loaded.model_name,
        model_version=loaded.model_version,
        predicted_class=best.class_name,
        crop=best.crop,
        condition=best.condition,
        is_healthy=best.is_healthy,
        confidence=best.confidence,
        is_low_confidence=is_low_confidence,
        expert_verification_needed=expert_needed,
        uncertainty_reasons=uncertainty_reasons,
        top_3_predictions=top_3,
        image_info=ImageMetadataSummary(
            width=validated.width,
            height=validated.height,
            format=validated.image_format,
            quality_score=validated.quality_score,
            quality_acceptable=validated.quality_acceptable,
            quality_issues=validated.quality_issues,
        ),
        fusion_context=FusionReadyContext(
            selected_crop=selected_crop.strip() if selected_crop else None,
            crop_matches_prediction=crop_matches,
            predicted_crop=best.crop,
            predicted_condition=best.condition,
            is_healthy=best.is_healthy,
            requires_expert_verification=expert_needed,
            verification_reasons=uncertainty_reasons,
            advisory_disclaimer=advisory_disclaimer,
        ),
    )
