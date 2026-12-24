const Field = require("../../schemas/Field");
const Crop = require("../../schemas/Crop");
const Diagnosis = require("../../schemas/Diagnosis");
const Alert = require("../../schemas/Alert");
const MarketPrice = require("../../schemas/MarketPrice");
const WeatherRecord = require("../../schemas/WeatherRecord");
const { checkAiServiceHealth } = require("../services/aiClient");

async function renderHome(req, res) {
  const [fieldCount, diagnosisCount, marketCount, aiHealth] = await Promise.all([
    Field.countDocuments(),
    Diagnosis.countDocuments(),
    MarketPrice.countDocuments(),
    checkAiServiceHealth(),
  ]);

  res.render("home", {
    title: "AgriSentinel AI — Early Crop Stress, Pest & Disease Risk Intelligence",
    stats: { fieldCount, diagnosisCount, marketCount, aiOnline: aiHealth.online },
  });
}

async function renderDashboard(req, res) {
  const user = req.user;
  const fieldFilter = user.role === "farmer" ? { farmer: user._id } : {};
  const diagFilter = user.role === "farmer" ? { farmer: user._id } : {};

  const [fields, crops, recentDiagnoses, alerts, pendingExpertCount, topMarket] = await Promise.all([
    Field.find(fieldFilter).sort({ createdAt: -1 }).limit(8).lean(),
    Crop.find(fieldFilter).populate("field", "name district state").sort({ createdAt: -1 }).limit(8).lean(),
    Diagnosis.find(diagFilter)
      .populate("field", "name district state")
      .populate("crop", "cropName growthStage")
      .populate("image", "imageUrl qualityMetrics")
      .sort({ createdAt: -1 })
      .limit(6)
      .lean(),
    Alert.find({ user: user._id }).sort({ createdAt: -1 }).limit(6).lean(),
    Diagnosis.countDocuments({ status: "pending_expert" }),
    MarketPrice.find({}).sort({ arrivalDate: -1 }).limit(4).lean(),
  ]);

  const fieldIds = fields.map((f) => f._id);
  const latestWeather = fieldIds.length
    ? await WeatherRecord.find({ field: { $in: fieldIds } }).populate("field", "name").sort({ fetchedAt: -1 }).limit(3).lean()
    : [];

  const highRiskCount = recentDiagnoses.filter((d) =>
    ["High", "Critical"].includes(d.multimodalAssessment?.riskLevel)
  ).length;

  res.render("dashboard", {
    title: "Command Dashboard — AgriSentinel AI",
    fields,
    crops,
    recentDiagnoses,
    alerts,
    pendingExpertCount,
    highRiskCount,
    latestWeather,
    topMarket,
  });
}

module.exports = { renderHome, renderDashboard };
