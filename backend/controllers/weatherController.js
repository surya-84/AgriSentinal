const Field = require("../../schemas/Field");
const Crop = require("../../schemas/Crop");
const { getFieldWeather } = require("../services/weatherService");
const { setFlash } = require("../utils/flash");

async function renderWeatherDashboard(req, res) {
  const filter = req.user.role === "farmer" ? { farmer: req.user._id } : {};
  const fields = await Field.find(filter).sort({ name: 1 }).lean();

  if (fields.length === 0) {
    return res.render("weather/index", {
      title: "Weather Intelligence — AgriSentinel AI",
      fields: [],
      selectedField: null,
      weather: null,
      crops: [],
    });
  }

  const selectedField =
    fields.find((f) => String(f._id) === String(req.query.fieldId)) || fields[0];
  const crops = await Crop.find({ field: selectedField._id }).lean();
  const primaryCrop = crops[0] || { cropName: "Tomato", growthStage: "Vegetative" };

  const weather = await getFieldWeather(selectedField, {
    cropName: primaryCrop.cropName,
    growthStage: primaryCrop.growthStage,
    forceRefresh: req.query.refresh === "1",
  });

  return res.render("weather/index", {
    title: `Weather Intelligence: ${selectedField.name} — AgriSentinel AI`,
    fields,
    selectedField,
    weather,
    crops,
  });
}

async function getFieldWeatherApi(req, res) {
  try {
    const query =
      req.user.role === "farmer"
        ? { _id: req.params.fieldId, farmer: req.user._id }
        : { _id: req.params.fieldId };
    const field = await Field.findOne(query).lean();
    if (!field) return res.status(404).json({ error: "Field not found." });

    const crop = await Crop.findOne({ field: field._id }).lean();
    const weather = await getFieldWeather(field, {
      cropName: crop?.cropName || "Tomato",
      growthStage: crop?.growthStage || "Vegetative",
      forceRefresh: req.query.refresh === "1",
    });
    return res.json({ field: field.name, weather });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

async function refreshFieldWeather(req, res) {
  setFlash(res, "success", "Refreshed live meteorological data from Open-Meteo.");
  return res.redirect(`/weather?fieldId=${req.params.fieldId}&refresh=1`);
}

module.exports = { renderWeatherDashboard, getFieldWeatherApi, refreshFieldWeather };
