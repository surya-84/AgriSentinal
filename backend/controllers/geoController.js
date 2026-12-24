const Field = require("../../schemas/Field");
const Diagnosis = require("../../schemas/Diagnosis");

async function getGeoMonitoringData(req, res, isApi = false) {
  const fields = await Field.find({}).populate("farmer", "name").lean();
  const diagnoses = await Diagnosis.find({ status: { $ne: "needs_better_image" } })
    .populate("field", "name district state latitude longitude")
    .populate("crop", "cropName growthStage")
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();

  const latestByField = new Map();
  for (const d of diagnoses) {
    if (d.field && !latestByField.has(String(d.field._id))) {
      latestByField.set(String(d.field._id), d);
    }
  }

  const markers = fields.map((f) => {
    const latest = latestByField.get(String(f._id));
    return {
      fieldId: String(f._id),
      fieldName: f.name,
      farmerName: f.farmer?.name || "Farmer",
      district: f.district,
      state: f.state,
      latitude: f.latitude,
      longitude: f.longitude,
      areaAcres: f.areaAcres,
      riskLevel: latest?.multimodalAssessment?.riskLevel || "Low",
      primaryCondition: latest?.multimodalAssessment?.primaryCondition || "No recent screening",
      cropName: latest?.crop?.cropName || "Mixed",
      diagnosisId: latest ? String(latest._id) : null,
    };
  });

  // District + Condition cluster aggregation for scouting prioritization
  const clusterMap = new Map();
  for (const d of diagnoses) {
    if (!d.field || d.aiScreening?.isHealthy) continue;
    const cond = d.multimodalAssessment?.primaryCondition || d.aiScreening?.predictedCondition;
    const key = `${d.field.district}|${d.field.state}|${cond}`;
    if (!clusterMap.has(key)) {
      clusterMap.set(key, {
        district: d.field.district,
        state: d.field.state,
        condition: cond,
        cases: 0,
        highRiskCases: 0,
      });
    }
    const bucket = clusterMap.get(key);
    bucket.cases += 1;
    if (["High", "Critical"].includes(d.multimodalAssessment?.riskLevel)) {
      bucket.highRiskCases += 1;
    }
  }

  const clusters = Array.from(clusterMap.values()).sort((a, b) => b.cases - a.cases);

  if (isApi) return res.json({ markers, clusters });

  return res.render("geo/index", {
    title: "Geospatial Crop-Health Monitoring — AgriSentinel AI",
    markers,
    clusters,
  });
}

module.exports = { getGeoMonitoringData };
