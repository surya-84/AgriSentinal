const CropImage = require("../../schemas/CropImage");
const Diagnosis = require("../../schemas/Diagnosis");
const Crop = require("../../schemas/Crop");
const Alert = require("../../schemas/Alert");
const User = require("../../schemas/User");
const { storeCropImage } = require("../config/cloudinary");
const {
  evaluateImageQuality,
  classifyCropImage,
  assessWeatherRisk,
  runMultimodalFusion,
} = require("./aiClient");
const { getFieldWeather } = require("./weatherService");
const { createOrUpdateAdvisory } = require("./advisoryService");

function normalizeArray(input) {
  if (!input) return [];
  if (Array.isArray(input)) return input.filter(Boolean);
  return [String(input)].filter(Boolean);
}

async function runCropDiagnosisPipeline({
  farmerId,
  field,
  crop,
  uploadedFile,
  sampleImagePath = null,
  symptomInput = {},
  followUpOfId = null,
}) {
  let imageUrl = "";
  let storageProvider = "local";
  let publicId = "";
  let localPathForAi = "";
  let originalFilename = "";

  if (uploadedFile) {
    localPathForAi = uploadedFile.path;
    originalFilename = uploadedFile.originalname;
    const stored = await storeCropImage(uploadedFile.path, uploadedFile.filename);
    imageUrl = stored.imageUrl;
    storageProvider = stored.storageProvider;
    publicId = stored.publicId;
  } else if (sampleImagePath) {
    localPathForAi = sampleImagePath;
    originalFilename = sampleImagePath.split(/[\\/]/).pop();
    imageUrl = sampleImagePath.startsWith("/") ? sampleImagePath : `/samples/${originalFilename}`;
    storageProvider = "sample";
    publicId = originalFilename;
  } else {
    throw new Error("A crop photograph is required to run screening.");
  }

  // Step 5 & 6: Image Quality Assessment Gate
  const qualityMetrics = await evaluateImageQuality(localPathForAi);

  const cropImage = await CropImage.create({
    farmer: farmerId,
    field: field._id,
    crop: crop._id,
    originalFilename,
    imageUrl,
    storageProvider,
    publicId,
    isFollowUp: Boolean(followUpOfId),
    qualityMetrics,
  });

  const symptomQuestionnaire = {
    affectedParts: normalizeArray(symptomInput.affectedParts),
    visibleSymptoms: normalizeArray(symptomInput.visibleSymptoms),
    durationDays: Number(symptomInput.durationDays || 2),
    spreadPattern: symptomInput.spreadPattern || "Isolated Plants",
    severitySelfReport: symptomInput.severitySelfReport || "Mild",
    farmerNotes: String(symptomInput.farmerNotes || "").trim(),
  };

  if (!qualityMetrics.isAcceptable) {
    const rejectedDiagnosis = await Diagnosis.create({
      farmer: farmerId,
      field: field._id,
      crop: crop._id,
      image: cropImage._id,
      followUpOf: followUpOfId || null,
      symptomQuestionnaire,
      aiScreening: {
        predictedCondition: "Image Quality Rejected — Re-upload Required",
        diseaseCategory: "Uncertain",
        confidence: 0,
        isHealthy: false,
        topPredictions: [],
        engine: qualityMetrics.analyzerEngine,
      },
      weatherRisk: { riskScore: 0, riskLevel: "Low", favorableDiseases: [], summary: "Skipped until clear image is uploaded." },
      multimodalAssessment: {
        overallRiskScore: 0,
        riskLevel: "Low",
        primaryCondition: "Image Quality Insufficient",
        confidenceScore: 0,
        uncertaintyScore: 1,
        requiresExpertReview: false,
        uncertaintyReasons: qualityMetrics.rejectionReasons,
        evidenceBreakdown: [],
        explanation: "The uploaded photograph did not pass computer-vision quality checks. Please capture a clearer, brighter photo of the crop leaf.",
      },
      status: "needs_better_image",
    });

    cropImage.diagnosis = rejectedDiagnosis._id;
    await cropImage.save();

    return { rejected: true, diagnosis: rejectedDiagnosis, cropImage };
  }

  // Step 7: AI Crop Image Disease Screening
  const aiScreening = await classifyCropImage(
    localPathForAi,
    crop.cropName,
    symptomQuestionnaire.visibleSymptoms
  );

  // Step 9: Weather Intelligence Integration
  const weatherRecord = await getFieldWeather(field, {
    cropName: crop.cropName,
    growthStage: crop.growthStage,
  });

  const weatherRisk = await assessWeatherRisk({
    cropName: crop.cropName,
    growthStage: crop.growthStage,
    temperatureC: weatherRecord.current.temperatureC,
    humidityPct: weatherRecord.current.humidityPct,
    rainfallMm: weatherRecord.current.precipitationMm,
    historical7d: weatherRecord.historical7d,
    forecast7d: weatherRecord.forecast7d,
  });

  // Step 10 & 11: Multimodal Fusion + Uncertainty Estimation
  const multimodalAssessment = await runMultimodalFusion({
    cropName: crop.cropName,
    growthStage: crop.growthStage,
    imageQuality: qualityMetrics,
    aiScreening,
    weatherRisk,
    symptomQuestionnaire,
  });

  // Step 12: Route uncertain / high-uncertainty cases to Agricultural Experts
  const status = multimodalAssessment.requiresExpertReview ? "pending_expert" : "completed";

  const diagnosis = await Diagnosis.create({
    farmer: farmerId,
    field: field._id,
    crop: crop._id,
    image: cropImage._id,
    followUpOf: followUpOfId || null,
    symptomQuestionnaire,
    aiScreening,
    weatherRisk,
    multimodalAssessment,
    status,
  });

  cropImage.diagnosis = diagnosis._id;
  await cropImage.save();

  // Step 13: Generate Integrated Pest Management (IPM) Advisory
  const advisory = await createOrUpdateAdvisory({
    diagnosis,
    farmerId,
    cropName: crop.cropName,
    condition: multimodalAssessment.primaryCondition,
    category: aiScreening.diseaseCategory,
    riskLevel: multimodalAssessment.riskLevel,
  });

  // Update crop health status & timestamp
  const newHealthStatus =
    aiScreening.isHealthy && multimodalAssessment.riskLevel === "Low"
      ? followUpOfId
        ? "Recovered"
        : "Healthy"
      : multimodalAssessment.riskLevel === "Critical"
        ? "Critical"
        : multimodalAssessment.riskLevel === "High"
          ? "At Risk"
          : "Watch";

  await Crop.findByIdAndUpdate(crop._id, {
    healthStatus: newHealthStatus,
    lastAssessedAt: new Date(),
  });

  // Step 14: Notifications & Alerts for Farmer and Experts (if uncertain)
  if (multimodalAssessment.riskLevel === "High" || multimodalAssessment.riskLevel === "Critical") {
    await Alert.create({
      user: farmerId,
      field: field._id,
      diagnosis: diagnosis._id,
      type: "weather_risk",
      severity: multimodalAssessment.riskLevel === "Critical" ? "critical" : "high",
      title: `${multimodalAssessment.riskLevel} Risk on ${crop.cropName} (${field.name})`,
      message: `${multimodalAssessment.primaryCondition} detected with ${Math.round(
        multimodalAssessment.confidenceScore * 100
      )}% confidence. Follow IPM steps and re-check in ${advisory.followUpSchedule.nextCheckDays} days.`,
      actionUrl: `/diagnosis/${diagnosis._id}`,
    });
  }

  if (multimodalAssessment.requiresExpertReview) {
    const experts = await User.find({ role: "expert", isActive: true }).select("_id").lean();
    if (experts.length > 0) {
      await Alert.insertMany(
        experts.map((exp) => ({
          user: exp._id,
          field: field._id,
          diagnosis: diagnosis._id,
          type: "expert_review",
          severity: multimodalAssessment.riskLevel === "Critical" ? "critical" : "medium",
          title: `Expert Verification Requested: ${crop.cropName}`,
          message: `Uncertain AI prediction (${multimodalAssessment.primaryCondition}, ${Math.round(
            multimodalAssessment.confidenceScore * 100
          )}% confidence) in ${field.district}, ${field.state}.`,
          actionUrl: `/expert`,
        }))
      );
    }
  }

  return {
    rejected: false,
    diagnosis,
    cropImage,
    advisory,
    weatherRecord,
  };
}

module.exports = { runCropDiagnosisPipeline };
