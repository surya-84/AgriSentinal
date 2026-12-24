const mongoose = require("mongoose");

const advisorySchema = new mongoose.Schema(
  {
    diagnosis: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Diagnosis",
      required: true,
      index: true,
    },
    farmer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    cropName: {
      type: String,
      required: true,
    },
    condition: {
      type: String,
      required: true,
    },
    riskLevel: {
      type: String,
      enum: ["Low", "Moderate", "High", "Critical"],
      default: "Low",
    },
    ipmPlan: {
      immediateInspection: [{ type: String }],
      culturalPractices: [{ type: String }],
      biologicalControls: [{ type: String }],
      chemicalGuidance: [{ type: String }],
      preventiveChecklist: [{ type: String }],
    },
    followUpSchedule: {
      nextCheckDays: { type: Number, default: 5 },
      instructions: { type: String, default: "" },
    },
    generatedBy: {
      type: String,
      enum: ["ai-ipm-engine", "agricultural-expert"],
      default: "ai-ipm-engine",
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Advisory", advisorySchema);
