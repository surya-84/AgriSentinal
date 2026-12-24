const mongoose = require("mongoose");

const cropImageSchema = new mongoose.Schema(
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
    },
    crop: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Crop",
      required: true,
    },
    diagnosis: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Diagnosis",
    },
    originalFilename: {
      type: String,
      trim: true,
    },
    imageUrl: {
      type: String,
      required: true,
    },
    storageProvider: {
      type: String,
      enum: ["local", "cloudinary", "sample"],
      default: "local",
    },
    publicId: {
      type: String,
      default: "",
    },
    isFollowUp: {
      type: Boolean,
      default: false,
    },
    qualityMetrics: {
      width: { type: Number, default: 0 },
      height: { type: Number, default: 0 },
      blurScore: { type: Number, default: 0 },
      brightnessScore: { type: Number, default: 0 },
      contrastScore: { type: Number, default: 0 },
      leafVisibilityScore: { type: Number, default: 0 },
      overallQualityScore: { type: Number, default: 0 },
      isAcceptable: { type: Boolean, default: true },
      rejectionReasons: [{ type: String }],
      analyzerEngine: { type: String, default: "python-fastapi" },
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("CropImage", cropImageSchema);
