from datetime import date, datetime
from pydantic import Field
from .common import Input, Name, Amount


class MarketQuery(Input):
    state: Name = "Andhra Pradesh"
    district: Name | None = None
    market: Name | None = None
    commodity: Name | None = None
    variety: Name | None = None
    offset: int = Field(0, ge=0, le=1000000)


class Quote(Input):
    state: Name
    district: Name
    market: Name
    commodity: Name
    variety: Name
    grade: Name | None = None
    arrival_date: date
    min_price: Amount
    modal_price: Amount
    max_price: Amount
    previous_date: date | None = None
    previous_modal: Amount | None = None
    change: float | None = None


class Markets(Input):
    source: str
    retrieved_at: datetime
    unit: str
    prices: list[Quote]
    next_offset: int | None
    scope: str
