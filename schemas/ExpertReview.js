const mongoose = require("mongoose");

const expertReviewSchema = new mongoose.Schema(
  {
    diagnosis: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Diagnosis",
      required: true,
      index: true,
    },
    expert: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    originalPrediction: {
      type: String,
      required: true,
    },
    verifiedCondition: {
      type: String,
      required: true,
      trim: true,
    },
    action: {
      type: String,
      enum: ["confirmed", "corrected", "needs_more_info"],
      required: true,
    },
    confidenceOverride: {
      type: Number,
      min: 0,
      max: 1,
      default: 0.92,
    },
    clinicalNotes: {
      type: String,
      required: true,
      trim: true,
    },
    treatmentGuidance: {
      type: String,
      trim: true,
      default: "",
    },
    followUpDays: {
      type: Number,
      default: 5,
      min: 1,
    },
    reviewedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("ExpertReview", expertReviewSchema);
