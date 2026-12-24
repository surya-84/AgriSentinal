const { CROP_CATALOG } = require("../config/catalog");
const MarketPrice = require("../../schemas/MarketPrice");

async function evaluateCropSuitability({
  soilType = "Red Loam",
  soilPh = 6.6,
  waterAvailability = "Moderate",
  avgTemperatureC = 27,
  season = "Kharif",
  areaAcres = 1,
}) {
  const marketRows = await MarketPrice.find({}).lean();
  const marketByCrop = new Map();
  for (const row of marketRows) {
    if (!marketByCrop.has(row.commodity)) {
      marketByCrop.set(row.commodity, row);
    }
  }

  const waterScale = { Low: 1, Moderate: 2, High: 3 };

  const ranked = CROP_CATALOG.map((crop) => {
    let score = 40;
    const reasons = [];

    if (crop.idealSoils.includes(soilType)) {
      score += 24;
      reasons.push(`${soilType} is well-suited`);
    } else {
      score += 8;
      reasons.push(`${soilType} requires organic amendment`);
    }

    if (soilPh >= crop.phRange[0] && soilPh <= crop.phRange[1]) {
      score += 14;
      reasons.push(`pH ${soilPh} within optimal [${crop.phRange[0]}–${crop.phRange[1]}]`);
    } else {
      score += 4;
      reasons.push(`pH ${soilPh} slightly outside optimal range`);
    }

    if (avgTemperatureC >= crop.tempRange[0] && avgTemperatureC <= crop.tempRange[1]) {
      score += 12;
      reasons.push(`Climate ${avgTemperatureC}°C aligns with growth band`);
    } else {
      score += 3;
      reasons.push(`Temperature ${avgTemperatureC}°C adds thermal stress`);
    }

    if (waterScale[waterAvailability] >= waterScale[crop.waterNeed]) {
      score += 10;
      reasons.push(`Water availability (${waterAvailability}) meets ${crop.waterNeed} demand`);
    } else {
      score -= 8;
      reasons.push(`Water availability (${waterAvailability}) is tight for ${crop.waterNeed} water crop`);
    }

    if (crop.seasons.includes(season)) {
      score += 6;
    }

    score = Math.max(25, Math.min(98, score));

    const market = marketByCrop.get(crop.cropName);
    const modalPrice = market ? market.modalPrice : crop.fallbackPricePerQuintal;
    const mandiInfo = market ? `${market.mandiName}, ${market.state}` : "Baseline MSP / Reference";

    const grossRevenuePerAcre = crop.expectedYieldQuintalsPerAcre * modalPrice;
    const netProfitPerAcre = grossRevenuePerAcre - crop.costPerAcre;
    const totalEstimatedProfit = Math.round(netProfitPerAcre * areaAcres);
    const roiPct = Math.round((netProfitPerAcre / crop.costPerAcre) * 100);

    return {
      cropName: crop.cropName,
      suitabilityScore: score,
      suitabilityTier: score >= 80 ? "Highly Suitable" : score >= 62 ? "Suitable" : "Marginal",
      durationDays: crop.durationDays,
      waterNeed: crop.waterNeed,
      costPerAcre: crop.costPerAcre,
      expectedYieldQuintalsPerAcre: crop.expectedYieldQuintalsPerAcre,
      modalPrice,
      mandiInfo,
      grossRevenuePerAcre,
      netProfitPerAcre,
      totalEstimatedProfit,
      roiPct,
      reasons,
    };
  });

  ranked.sort((a, b) => b.suitabilityScore - a.suitabilityScore || b.netProfitPerAcre - a.netProfitPerAcre);
  return ranked;
}

module.exports = { evaluateCropSuitability };
