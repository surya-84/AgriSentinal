const mongoose = require("mongoose");

const cropSchema = new mongoose.Schema(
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
    cropName: {
      type: String,
      enum: ["Tomato", "Potato", "Rice", "Wheat", "Cotton", "Maize", "Chilli", "Groundnut"],
      required: true,
      trim: true,
    },
    variety: {
      type: String,
      trim: true,
      default: "Local Hybrid",
    },
    season: {
      type: String,
      enum: ["Kharif", "Rabi", "Zaid", "Perennial"],
      default: "Kharif",
    },
    plantingDate: {
      type: Date,
      required: true,
    },
    growthStage: {
      type: String,
      enum: ["Seedling", "Vegetative", "Flowering", "Fruiting / Grain Fill", "Maturation"],
      required: true,
    },
    expectedHarvestDate: {
      type: Date,
    },
    healthStatus: {
      type: String,
      enum: ["Healthy", "Watch", "At Risk", "Critical", "Recovered"],
      default: "Healthy",
    },
    lastAssessedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Crop", cropSchema);
