import asyncio
from fastapi import HTTPException
from app.schemas.risk import Risk, RiskRequest
from app.services.weather_service import weather
from app.services.crop_image_service import CLASSES, MODEL_ID


async def assess(client, req: RiskRequest):
    factors = [f"Crop: {req.crop}"]
    if req.growth_stage:
        factors.append(f"Stage: {req.growth_stage}")
    if req.location:
        observations = await asyncio.gather(
            weather(client, req.location), weather(client, req.location, True),
            return_exceptions=True)
        current, forecast = observations
        if isinstance(current, HTTPException):
            factors.append("Current weather unavailable")
        else:
            req.temperature_c = current.current.temperature_2m
            req.humidity_pct = current.current.relative_humidity_2m
            req.rain_mm = current.current.rain
            factors.append(f"Open-Meteo current: {current.current.time} {current.timezone}")
        if isinstance(forecast, HTTPException):
            factors.append("Forecast unavailable")
        else:
            req.forecast_probability_pct = max((d.precipitation_probability_max for d in forecast.forecast
                                                if d.precipitation_probability_max is not None), default=None)
            factors.append("Open-Meteo seven-day maximum precipitation probability")
    missing = [k for k in RiskRequest.model_fields if k != "location" and getattr(req,k) is None]
    weather_flags = []
    for key, threshold in [("temperature_c",35),("humidity_pct",85),("rain_mm",5),("forecast_probability_pct",70)]:
        value = getattr(req,key)
        if value is not None:
            weather_flags.append(value >= threshold)
            factors.append(f"{key} = {value:g}" + (" (watch)" if value >= threshold else ""))
    watch = any(weather_flags) if weather_flags else None
    name = req.crop.casefold()
    if name == "corn":
        name = "maize"
    img = req.image
    labels = CLASSES.get(name, [])
    trusted = bool(img and img.status == "candidate" and img.crop.casefold() == name
                   and img.model == MODEL_ID and len(labels)>1 and img.predicted_class in labels
                   and img.confidence is not None and img.confidence >= .75)
    if img and img.confidence is None:
        missing.append("image.confidence")
    if trusted:
        factors.append("Unverified image candidate: " + img.predicted_class)
    else:
        factors.append("Missing, unsupported or uncertain screening")
    symptoms = bool(req.symptoms) or req.severity in ("mild","moderate","severe") or req.spreading is True
    if req.symptoms is not None:
        factors.append(f"Reported symptom count: {len(req.symptoms)}")
    if req.severity:
        factors.append("Reported severity: " + req.severity)
    if req.spreading is not None:
        factors.append("Reported spread: " + ("yes" if req.spreading else "no"))
    if req.severity == "severe" or (req.spreading and req.severity == "moderate"):
        level, reason = "HIGH", "Severe or spreading moderate symptoms"
    elif not trusted or req.symptoms is None or not req.growth_stage:
        level, reason = "UNCERTAIN", "Incomplete or unreliable field or image evidence"
    elif (img.predicted_class == "healthy") == symptoms or (req.severity == "none" and symptoms):
        level, reason = "UNCERTAIN", "Conflicting observations"
    elif symptoms and (req.spreading or req.severity == "moderate"):
        level, reason = "HIGH", "Visual concern corroborated by spreading or moderate symptoms"
    elif symptoms or watch:
        level, reason = "MODERATE", "Visible concern or weather watch; inspect the field"
    elif missing:
        level, reason = "UNCERTAIN", "Insufficient information for low priority"
    else:
        level, reason = "LOW", "No reported symptoms or watch signals"
    review = level in ("HIGH", "UNCERTAIN")
    return Risk(category=level, expert_review=review, weather_attention=watch,
                image_confidence=img.confidence if img else None, missing=missing,
                factors=factors+[reason, "Prototype monitoring priority only. Weather cannot confirm disease."],
                next_step="Request agricultural expert review." if review else "Monitor and photograph any changes.")
