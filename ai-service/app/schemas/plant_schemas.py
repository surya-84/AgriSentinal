from typing import List, Optional
from pydantic import BaseModel, Field


class PlantHealthResponse(BaseModel):
    status: str = Field(description="Service and model availability status: ready | degraded")
    model_loaded: bool
    model_name: str
    model_version: str
    device: str
    num_classes: int = 0
    message: str


class PlantClassItem(BaseModel):
    index: int
    raw_label: str
    crop: str
    condition: str
    is_healthy: bool


class PlantClassesResponse(BaseModel):
    num_classes: int
    classes: List[PlantClassItem]


class TopPredictionItem(BaseModel):
    class_name: str
    crop: str
    condition: str
    is_healthy: bool
    confidence: float = Field(ge=0.0, le=1.0)


class ImageMetadataSummary(BaseModel):
    width: int
    height: int
    format: str
    quality_score: float
    quality_acceptable: bool
    quality_issues: List[str] = Field(default_factory=list)


class FusionReadyContext(BaseModel):
    selected_crop: Optional[str] = None
    crop_matches_prediction: Optional[bool] = None
    predicted_crop: str
    predicted_condition: str
    is_healthy: bool
    requires_expert_verification: bool
    verification_reasons: List[str] = Field(default_factory=list)
    advisory_disclaimer: str


class PlantPredictionResponse(BaseModel):
    status: str = Field(description="predicted | low_confidence | retake_recommended")
    model_name: str
    model_version: str
    predicted_class: str
    crop: str
    condition: str
    is_healthy: bool
    confidence: float = Field(ge=0.0, le=1.0)
    is_low_confidence: bool
    expert_verification_needed: bool
    uncertainty_reasons: List[str] = Field(default_factory=list)
    top_3_predictions: List[TopPredictionItem]
    image_info: ImageMetadataSummary
    fusion_context: FusionReadyContext


class PlantModelInfoResponse(BaseModel):
    model_name: str
    architecture: str
    model_version: str
    framework: str
    input_size: List[int]
    num_classes: int
    dataset_variant: str
    trained_on_samples: int
    validated_on_samples: int
    tested_on_samples: int
    best_val_accuracy: Optional[float] = None
    best_val_macro_f1: Optional[float] = None
    test_accuracy: Optional[float] = None
    test_macro_f1: Optional[float] = None
    trained_at_utc: Optional[str] = None
    confidence_threshold: float
    low_confidence_threshold: float
    notes: str
