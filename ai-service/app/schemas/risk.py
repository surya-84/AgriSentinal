from typing import Literal
from pydantic import Field
from .common import Input, Name, Amount, Percent, Probability
from .crop import Screening
from .weather import Location


class RiskRequest(Input):
    crop: Name
    growth_stage: Name | None = None
    symptoms: list[Name] | None = Field(None, max_length=20)
    severity: Literal["none","mild","moderate","severe"] | None = None
    spreading: bool | None = None
    image: Screening | None = None
    location: Location | None = None
    temperature_c: float | None = Field(None, ge=-100, le=80)
    humidity_pct: Percent | None = None
    rain_mm: Amount | None = None
    forecast_probability_pct: Percent | None = None


class Risk(Input):
    category: Literal["LOW","MODERATE","HIGH","UNCERTAIN"]
    weather_attention: bool | None
    image_confidence: Probability | None
    expert_review: bool
    factors: list[str]
    missing: list[str]
    next_step: str
