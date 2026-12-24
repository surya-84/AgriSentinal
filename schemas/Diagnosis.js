const mongoose = require("mongoose");

const diagnosisSchema = new mongoose.Schema(
  {
    farmer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    field: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Field",
      required: true,
      index: true,
    },
    crop: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Crop",
      required: true,
      index: true,
    },
    image: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CropImage",
    },
    followUpOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Diagnosis",
      default: null,
    },
    symptomQuestionnaire: {
      affectedParts: [{ type: String }],
      visibleSymptoms: [{ type: String }],
      durationDays: { type: Number, default: 3, min: 0 },
      spreadPattern: {
        type: String,
        enum: ["Isolated Plants", "Cluster / Patch", "Field Edge", "Widespread", "None Observed"],
        default: "Isolated Plants",
      },
      severitySelfReport: {
        type: String,
        enum: ["None", "Mild", "Moderate", "Severe"],
        default: "Mild",
      },
      farmerNotes: { type: String, trim: true, default: "" },
    },
    aiScreening: {
      predictedCondition: { type: String, default: "Pending" },
      diseaseCategory: {
        type: String,
        enum: ["Healthy", "Fungal", "Bacterial", "Viral", "Pest", "Abiotic Stress", "Uncertain"],
        default: "Uncertain",
      },
      confidence: { type: Number, default: 0, min: 0, max: 1 },
      isHealthy: { type: Boolean, default: false },
      topPredictions: [
        {
          condition: { type: String },
          category: { type: String },
          probability: { type: Number },
        },
      ],
      visualFeatures: {
        greenRatio: { type: Number, default: 0 },
        yellowRatio: { type: Number, default: 0 },
        necroticRatio: { type: Number, default: 0 },
        whiteSpotRatio: { type: Number, default: 0 },
      },
      engine: { type: String, default: "python-fastapi" },
    },
    weatherRisk: {
      riskScore: { type: Number, default: 0, min: 0, max: 100 },
      riskLevel: {
        type: String,
        enum: ["Low", "Moderate", "High", "Critical"],
        default: "Low",
      },
      temperatureC: { type: Number },
      humidityPct: { type: Number },
      rainfallMm: { type: Number },
      favorableDiseases: [{ type: String }],
      summary: { type: String, default: "" },
    },
    multimodalAssessment: {
      overallRiskScore: { type: Number, default: 0, min: 0, max: 100 },
      riskLevel: {
        type: String,
        enum: ["Low", "Moderate", "High", "Critical"],
        default: "Low",
      },
      primaryCondition: { type: String, default: "" },
      confidenceScore: { type: Number, default: 0, min: 0, max: 1 },
      uncertaintyScore: { type: Number, default: 0, min: 0, max: 1 },
      requiresExpertReview: { type: Boolean, default: false },
      uncertaintyReasons: [{ type: String }],
      evidenceBreakdown: [
        {
          modality: { type: String },
          signal: { type: String },
          weight: { type: Number },
          impact: { type: String },
        },
      ],
      explanation: { type: String, default: "" },
    },
    status: {
      type: String,
      enum: ["needs_better_image", "completed", "pending_expert", "expert_verified"],
      default: "completed",
      index: true,
    },
    finalVerifiedCondition: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Diagnosis", diagnosisSchema);
