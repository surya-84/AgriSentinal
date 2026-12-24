const mongoose = require("mongoose");

const fieldSchema = new mongoose.Schema(
  {
    farmer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    state: {
      type: String,
      required: true,
      trim: true,
    },
    district: {
      type: String,
      required: true,
      trim: true,
    },
    village: {
      type: String,
      trim: true,
      default: "",
    },
    latitude: {
      type: Number,
      required: true,
      min: -90,
      max: 90,
    },
    longitude: {
      type: Number,
      required: true,
      min: -180,
      max: 180,
    },
    location: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },
      coordinates: {
        type: [Number],
        required: true,
      },
    },
    areaAcres: {
      type: Number,
      required: true,
      min: 0.1,
    },
    soilType: {
      type: String,
      enum: ["Alluvial", "Black Cotton", "Red Loam", "Sandy Loam", "Clay Loam", "Laterite"],
      required: true,
    },
    soilPh: {
      type: Number,
      min: 3.5,
      max: 9.5,
      default: 6.8,
    },
    irrigationMethod: {
      type: String,
      enum: ["Rainfed", "Drip", "Sprinkler", "Canal", "Borewell / Flood"],
      required: true,
    },
    waterAvailability: {
      type: String,
      enum: ["Low", "Moderate", "High"],
      default: "Moderate",
    },
    notes: {
      type: String,
      trim: true,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

fieldSchema.index({ location: "2dsphere" });

fieldSchema.pre("validate", function syncGeoJson() {
  if (typeof this.longitude === "number" && typeof this.latitude === "number") {
    this.location = {
      type: "Point",
      coordinates: [this.longitude, this.latitude],
    };
  }
});

module.exports = mongoose.model("Field", fieldSchema);
