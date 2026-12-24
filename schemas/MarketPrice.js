const mongoose = require("mongoose");

const pricePointSchema = new mongoose.Schema(
  {
    date: { type: String, required: true },
    modalPrice: { type: Number, required: true },
  },
  { _id: false }
);

const marketPriceSchema = new mongoose.Schema(
  {
    commodity: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    variety: {
      type: String,
      trim: true,
      default: "FAQ / Standard",
    },
    state: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    district: {
      type: String,
      required: true,
      trim: true,
    },
    mandiName: {
      type: String,
      required: true,
      trim: true,
    },
    minPrice: {
      type: Number,
      required: true,
    },
    maxPrice: {
      type: Number,
      required: true,
    },
    modalPrice: {
      type: Number,
      required: true,
    },
    unit: {
      type: String,
      default: "INR / Quintal",
    },
    arrivalDate: {
      type: Date,
      default: Date.now,
    },
    trend: {
      type: String,
      enum: ["up", "down", "stable"],
      default: "stable",
    },
    changePct: {
      type: Number,
      default: 0,
    },
    source: {
      type: String,
      default: "AGMARKNET Reference Feed",
    },
    priceHistory: [pricePointSchema],
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("MarketPrice", marketPriceSchema);
