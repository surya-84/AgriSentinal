from datetime import datetime, UTC, timedelta
from fastapi import HTTPException
from app.schemas.weather import Current, Day, Weather, Location
from app.utils.provider import fetch

URL = "https://api.open-meteo.com/v1/forecast"


async def weather(client, loc: Location, forecast=False):
    kind, schema = ("daily", Day) if forecast else ("current", Current)
    names = list(schema.model_fields)
    params = {**loc.model_dump(), "timezone": "auto", "forecast_days": 7,
              kind: ",".join(names[1:])}
    raw = await fetch(client, URL, params=params)
    try:
        block, units = raw[kind], raw[kind + "_units"]
        if forecast:
            if len(block["time"]) != 7:
                raise ValueError
            rows = [Day(**{k: block[k][i] if k in block else None for k in names}) for i in range(7)]
            if any(d.time != rows[0].time + timedelta(days=i) for i, d in enumerate(rows)):
                raise ValueError
        else:
            rows = [Current(**{k: block.get(k) for k in names})]
        missing = [f"{row.time.isoformat()} {k}" for row in rows for k in names[1:]
                   if getattr(row, k) is None]
        if len(missing) == len(rows)*(len(names)-1):
            raise ValueError
        return Weather(field=loc, grid=Location(latitude=raw["latitude"], longitude=raw["longitude"]),
                       retrieved_at=datetime.now(UTC), source=URL, timezone=raw["timezone"],
                       units={k: units[k] for k in names if k in block},
                       current=None if forecast else rows[0], forecast=rows if forecast else None,
                       missing=missing)
    except (TypeError, ValueError, KeyError, IndexError):
        raise HTTPException(502, "Invalid or empty weather response") from None
