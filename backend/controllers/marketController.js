const MarketPrice = require("../../schemas/MarketPrice");
const Field = require("../../schemas/Field");
const { evaluateCropSuitability } = require("../services/suitabilityService");
const { getFieldWeather } = require("../services/weatherService");

async function listMarketPrices(req, res, isApi = false) {
  const { commodity, state } = req.query;
  const query = {};
  if (commodity && commodity !== "All") query.commodity = commodity;
  if (state && state !== "All") query.state = state;

  const [prices, allCommodities, allStates] = await Promise.all([
    MarketPrice.find(query).sort({ commodity: 1, modalPrice: -1 }).lean(),
    MarketPrice.distinct("commodity"),
    MarketPrice.distinct("state"),
  ]);

  if (isApi) return res.json({ prices, commodities: allCommodities, states: allStates });

  return res.render("market/index", {
    title: "Mandi Market Intelligence — AgriSentinel AI",
    prices,
    commodities: allCommodities.sort(),
    states: allStates.sort(),
    filters: { commodity: commodity || "All", state: state || "All" },
  });
}

async function renderSuitability(req, res, isApi = false) {
  const fieldFilter = req.user.role === "farmer" ? { farmer: req.user._id } : {};
  const fields = await Field.find(fieldFilter).sort({ name: 1 }).lean();

  let soilType = req.query.soilType || "Red Loam";
  let soilPh = Number(req.query.soilPh || 6.6);
  let waterAvailability = req.query.waterAvailability || "Moderate";
  let season = req.query.season || "Kharif";
  let areaAcres = Number(req.query.areaAcres || 2.5);
  let avgTemperatureC = Number(req.query.avgTemperatureC || 27);
  let selectedFieldId = req.query.fieldId || "";

  if (selectedFieldId) {
    const f = fields.find((item) => String(item._id) === String(selectedFieldId));
    if (f) {
      soilType = f.soilType;
      soilPh = f.soilPh || 6.6;
      waterAvailability = f.waterAvailability || "Moderate";
      areaAcres = f.areaAcres || 2;
      try {
        const wx = await getFieldWeather(f);
        if (wx?.current?.temperatureC) avgTemperatureC = Math.round(wx.current.temperatureC);
      } catch {
        // Ignore if weather lookup fails
      }
    }
  }

  const recommendations = await evaluateCropSuitability({
    soilType,
    soilPh,
    waterAvailability,
    avgTemperatureC,
    season,
    areaAcres,
  });

  if (isApi) {
    return res.json({
      inputs: { soilType, soilPh, waterAvailability, avgTemperatureC, season, areaAcres },
      recommendations,
    });
  }

  return res.render("suitability/index", {
    title: "Crop Suitability & Profitability — AgriSentinel AI",
    fields,
    selectedFieldId,
    inputs: { soilType, soilPh, waterAvailability, avgTemperatureC, season, areaAcres },
    recommendations,
  });
}

module.exports = { listMarketPrices, renderSuitability };
