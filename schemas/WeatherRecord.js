const mongoose = require("mongoose");

const dailyWeatherSchema = new mongoose.Schema(
  {
    date: { type: String, required: true },
    tempMax: { type: Number },
    tempMin: { type: Number },
    humidityMean: { type: Number },
    precipitationMm: { type: Number },
    windMaxKmh: { type: Number },
    weatherCode: { type: Number, default: 0 },
  },
  { _id: false }
);

const weatherRecordSchema = new mongoose.Schema(
  {
    field: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Field",
      required: true,
      index: true,
    },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    current: {
      temperatureC: { type: Number },
      humidityPct: { type: Number },
      precipitationMm: { type: Number },
      windSpeedKmh: { type: Number },
      weatherCode: { type: Number },
      conditionLabel: { type: String, default: "Partly Cloudy" },
    },
    historical7d: [dailyWeatherSchema],
    forecast7d: [dailyWeatherSchema],
    diseaseRiskIndex: { type: Number, default: 0, min: 0, max: 100 },
    riskLevel: {
      type: String,
      enum: ["Low", "Moderate", "High", "Critical"],
      default: "Low",
    },
    riskDrivers: [{ type: String }],
    source: {
      type: String,
      enum: ["open-meteo", "nasa-power", "fallback"],
      default: "open-meteo",
    },
    fetchedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("WeatherRecord", weatherRecordSchema);
