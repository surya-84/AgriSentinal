const fs = require("fs");
const path = require("path");
const { CROP_CATALOG } = require("../config/catalog");

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8001";

async function checkAiServiceHealth() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(`${AI_SERVICE_URL}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { online: false, status: res.status };
    const data = await res.json();
    return { online: true, ...data, url: AI_SERVICE_URL };
  } catch (err) {
    return { online: false, url: AI_SERVICE_URL, error: err.message };
  }
}

async function getJson(endpoint, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${AI_SERVICE_URL}${endpoint}`, { signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.detail || `AI service ${endpoint} returned HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function getPlantModelHealth() {
  try {
    const data = await getJson("/api/plant/health", 2500);
    return { online: true, ...data };
  } catch (err) {
    return { online: false, status: "offline", model_loaded: false, message: err.message };
  }
}

async function getPlantClasses() {
  return getJson("/api/plant/classes", 4000);
}

async function getPlantModelInfo() {
  return getJson("/api/plant/model-info", 4000);
}

function guessMimeFromPath(filePath) {
  const ext = path.extname(filePath || "").toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

function inferDiseaseCategory(condition, isHealthy = false) {
  if (isHealthy || /healthy/i.test(condition || "")) return "Healthy";
  const text = String(condition || "").toLowerCase();
  if (/(bacterial|greening|huanglongbing|haunglongbing)/.test(text)) return "Bacterial";
  if (/(virus|curl|mosaic)/.test(text)) return "Viral";
  if (/(mite|spider|pest|thrips|bollworm)/.test(text)) return "Pest";
  if (/(blight|rust|mildew|scab|rot|spot|mold|scorch|esca)/.test(text)) return "Fungal";
  return "Uncertain";
}

async function predictPlantDisease(localFilePath, mimeType = null, cropName = null) {
  const resolved = resolveLocalImagePath(localFilePath);
  if (!resolved) {
    const err = new Error("Plant image file not found.");
    err.status = 400;
    throw err;
  }
  const bytes = await fs.promises.readFile(resolved);
  const effectiveMime = mimeType || guessMimeFromPath(resolved);
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: effectiveMime }), path.basename(resolved));
  if (cropName) form.append("crop", String(cropName));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`${AI_SERVICE_URL}/api/plant/predict`, {
      method: "POST",
      body: form,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.detail || `Plant prediction returned HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function postJson(endpoint, payload, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${AI_SERVICE_URL}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`AI service ${endpoint} returned HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function resolveLocalImagePath(imagePathOrUrl) {
  if (!imagePathOrUrl) return null;
  if (fs.existsSync(imagePathOrUrl)) return imagePathOrUrl;
  const trimmed = imagePathOrUrl.replace(/^\/+/, "");
  const candidate = path.resolve(__dirname, "..", "..", trimmed);
  if (fs.existsSync(candidate)) return candidate;
  const publicCandidate = path.resolve(__dirname, "..", "..", "frontend", "public", trimmed);
  if (fs.existsSync(publicCandidate)) return publicCandidate;
  return null;
}

async function evaluateImageQuality(localFilePath) {
  const resolved = resolveLocalImagePath(localFilePath);
  if (resolved) {
    try {
      const buf = await fs.promises.readFile(resolved);
      const data = await postJson("/ai/image-quality-json", {
        image_base64: buf.toString("base64"),
      });
      return {
        width: data.width,
        height: data.height,
        blurScore: data.blur_score,
        brightnessScore: data.brightness_score,
        contrastScore: data.contrast_score,
        leafVisibilityScore: data.leaf_visibility_score,
        overallQualityScore: data.overall_quality_score,
        isAcceptable: Boolean(data.is_acceptable),
        rejectionReasons: data.rejection_reasons || [],
        analyzerEngine: data.analyzer_engine || "python-fastapi-cv",
      };
    } catch (err) {
      console.warn("[AI Quality Fallback]", err.message);
    }
  }

  // Fallback checks file size & filename heuristics when Python FastAPI is offline
  const stats = resolved ? await fs.promises.stat(resolved) : { size: 0 };
  const isTiny = stats.size > 0 && stats.size < 2500;
  return {
    width: isTiny ? 160 : 640,
    height: isTiny ? 160 : 480,
    blurScore: isTiny ? 14 : 68,
    brightnessScore: 128,
    contrastScore: 42,
    leafVisibilityScore: 76,
    overallQualityScore: isTiny ? 28 : 78,
    isAcceptable: !isTiny,
    rejectionReasons: isTiny
      ? ["Image file size/resolution appears too small (< 224px). Upload a sharp, well-lit leaf photograph."]
      : [],
    analyzerEngine: "node-fallback",
  };
}

async function classifyCropImage(localFilePath, cropName, symptoms = []) {
  const resolved = resolveLocalImagePath(localFilePath);
  if (resolved) {
    try {
      const pred = await predictPlantDisease(resolved, guessMimeFromPath(resolved), cropName);
      return {
        predictedCondition: `${pred.crop} ${pred.condition}`.trim(),
        diseaseCategory: inferDiseaseCategory(pred.condition, pred.is_healthy),
        confidence: pred.confidence,
        isHealthy: Boolean(pred.is_healthy),
        topPredictions: (pred.top_3_predictions || []).map((item) => ({
          condition: `${item.crop} ${item.condition}`.trim(),
          category: inferDiseaseCategory(item.condition, item.is_healthy),
          probability: item.confidence,
        })),
        visualFeatures: {
          greenRatio: 0,
          yellowRatio: 0,
          necroticRatio: 0,
          whiteSpotRatio: 0,
        },
        engine: "python-fastapi-pytorch",
      };
    } catch (err) {
      console.warn("[AI Trained Classifier Fallback]", err.message);
    }

    try {
      const buf = await fs.promises.readFile(resolved);
      const data = await postJson("/ai/classify-json", {
        image_base64: buf.toString("base64"),
        crop_name: cropName,
      });
      return {
        predictedCondition: data.predicted_condition,
        diseaseCategory: data.disease_category,
        confidence: data.confidence,
        isHealthy: Boolean(data.is_healthy),
        topPredictions: data.top_predictions || [],
        visualFeatures: {
          greenRatio: data.visual_features?.green_ratio || 0,
          yellowRatio: data.visual_features?.yellow_ratio || 0,
          necroticRatio: data.visual_features?.necrotic_ratio || 0,
          whiteSpotRatio: data.visual_features?.white_spot_ratio || 0,
        },
        engine: data.engine || "python-fastapi-cv",
      };
    } catch (err) {
      console.warn("[AI Classify Fallback]", err.message);
    }
  }

  // Deterministic node fallback using crop disease catalog & symptoms
  const catalogEntry = CROP_CATALOG.find((c) => c.cropName === cropName) || CROP_CATALOG[0];
  const hasSymptoms = symptoms.length > 0 && !symptoms.includes("No visible symptoms");
  const primary = hasSymptoms
    ? catalogEntry.diseases[0]
    : { name: `${catalogEntry.cropName} Healthy`, category: "Healthy" };

  return {
    predictedCondition: primary.name,
    diseaseCategory: primary.category,
    confidence: hasSymptoms ? 0.64 : 0.84,
    isHealthy: primary.category === "Healthy",
    topPredictions: [
      { condition: primary.name, category: primary.category, probability: hasSymptoms ? 0.64 : 0.84 },
      {
        condition: catalogEntry.diseases[1]?.name || `${catalogEntry.cropName} Early Stress`,
        category: catalogEntry.diseases[1]?.category || "Fungal",
        probability: 0.22,
      },
      { condition: `${catalogEntry.cropName} Healthy`, category: "Healthy", probability: 0.14 },
    ],
    visualFeatures: { greenRatio: 0.55, yellowRatio: 0.18, necroticRatio: 0.12, whiteSpotRatio: 0.02 },
    engine: "node-fallback",
  };
}

async function assessWeatherRisk(params) {
  try {
    const data = await postJson("/ai/weather-risk", {
      crop_name: params.cropName,
      growth_stage: params.growthStage,
      temperature_c: params.temperatureC,
      humidity_pct: params.humidityPct,
      rainfall_mm: params.rainfallMm,
      historical_7d: params.historical7d || [],
      forecast_7d: params.forecast7d || [],
    });
    return {
      riskScore: data.risk_score,
      riskLevel: data.risk_level,
      temperatureC: data.temperature_c,
      humidityPct: data.humidity_pct,
      rainfallMm: data.rainfall_mm,
      favorableDiseases: data.favorable_diseases || [],
      drivers: data.drivers || [],
      summary: data.summary || "",
    };
  } catch {
    const hum = params.humidityPct ?? 65;
    const temp = params.temperatureC ?? 27;
    const rain = params.rainfallMm ?? 1;
    let score = 20;
    const favorable = [];
    const drivers = [];

    if (hum >= 78) {
      score += 32;
      favorable.push("Late Blight / Fungal Leaf Spot");
      drivers.push(`High relative humidity (${hum}%) favors foliar fungal spores.`);
    }
    if (temp >= 16 && temp <= 26 && hum >= 70) {
      score += 18;
      favorable.push("Blight & Rust");
      drivers.push(`Mild temperature (${temp}°C) supports pathogen incubation.`);
    }
    if (rain >= 10) {
      score += 18;
      favorable.push("Bacterial Splash Blight");
      drivers.push(`Active rainfall (${rain} mm) increases leaf wetness.`);
    }
    if (temp >= 36) {
      score += 20;
      favorable.push("Heat / Thrips Stress");
      drivers.push(`Elevated heat (${temp}°C) stresses crop transpiration.`);
    }
    score = Math.min(96, score);
    const riskLevel = score >= 75 ? "Critical" : score >= 55 ? "High" : score >= 35 ? "Moderate" : "Low";
    return {
      riskScore: score,
      riskLevel,
      temperatureC: temp,
      humidityPct: hum,
      rainfallMm: rain,
      favorableDiseases: favorable.length ? favorable : ["Low Pathogen Pressure"],
      drivers: drivers.length ? drivers : ["Weather parameters fall within nominal safe thresholds."],
      summary: drivers[0] || "Low environmental disease pressure observed.",
    };
  }
}

async function runMultimodalFusion(payload) {
  try {
    const data = await postJson("/ai/fusion", {
      crop_name: payload.cropName,
      growth_stage: payload.growthStage,
      image_quality: {
        overall_quality_score: payload.imageQuality.overallQualityScore,
      },
      ai_screening: {
        predicted_condition: payload.aiScreening.predictedCondition,
        disease_category: payload.aiScreening.diseaseCategory,
        confidence: payload.aiScreening.confidence,
        is_healthy: payload.aiScreening.isHealthy,
        top_predictions: payload.aiScreening.topPredictions,
      },
      weather_risk: {
        risk_score: payload.weatherRisk.riskScore,
        risk_level: payload.weatherRisk.riskLevel,
        favorable_diseases: payload.weatherRisk.favorableDiseases,
      },
      symptom_questionnaire: payload.symptomQuestionnaire,
    });

    return {
      overallRiskScore: data.overall_risk_score,
      riskLevel: data.risk_level,
      primaryCondition: data.primary_condition,
      confidenceScore: data.confidence_score,
      uncertaintyScore: data.uncertainty_score,
      requiresExpertReview: Boolean(data.requires_expert_review),
      uncertaintyReasons: data.uncertainty_reasons || [],
      evidenceBreakdown: data.evidence_breakdown || [],
      explanation: data.explanation || "",
    };
  } catch {
    const aiConf = payload.aiScreening.confidence || 0.6;
    const wxScore = payload.weatherRisk.riskScore || 30;
    const symCount = (payload.symptomQuestionnaire.visibleSymptoms || []).filter(
      (s) => s !== "No visible symptoms"
    ).length;
    const symScore = Math.min(95, symCount * 18 + (payload.symptomQuestionnaire.severitySelfReport === "Severe" ? 30 : 12));
    const aiRisk = payload.aiScreening.isHealthy ? (1 - aiConf) * 40 : 45 + aiConf * 48;
    const overallRiskScore = Math.round(Math.min(96, aiRisk * 0.46 + wxScore * 0.28 + symScore * 0.26));
    const riskLevel = overallRiskScore >= 75 ? "Critical" : overallRiskScore >= 55 ? "High" : overallRiskScore >= 32 ? "Moderate" : "Low";
    const confidenceScore = Number(Math.max(0.35, Math.min(0.95, aiConf)).toFixed(2));
    const uncertaintyScore = Number((1 - confidenceScore).toFixed(2));
    const uncertaintyReasons = [];
    if (confidenceScore < 0.68) uncertaintyReasons.push("Visual confidence is below the 68% auto-clear threshold.");
    if (payload.aiScreening.isHealthy && symScore >= 40) {
      uncertaintyReasons.push("Farmer symptoms indicate stress despite mostly green canopy.");
    }
    const requiresExpertReview = confidenceScore < 0.68 || uncertaintyReasons.length >= 1;

    return {
      overallRiskScore,
      riskLevel,
      primaryCondition: payload.aiScreening.predictedCondition,
      confidenceScore,
      uncertaintyScore,
      requiresExpertReview,
      uncertaintyReasons,
      evidenceBreakdown: [
        {
          modality: "Computer Vision Screening",
          signal: `${payload.aiScreening.predictedCondition} (${Math.round(aiConf * 100)}%)`,
          weight: 0.46,
          impact: payload.aiScreening.isHealthy ? "Healthy Baseline" : "Primary Disease Signal",
        },
        {
          modality: "Weather Intelligence",
          signal: `${payload.weatherRisk.riskLevel} Risk (${wxScore}/100)`,
          weight: 0.28,
          impact: wxScore >= 55 ? "Amplifying Factor" : "Moderate Context",
        },
        {
          modality: "Farmer Observations",
          signal: `${payload.symptomQuestionnaire.severitySelfReport}, ${payload.symptomQuestionnaire.spreadPattern}`,
          weight: 0.26,
          impact: symScore >= 40 ? "Corroborates Stress" : "Limited Spread",
        },
      ],
      explanation: `Combined CV screening (${payload.aiScreening.predictedCondition}), weather risk (${wxScore}/100), and field observations into ${riskLevel} risk (${overallRiskScore}/100).`,
    };
  }
}

module.exports = {
  AI_SERVICE_URL,
  checkAiServiceHealth,
  getPlantModelHealth,
  getPlantClasses,
  getPlantModelInfo,
  predictPlantDisease,
  evaluateImageQuality,
  classifyCropImage,
  assessWeatherRisk,
  runMultimodalFusion,
};
