from __future__ import annotations

import base64
import io
import os
from typing import Any, Dict, List, Optional

import numpy as np
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from app.utils.images import decode
from PIL import Image
from pydantic import BaseModel, Field
from scipy import ndimage

router = APIRouter(tags=['Legacy prototype'])

CROP_DISEASE_PROFILES: Dict[str, List[Dict[str, Any]]] = {
    "Tomato": [
        {"condition": "Tomato Late Blight", "category": "Fungal", "signal": "necrotic_humid"},
        {"condition": "Tomato Early Blight", "category": "Fungal", "signal": "necrotic_moderate"},
        {"condition": "Tomato Yellow Leaf Curl Virus", "category": "Viral", "signal": "chlorotic"},
        {"condition": "Tomato Bacterial Spot", "category": "Bacterial", "signal": "dark_lesions"},
        {"condition": "Tomato Healthy", "category": "Healthy", "signal": "healthy"},
    ],
    "Potato": [
        {"condition": "Potato Late Blight", "category": "Fungal", "signal": "necrotic_humid"},
        {"condition": "Potato Early Blight", "category": "Fungal", "signal": "necrotic_moderate"},
        {"condition": "Potato Healthy", "category": "Healthy", "signal": "healthy"},
    ],
    "Rice": [
        {"condition": "Rice Leaf Blast", "category": "Fungal", "signal": "necrotic_humid"},
        {"condition": "Rice Bacterial Leaf Blight", "category": "Bacterial", "signal": "chlorotic"},
        {"condition": "Rice Brown Spot", "category": "Fungal", "signal": "necrotic_moderate"},
        {"condition": "Rice Healthy", "category": "Healthy", "signal": "healthy"},
    ],
    "Wheat": [
        {"condition": "Wheat Yellow Rust", "category": "Fungal", "signal": "chlorotic"},
        {"condition": "Wheat Powdery Mildew", "category": "Fungal", "signal": "powdery"},
        {"condition": "Wheat Leaf Blight", "category": "Fungal", "signal": "necrotic_moderate"},
        {"condition": "Wheat Healthy", "category": "Healthy", "signal": "healthy"},
    ],
    "Cotton": [
        {"condition": "Cotton Bollworm / Pest Stress", "category": "Pest", "signal": "necrotic_moderate"},
        {"condition": "Cotton Bacterial Blight", "category": "Bacterial", "signal": "dark_lesions"},
        {"condition": "Cotton Leaf Curl Virus", "category": "Viral", "signal": "chlorotic"},
        {"condition": "Cotton Healthy", "category": "Healthy", "signal": "healthy"},
    ],
    "Maize": [
        {"condition": "Maize Northern Leaf Blight", "category": "Fungal", "signal": "necrotic_humid"},
        {"condition": "Maize Common Rust", "category": "Fungal", "signal": "necrotic_moderate"},
        {"condition": "Maize Healthy", "category": "Healthy", "signal": "healthy"},
    ],
    "Chilli": [
        {"condition": "Chilli Leaf Curl & Thrips Stress", "category": "Pest", "signal": "chlorotic"},
        {"condition": "Chilli Anthracnose / Dieback", "category": "Fungal", "signal": "dark_lesions"},
        {"condition": "Chilli Powdery Mildew", "category": "Fungal", "signal": "powdery"},
        {"condition": "Chilli Healthy", "category": "Healthy", "signal": "healthy"},
    ],
    "Groundnut": [
        {"condition": "Groundnut Tikka Leaf Spot", "category": "Fungal", "signal": "dark_lesions"},
        {"condition": "Groundnut Rust", "category": "Fungal", "signal": "necrotic_moderate"},
        {"condition": "Groundnut Healthy", "category": "Healthy", "signal": "healthy"},
    ],
}


class ImageJsonRequest(BaseModel):
    image_path: Optional[str] = None
    image_base64: Optional[str] = None
    crop_name: str = "Tomato"


class WeatherRiskRequest(BaseModel):
    crop_name: str = "Tomato"
    growth_stage: str = "Vegetative"
    temperature_c: float = Field(ge=-100, le=80)
    humidity_pct: float = Field(ge=0, le=100)
    rainfall_mm: float = Field(ge=0)
    historical_7d: List[Dict[str, Any]] = Field(default_factory=list)
    forecast_7d: List[Dict[str, Any]] = Field(default_factory=list)


class FusionRequest(BaseModel):
    crop_name: str = "Tomato"
    growth_stage: str = "Vegetative"
    image_quality: Dict[str, Any] = Field(default_factory=dict)
    ai_screening: Dict[str, Any] = Field(default_factory=dict)
    weather_risk: Dict[str, Any] = Field(default_factory=dict)
    symptom_questionnaire: Dict[str, Any] = Field(default_factory=dict)


def _load_pil_image(
    raw_bytes: Optional[bytes] = None,
    image_path: Optional[str] = None,
    image_base64: Optional[str] = None,
) -> Image.Image:
    if image_base64:
        try:
            raw_bytes = base64.b64decode(image_base64.split(",")[-1], validate=True)
        except ValueError:
            raise HTTPException(400, "Invalid image encoding") from None
    if not raw_bytes:
        raise HTTPException(400, "Upload image data instead of a server path")
    return decode(raw_bytes)

def _analyze_quality(img: Image.Image) -> Dict[str, Any]:
    width, height = img.size
    resized = img.resize((320, 320)) if max(width, height) > 640 else img
    arr = np.asarray(resized, dtype=np.float32)

    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    gray = 0.299 * r + 0.587 * g + 0.114 * b

    # Laplacian variance for sharpness / blur detection
    lap = ndimage.laplace(gray)
    blur_score = float(np.var(lap))

    brightness_score = float(np.mean(gray))
    contrast_score = float(np.std(gray))

    # Foliage / leaf color mask: green chlorophyll OR yellow-brown-olive stressed leaf hues
    green_mask = (g > r * 1.02) & (g > b * 1.05) & (g > 35)
    yellow_brown_mask = (r > 60) & (g > 45) & (b < g * 0.92) & (np.abs(r - g) < 95)
    foliage_ratio = float(np.mean(green_mask | yellow_brown_mask))

    sobel_x = ndimage.sobel(gray, axis=0)
    sobel_y = ndimage.sobel(gray, axis=1)
    edge_energy = float(np.mean(np.hypot(sobel_x, sobel_y)))
    leaf_visibility_score = round(min(100.0, foliage_ratio * 110.0 + min(25.0, edge_energy * 0.35)), 2)

    rejection_reasons: List[str] = []
    if width < 224 or height < 224:
        rejection_reasons.append(f"Resolution too low ({width}x{height}px; minimum 224x224px recommended).")
    if blur_score < 22.0:
        rejection_reasons.append(f"Image appears too blurry (sharpness score {blur_score:.1f} < 22.0). Hold camera steady and refocus.")
    if brightness_score < 32.0:
        rejection_reasons.append(f"Image is underexposed / too dark (brightness {brightness_score:.1f}/255). Capture in natural daylight.")
    elif brightness_score > 235.0:
        rejection_reasons.append(f"Image is overexposed / washed out (brightness {brightness_score:.1f}/255). Avoid direct glare.")
    if contrast_score < 14.0:
        rejection_reasons.append(f"Very low visual contrast ({contrast_score:.1f}). Ensure clear separation between leaf and background.")
    if foliage_ratio < 0.08 and edge_energy < 18.0:
        rejection_reasons.append("No clear crop leaf or plant canopy detected in frame. Center the affected leaf closely.")

    # Compute 0-100 overall quality index
    res_pts = 20.0 if (width >= 224 and height >= 224) else 5.0
    blur_pts = min(30.0, (blur_score / 120.0) * 30.0)
    bright_pts = 20.0 if 45 <= brightness_score <= 215 else max(2.0, 20.0 - abs(brightness_score - 130.0) * 0.15)
    contrast_pts = min(15.0, (contrast_score / 45.0) * 15.0)
    leaf_pts = min(15.0, foliage_ratio * 35.0)
    overall = round(min(100.0, res_pts + blur_pts + bright_pts + contrast_pts + leaf_pts), 1)

    return {
        "width": width,
        "height": height,
        "blur_score": round(blur_score, 2),
        "brightness_score": round(brightness_score, 2),
        "contrast_score": round(contrast_score, 2),
        "leaf_visibility_score": leaf_visibility_score,
        "overall_quality_score": overall,
        "is_acceptable": len(rejection_reasons) == 0,
        "rejection_reasons": rejection_reasons,
        "analyzer_engine": "python-fastapi-cv",
    }


def _classify_leaf(img: Image.Image, crop_name: str) -> Dict[str, Any]:
    resized = img.resize((256, 256))
    arr = np.asarray(resized, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    gray = 0.299 * r + 0.587 * g + 0.114 * b

    total = float(r.size)
    healthy_green = float(np.sum((g > r * 1.06) & (g > b * 1.12) & (g > 45))) / total
    chlorotic_yellow = float(np.sum((r > 125) & (g > 115) & (b < 95) & (r >= g * 0.9))) / total
    necrotic_dark = float(np.sum((r > 40) & (r < 145) & (g < 100) & (b < 80) & (r >= g))) / total
    white_powdery = float(np.sum((r > 190) & (g > 190) & (b > 185) & (np.std(arr, axis=2) < 16))) / total

    edge_mag = float(np.mean(np.hypot(ndimage.sobel(gray, axis=0), ndimage.sobel(gray, axis=1))))

    profiles = CROP_DISEASE_PROFILES.get(crop_name, CROP_DISEASE_PROFILES["Tomato"])

    raw_scores: List[float] = []
    for prof in profiles:
        sig = prof["signal"]
        if sig == "healthy":
            score = max(0.08, healthy_green * 1.9 - chlorotic_yellow * 1.2 - necrotic_dark * 1.4 - white_powdery * 0.9)
        elif sig == "necrotic_humid":
            score = 0.15 + necrotic_dark * 2.3 + min(0.25, edge_mag * 0.004) + chlorotic_yellow * 0.4
        elif sig == "necrotic_moderate":
            score = 0.14 + necrotic_dark * 1.8 + chlorotic_yellow * 0.8
        elif sig == "chlorotic":
            score = 0.14 + chlorotic_yellow * 2.4 + (0.15 if healthy_green < 0.35 else 0.0)
        elif sig == "dark_lesions":
            score = 0.12 + necrotic_dark * 2.0 + min(0.3, edge_mag * 0.005)
        elif sig == "powdery":
            score = 0.10 + white_powdery * 2.8 + chlorotic_yellow * 0.4
        else:
            score = 0.15
        raw_scores.append(max(0.03, float(score)))

    exp_scores = np.exp(np.array(raw_scores) * 2.2)
    probs = exp_scores / np.sum(exp_scores)

    ranked = sorted(
        [
            {
                "condition": profiles[i]["condition"],
                "category": profiles[i]["category"],
                "probability": round(float(probs[i]), 3),
            }
            for i in range(len(profiles))
        ],
        key=lambda x: x["probability"],
        reverse=True,
    )

    top = ranked[0]
    return {
        "predicted_condition": top["condition"],
        "disease_category": top["category"],
        "confidence": top["probability"],
        "is_healthy": top["category"] == "Healthy",
        "top_predictions": ranked[:3],
        "visual_features": {
            "green_ratio": round(healthy_green, 3),
            "yellow_ratio": round(chlorotic_yellow, 3),
            "necrotic_ratio": round(necrotic_dark, 3),
            "white_spot_ratio": round(white_powdery, 3),
        },
        "engine": "python-fastapi-cv",
    }


def _evaluate_weather_risk(req: WeatherRiskRequest) -> Dict[str, Any]:
    temp = req.temperature_c
    hum = req.humidity_pct
    rain = req.rainfall_mm

    avg_forecast_rain = rain
    avg_forecast_hum = hum
    if req.forecast_7d:
        rains = [float(d.get("precipitationMm") or 0.0) for d in req.forecast_7d]
        hums = [float(d.get("humidityMean") or hum) for d in req.forecast_7d]
        avg_forecast_rain = float(np.mean(rains)) if rains else rain
        avg_forecast_hum = float(np.mean(hums)) if hums else hum

    score = 18.0
    drivers: List[str] = []
    favorable: List[str] = []

    if hum >= 80 or avg_forecast_hum >= 78:
        score += 32.0
        drivers.append(f"High canopy relative humidity ({hum:.0f}% current, {avg_forecast_hum:.0f}% 7-day outlook) favors fungal spore germination.")
        favorable.extend(["Late Blight", "Leaf Blast", "Downy Mildew"])
    elif hum >= 68:
        score += 16.0
        drivers.append(f"Moderate humidity ({hum:.0f}%) supports early foliar lesions.")
        favorable.append("Early Blight / Leaf Spot")

    if 16.0 <= temp <= 26.0 and hum >= 72:
        score += 20.0
        drivers.append(f"Optimal fungal incubation temperature ({temp:.1f}°C) combined with moisture.")
        favorable.append("Fungal Blights & Rust")
    elif temp >= 35.0:
        score += 22.0
        drivers.append(f"Elevated heat stress ({temp:.1f}°C) increases abiotic wilting & sucking pest reproduction.")
        favorable.extend(["Heat / Drought Stress", "Thrips / Whitefly"])

    if rain >= 10.0 or avg_forecast_rain >= 8.0:
        score += 20.0
        drivers.append(f"Active rainfall ({rain:.1f} mm/day, 7-day avg {avg_forecast_rain:.1f} mm) drives splash-borne bacterial & fungal spread.")
        favorable.extend(["Bacterial Blight", "Anthracnose"])

    if req.growth_stage in ("Seedling", "Flowering", "Fruiting / Grain Fill"):
        score += 8.0
        drivers.append(f"{req.growth_stage} growth stage carries elevated physiological vulnerability.")

    score = round(min(98.0, max(5.0, score)), 1)
    if score >= 75:
        level = "Critical"
    elif score >= 55:
        level = "High"
    elif score >= 35:
        level = "Moderate"
    else:
        level = "Low"

    if not drivers:
        drivers.append(f"Current temperature ({temp:.1f}°C) and humidity ({hum:.0f}%) indicate low environmental disease pressure.")

    dedup_favorable = list(dict.fromkeys(favorable)) or ["Low Pathogen Pressure"]
    summary = " ".join(drivers[:2])

    return {
        "risk_score": score,
        "risk_level": level,
        "temperature_c": round(temp, 1),
        "humidity_pct": round(hum, 1),
        "rainfall_mm": round(rain, 1),
        "favorable_diseases": dedup_favorable,
        "drivers": drivers,
        "summary": summary,
    }


def _fuse_multimodal(req: FusionRequest) -> Dict[str, Any]:
    ai = req.ai_screening or {}
    wx = req.weather_risk or {}
    iq = req.image_quality or {}
    sym = req.symptom_questionnaire or {}

    ai_conf = float(ai.get("confidence", 0.5))
    is_healthy = bool(ai.get("is_healthy", False))
    predicted = str(ai.get("predicted_condition", f"{req.crop_name} Stress"))
    category = str(ai.get("disease_category", "Uncertain"))

    wx_score = float(wx.get("risk_score", 30.0))
    qual_score = float(iq.get("overall_quality_score", 75.0))

    visible_symptoms = sym.get("visibleSymptoms") or sym.get("visible_symptoms") or []
    affected_parts = sym.get("affectedParts") or sym.get("affected_parts") or []
    duration_days = float(sym.get("durationDays") or sym.get("duration_days") or 2)
    spread = str(sym.get("spreadPattern") or sym.get("spread_pattern") or "Isolated Plants")
    severity = str(sym.get("severitySelfReport") or sym.get("severity_self_report") or "Mild")

    # Symptom pressure score (0-100)
    sym_score = 10.0
    if visible_symptoms and "No visible symptoms" not in visible_symptoms:
        sym_score += min(35.0, len(visible_symptoms) * 10.0)
    if severity == "Severe":
        sym_score += 30.0
    elif severity == "Moderate":
        sym_score += 18.0
    elif severity == "Mild":
        sym_score += 8.0

    if spread == "Widespread":
        sym_score += 22.0
    elif spread in ("Cluster / Patch", "Field Edge"):
        sym_score += 12.0

    if duration_days >= 7:
        sym_score += 10.0
    sym_score = min(100.0, sym_score)

    stage_mult = {
        "Seedling": 1.12,
        "Vegetative": 1.0,
        "Flowering": 1.15,
        "Fruiting / Grain Fill": 1.1,
        "Maturation": 0.92,
    }.get(req.growth_stage, 1.0)

    ai_risk = (1.0 - ai_conf) * 45.0 if is_healthy else (45.0 + ai_conf * 50.0)
    overall_risk = round(min(98.0, max(5.0, (ai_risk * 0.46 + wx_score * 0.28 + sym_score * 0.26) * stage_mult)), 1)

    if overall_risk >= 75:
        risk_level = "Critical"
    elif overall_risk >= 55:
        risk_level = "High"
    elif overall_risk >= 32:
        risk_level = "Moderate"
    else:
        risk_level = "Low"

    # Cross-modality consistency and uncertainty calculation
    uncertainty_reasons: List[str] = []
    conf = ai_conf

    if qual_score < 65.0:
        conf -= 0.12
        uncertainty_reasons.append(f"Moderate image quality score ({qual_score}/100) reduces visual certainty.")

    if is_healthy and sym_score >= 45.0:
        conf -= 0.22
        uncertainty_reasons.append("Visual leaf check appears mostly green, but farmer reported significant field symptoms.")

    if not is_healthy and wx_score < 28.0 and category in ("Fungal", "Bacterial"):
        conf -= 0.08
        uncertainty_reasons.append("Local weather currently shows low pathogen favorability despite visual spots.")

    if ai_conf < 0.62:
        uncertainty_reasons.append(f"Top visual model confidence is borderline ({ai_conf * 100:.0f}%), showing competing candidate diagnoses.")

    if spread == "Widespread" or severity == "Severe":
        if conf < 0.8:
            uncertainty_reasons.append("Severe or widespread field spread requires agronomist confirmation before chemical intervention.")

    final_conf = round(min(0.96, max(0.28, conf)), 2)
    uncertainty_score = round(1.0 - final_conf, 2)
    requires_expert = final_conf < 0.68 or len(uncertainty_reasons) >= 2 or (risk_level == "Critical" and final_conf < 0.82)

    if is_healthy and sym_score >= 45.0:
        primary_condition = f"Possible Early {req.crop_name} Stress (Visual vs Symptom Mismatch)"
    else:
        primary_condition = predicted

    evidence_breakdown = [
        {
            "modality": "Computer Vision Screening",
            "signal": f"{predicted} ({ai_conf * 100:.0f}% visual score)",
            "weight": 0.46,
            "impact": "Healthy Baseline" if is_healthy else "Primary Disease Signal",
        },
        {
            "modality": "Weather Intelligence",
            "signal": f"{wx.get('risk_level', 'Low')} Risk ({wx_score:.0f}/100) — {', '.join(wx.get('favorable_diseases', ['Normal']))}",
            "weight": 0.28,
            "impact": "Amplifying Factor" if wx_score >= 55 else "Moderate / Baseline Context",
        },
        {
            "modality": "Farmer Field Observations",
            "signal": f"{severity} severity, {spread}, {len(visible_symptoms)} symptoms across {', '.join(affected_parts) or 'foliage'}",
            "weight": 0.26,
            "impact": "Corroborates Stress" if sym_score >= 40 else "Low Observed Spread",
        },
    ]

    explanation = (
        f"Multimodal fusion evaluated {req.crop_name} ({req.growth_stage} stage) combining CV screening "
        f"({predicted}, {ai_conf * 100:.0f}%), weather risk ({wx_score:.0f}/100), and field symptoms "
        f"({severity}, {spread}). Overall risk is {risk_level} ({overall_risk}/100) with "
        f"{final_conf * 100:.0f}% confidence."
    )

    return {
        "overall_risk_score": overall_risk,
        "risk_level": risk_level,
        "primary_condition": primary_condition,
        "confidence_score": final_conf,
        "uncertainty_score": uncertainty_score,
        "requires_expert_review": requires_expert,
        "uncertainty_reasons": uncertainty_reasons,
        "evidence_breakdown": evidence_breakdown,
        "explanation": explanation,
    }


@router.post("/ai/image-quality")
async def check_image_quality(
    file: Optional[UploadFile] = File(default=None),
    image_path: Optional[str] = Form(default=None),
    image_base64: Optional[str] = Form(default=None),
) -> Dict[str, Any]:
    raw = await file.read() if file else None
    img = _load_pil_image(raw_bytes=raw, image_path=image_path, image_base64=image_base64)
    return _analyze_quality(img)


@router.post("/ai/image-quality-json")
def check_image_quality_json(req: ImageJsonRequest) -> Dict[str, Any]:
    img = _load_pil_image(image_path=req.image_path, image_base64=req.image_base64)
    return _analyze_quality(img)


@router.post("/ai/classify")
async def classify_crop_image(
    file: Optional[UploadFile] = File(default=None),
    image_path: Optional[str] = Form(default=None),
    image_base64: Optional[str] = Form(default=None),
    crop_name: str = Form(default="Tomato"),
) -> Dict[str, Any]:
    raw = await file.read() if file else None
    img = _load_pil_image(raw_bytes=raw, image_path=image_path, image_base64=image_base64)
    return _classify_leaf(img, crop_name)


@router.post("/ai/classify-json")
def classify_crop_image_json(req: ImageJsonRequest) -> Dict[str, Any]:
    img = _load_pil_image(image_path=req.image_path, image_base64=req.image_base64)
    return _classify_leaf(img, req.crop_name)


@router.post("/ai/weather-risk")
def assess_weather_risk(req: WeatherRiskRequest) -> Dict[str, Any]:
    return _evaluate_weather_risk(req)


@router.post("/ai/fusion")
def multimodal_fusion(req: FusionRequest) -> Dict[str, Any]:
    return _fuse_multimodal(req)



