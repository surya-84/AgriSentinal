const Crop = require("../../schemas/Crop");
const Field = require("../../schemas/Field");
const { CROP_CATALOG } = require("../config/catalog");
const { setFlash } = require("../utils/flash");

async function listCrops(req, res, isApi = false) {
  const filter = req.user.role === "farmer" ? { farmer: req.user._id } : {};
  const [crops, fields] = await Promise.all([
    Crop.find(filter).populate("field", "name district state areaAcres").sort({ createdAt: -1 }).lean(),
    Field.find(filter).sort({ name: 1 }).lean(),
  ]);

  if (isApi) return res.json({ crops });

  return res.render("crops/index", {
    title: "Crops & Growth Stages — AgriSentinel AI",
    crops,
    fields,
    cropOptions: CROP_CATALOG.map((c) => c.cropName),
  });
}

async function createCrop(req, res, isApi = false) {
  try {
    const { fieldId, cropName, variety, season, plantingDate, growthStage, expectedHarvestDate } = req.body;
    const fieldQuery =
      req.user.role === "farmer" ? { _id: fieldId, farmer: req.user._id } : { _id: fieldId };
    const field = await Field.findOne(fieldQuery);
    if (!field) {
      const msg = "Selected field not found.";
      if (isApi) return res.status(404).json({ error: msg });
      setFlash(res, "danger", msg);
      return res.redirect("/crops");
    }

    const crop = await Crop.create({
      farmer: field.farmer,
      field: field._id,
      cropName,
      variety: variety || "Local Hybrid",
      season: season || "Kharif",
      plantingDate: plantingDate ? new Date(plantingDate) : new Date(),
      growthStage: growthStage || "Vegetative",
      expectedHarvestDate: expectedHarvestDate ? new Date(expectedHarvestDate) : undefined,
    });

    if (isApi) return res.status(201).json({ crop });
    setFlash(res, "success", `Added ${crop.cropName} (${crop.growthStage}) to ${field.name}.`);
    return res.redirect("/crops");
  } catch (err) {
    if (isApi) return res.status(400).json({ error: err.message });
    setFlash(res, "danger", err.message);
    return res.redirect("/crops");
  }
}

async function updateCrop(req, res, isApi = false) {
  try {
    const filter = req.user.role === "farmer" ? { _id: req.params.id, farmer: req.user._id } : { _id: req.params.id };
    const allowed = {};
    for (const key of ["cropName", "variety", "season", "growthStage", "healthStatus", "plantingDate", "expectedHarvestDate"]) {
      if (req.body[key] !== undefined && req.body[key] !== "") {
        allowed[key] = req.body[key];
      }
    }

    const crop = await Crop.findOneAndUpdate(filter, allowed, {
      returnDocument: "after",
      runValidators: true,
    });
    if (!crop) {
      if (isApi) return res.status(404).json({ error: "Crop not found." });
      setFlash(res, "danger", "Crop not found.");
      return res.redirect("/crops");
    }

    if (isApi) return res.json({ crop });
    setFlash(res, "success", `Updated ${crop.cropName} growth stage to ${crop.growthStage}.`);
    return res.redirect("/crops");
  } catch (err) {
    if (isApi) return res.status(400).json({ error: err.message });
    setFlash(res, "danger", err.message);
    return res.redirect("/crops");
  }
}

async function deleteCrop(req, res, isApi = false) {
  const filter = req.user.role === "farmer" ? { _id: req.params.id, farmer: req.user._id } : { _id: req.params.id };
  const crop = await Crop.findOneAndDelete(filter);
  if (!crop) {
    if (isApi) return res.status(404).json({ error: "Crop not found." });
    setFlash(res, "danger", "Crop not found.");
    return res.redirect("/crops");
  }
  if (isApi) return res.json({ deleted: true, id: crop._id });
  setFlash(res, "info", `Removed ${crop.cropName}.`);
  return res.redirect("/crops");
}

module.exports = { listCrops, createCrop, updateCrop, deleteCrop };
