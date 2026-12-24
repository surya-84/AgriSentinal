from typing import Literal
from pydantic import Field
from .common import Input, Name, Probability, Percent, Amount


class Question(Input):
    question: str = Field(min_length=3, max_length=800)
    language: Literal["en", "te"] = "en"
    crop: Name | None = None
    image_class: Name | None = None
    confidence: Probability | None = None
    humidity_pct: Percent | None = None
    rain_mm: Amount | None = None
    temperature_c: float | None = Field(None, ge=-100, le=80)


Topic = Literal["photo", "image", "weather", "field", "spread", "market", "expert", "unknown"]


class Plan(Input):
    topic: Topic
    follow_up: Literal["photo", "field", "expert", "spread"]


class Answer(Input):
    model: str
    language: Literal["en", "te"]
    topic: Topic
    answer: str
    follow_up: str
