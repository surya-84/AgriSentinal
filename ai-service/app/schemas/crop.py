from typing import Literal
from .common import Input, Name, Probability


class Screening(Input):
    crop: Name
    model: str
    status: Literal["candidate", "uncertain", "unsupported", "retake"]
    predicted_class: str | None = None
    confidence: Probability | None = None
    quality_score: float
    reasons: list[str]
