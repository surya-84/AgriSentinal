from datetime import date, datetime
from pydantic import Field
from .common import Input, Amount, Percent


class Location(Input):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class Current(Input):
    time: datetime
    temperature_2m: float | None
    relative_humidity_2m: Percent | None
    rain: Amount | None
    wind_speed_10m: Amount | None


class Day(Input):
    time: date
    temperature_2m_min: float | None
    temperature_2m_max: float | None
    relative_humidity_2m_mean: Percent | None
    rain_sum: Amount | None
    precipitation_probability_max: Percent | None
    wind_speed_10m_max: Amount | None


class Weather(Input):
    field: Location
    grid: Location
    source: str
    retrieved_at: datetime
    timezone: str
    units: dict[str, str]
    current: Current | None = None
    forecast: list[Day] | None = None
    missing: list[str]
