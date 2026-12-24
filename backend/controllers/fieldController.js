const Field = require("../../schemas/Field");
const Crop = require("../../schemas/Crop");
const Diagnosis = require("../../schemas/Diagnosis");
const { getFieldWeather } = require("../services/weatherService");
const { setFlash } = require("../utils/flash");

function fieldOwnershipQuery(user, id) {
  if (user.role === "admin" || user.role === "expert") return { _id: id };
  return { _id: id, farmer: user._id };
}

async function listFields(req, res, isApi = false) {
  const filter = req.user.role === "farmer" ? { farmer: req.user._id } : {};
  const fields = await Field.find(filter).populate("farmer", "name email").sort({ createdAt: -1 }).lean();

  if (isApi) return res.json({ fields });

  const crops = await Crop.find(filter).select("field cropName healthStatus").lean();
  const cropCountMap = new Map();
  for (const c of crops) {
    const key = String(c.field);
    cropCountMap.set(key, (cropCountMap.get(key) || 0) + 1);
  }

  return res.render("fields/index", {
    title: "Field Registry & GPS Mapping — AgriSentinel AI",
    fields,
    cropCountMap,
  });
}

async function createField(req, res, isApi = false) {
  try {
    const {
      name,
      state,
      district,
      village,
      latitude,
      longitude,
      areaAcres,
      soilType,
      soilPh,
      irrigationMethod,
      waterAvailability,
      notes,
    } = req.body;

    const field = await Field.create({
      farmer: req.user._id,
      name,
      state,
      district,
      village: village || "",
      latitude: Number(latitude),
      longitude: Number(longitude),
      areaAcres: Number(areaAcres),
      soilType,
      soilPh: soilPh ? Number(soilPh) : 6.8,
      irrigationMethod,
      waterAvailability: waterAvailability || "Moderate",
      notes: notes || "",
    });

    // Fetch initial Open-Meteo snapshot asynchronously without blocking failure
    getFieldWeather(field).catch(() => {});

    if (isApi) return res.status(201).json({ field });
    setFlash(res, "success", `Field "${field.name}" registered with GPS coordinates (${field.latitude.toFixed(4)}, ${field.longitude.toFixed(4)}).`);
    return res.redirect("/fields");
  } catch (err) {
    if (isApi) return res.status(400).json({ error: err.message });
    setFlash(res, "danger", `Could not register field: ${err.message}`);
    return res.redirect("/fields");
  }
}

async function getFieldDetail(req, res, isApi = false) {
  const field = await Field.findOne(fieldOwnershipQuery(req.user, req.params.id))
    .populate("farmer", "name email phone")
    .lean();

  if (!field) {
    if (isApi) return res.status(404).json({ error: "Field not found." });
    setFlash(res, "danger", "Field not found or unauthorized.");
    return res.redirect("/fields");
  }

  const [crops, diagnoses, weather] = await Promise.all([
    Crop.find({ field: field._id }).sort({ createdAt: -1 }).lean(),
    Diagnosis.find({ field: field._id })
      .populate("crop", "cropName growthStage")
      .populate("image", "imageUrl")
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    getFieldWeather(field),
  ]);

  if (isApi) return res.json({ field, crops, diagnoses, weather });

  return res.render("fields/show", {
    title: `${field.name} — Field Details`,
    field,
    crops,
    diagnoses,
    weather,
  });
}

async function updateField(req, res, isApi = false) {
  try {
    const updates = { ...req.body };
    if (updates.latitude !== undefined) updates.latitude = Number(updates.latitude);
    if (updates.longitude !== undefined) updates.longitude = Number(updates.longitude);
    if (updates.areaAcres !== undefined) updates.areaAcres = Number(updates.areaAcres);
    if (updates.soilPh !== undefined) updates.soilPh = Number(updates.soilPh);
    if (typeof updates.latitude === "number" && typeof updates.longitude === "number") {
      updates.location = { type: "Point", coordinates: [updates.longitude, updates.latitude] };
    }

    const field = await Field.findOneAndUpdate(
      fieldOwnershipQuery(req.user, req.params.id),
      updates,
      { returnDocument: "after", runValidators: true }
    );
    if (!field) {
      if (isApi) return res.status(404).json({ error: "Field not found." });
      setFlash(res, "danger", "Field not found.");
      return res.redirect("/fields");
    }
    if (isApi) return res.json({ field });
    setFlash(res, "success", `Updated field "${field.name}".`);
    return res.redirect(`/fields/${field._id}`);
  } catch (err) {
    if (isApi) return res.status(400).json({ error: err.message });
    setFlash(res, "danger", err.message);
    return res.redirect(`/fields/${req.params.id}`);
  }
}

async function deleteField(req, res, isApi = false) {
  const field = await Field.findOneAndDelete(fieldOwnershipQuery(req.user, req.params.id));
  if (!field) {
    if (isApi) return res.status(404).json({ error: "Field not found." });
    setFlash(res, "danger", "Field not found.");
    return res.redirect("/fields");
  }
  await Crop.deleteMany({ field: field._id });
  if (isApi) return res.json({ deleted: true, id: field._id });
  setFlash(res, "info", `Removed field "${field.name}".`);
  return res.redirect("/fields");
}

module.exports = { listFields, createField, getFieldDetail, updateField, deleteField };
