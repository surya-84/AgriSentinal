const path = require("path");
const Diagnosis = require("../../schemas/Diagnosis");
const Field = require("../../schemas/Field");
const Crop = require("../../schemas/Crop");
const Advisory = require("../../schemas/Advisory");
const ExpertReview = require("../../schemas/ExpertReview");
const { SYMPTOM_OPTIONS, PLANT_PART_OPTIONS } = require("../config/catalog");
const { runCropDiagnosisPipeline } = require("../services/diagnosisPipeline");
const { setFlash } = require("../utils/flash");

async function listDiagnoses(req, res, isApi = false) {
  const filter = req.user.role === "farmer" ? { farmer: req.user._id } : {};
  const diagnoses = await Diagnosis.find(filter)
    .populate("field", "name district state")
    .populate("crop", "cropName variety growthStage")
    .populate("image", "imageUrl qualityMetrics isFollowUp")
    .sort({ createdAt: -1 })
    .lean();

  if (isApi) return res.json({ diagnoses });

  return res.render("diagnosis/index", {
    title: "Crop Health History & Follow-Up Log — AgriSentinel AI",
    diagnoses,
  });
}

async function showNewDiagnosisForm(req, res) {
  const filter = req.user.role === "farmer" ? { farmer: req.user._id } : {};
  const [fields, crops] = await Promise.all([
    Field.find(filter).sort({ name: 1 }).lean(),
    Crop.find(filter).populate("field", "name").sort({ createdAt: -1 }).lean(),
  ]);

  const preselectedCropId = req.query.cropId || "";
  const followUpOf = req.query.followUpOf || "";

  res.render("diagnosis/new", {
    title: "New Crop Health Screening — AgriSentinel AI",
    fields,
    crops,
    symptomOptions: SYMPTOM_OPTIONS,
    plantPartOptions: PLANT_PART_OPTIONS,
    preselectedCropId,
    followUpOf,
    rejectedDiagnosis: null,
  });
}

async function analyzeDiagnosis(req, res, isApi = false) {
  try {
    const {
      fieldId,
      cropId,
      affectedParts,
      visibleSymptoms,
      durationDays,
      spreadPattern,
      severitySelfReport,
      farmerNotes,
      followUpOf,
      sampleImage,
    } = req.body;

    const cropQuery = req.user.role === "farmer" ? { _id: cropId, farmer: req.user._id } : { _id: cropId };
    const crop = await Crop.findOne(cropQuery);
    if (!crop) {
      const msg = "Please select a valid registered crop.";
      if (isApi) return res.status(404).json({ error: msg });
      setFlash(res, "danger", msg);
      return res.redirect("/diagnosis/new");
    }

    const field = await Field.findById(fieldId || crop.field);
    if (!field) {
      const msg = "Associated agricultural field not found.";
      if (isApi) return res.status(404).json({ error: msg });
      setFlash(res, "danger", msg);
      return res.redirect("/diagnosis/new");
    }

    let sampleImagePath = null;
    if (!req.file && sampleImage) {
      const safeName = path.basename(String(sampleImage));
      sampleImagePath = path.resolve(__dirname, "..", "..", "frontend", "public", "samples", safeName);
    }

    const result = await runCropDiagnosisPipeline({
      farmerId: crop.farmer,
      field,
      crop,
      uploadedFile: req.file || null,
      sampleImagePath,
      symptomInput: {
        affectedParts,
        visibleSymptoms,
        durationDays,
        spreadPattern,
        severitySelfReport,
        farmerNotes,
      },
      followUpOfId: followUpOf || null,
    });

    if (result.rejected) {
      if (isApi) {
        return res.status(422).json({
          rejected: true,
          message: "Image failed computer vision quality validation. Please upload a clearer leaf photograph.",
          diagnosis: result.diagnosis,
          qualityMetrics: result.cropImage.qualityMetrics,
        });
      }

      const filter = req.user.role === "farmer" ? { farmer: req.user._id } : {};
      const [fields, crops] = await Promise.all([
        Field.find(filter).sort({ name: 1 }).lean(),
        Crop.find(filter).populate("field", "name").sort({ createdAt: -1 }).lean(),
      ]);

      return res.status(422).render("diagnosis/new", {
        title: "Re-upload Clearer Photograph — AgriSentinel AI",
        fields,
        crops,
        symptomOptions: SYMPTOM_OPTIONS,
        plantPartOptions: PLANT_PART_OPTIONS,
        preselectedCropId: String(crop._id),
        followUpOf: followUpOf || "",
        rejectedDiagnosis: {
          diagnosis: result.diagnosis,
          qualityMetrics: result.cropImage.qualityMetrics,
          imageUrl: result.cropImage.imageUrl,
        },
      });
    }

    if (isApi) {
      return res.status(201).json({
        rejected: false,
        diagnosis: result.diagnosis,
        advisory: result.advisory,
        qualityMetrics: result.cropImage.qualityMetrics,
      });
    }

    setFlash(
      res,
      result.diagnosis.multimodalAssessment.requiresExpertReview ? "warning" : "success",
      result.diagnosis.multimodalAssessment.requiresExpertReview
        ? "Assessment generated and forwarded to Agricultural Experts due to borderline confidence."
        : "Multimodal crop health assessment and IPM advisory generated!"
    );
    return res.redirect(`/diagnosis/${result.diagnosis._id}`);
  } catch (err) {
    if (isApi) return res.status(400).json({ error: err.message });
    setFlash(res, "danger", err.message);
    return res.redirect("/diagnosis/new");
  }
}

async function getDiagnosisDetail(req, res, isApi = false) {
  const filter = req.user.role === "farmer" ? { _id: req.params.id, farmer: req.user._id } : { _id: req.params.id };
  const diagnosis = await Diagnosis.findOne(filter)
    .populate("farmer", "name email phone")
    .populate("field", "name state district village latitude longitude soilType irrigationMethod")
    .populate("crop", "cropName variety growthStage plantingDate healthStatus")
    .populate("image")
    .lean();

  if (!diagnosis) {
    if (isApi) return res.status(404).json({ error: "Diagnosis record not found." });
    setFlash(res, "danger", "Diagnosis report not found.");
    return res.redirect("/diagnosis");
  }

  const [advisory, expertReviews, followUps] = await Promise.all([
    Advisory.findOne({ diagnosis: diagnosis._id }).sort({ createdAt: -1 }).lean(),
    ExpertReview.find({ diagnosis: diagnosis._id }).populate("expert", "name expertise").sort({ createdAt: -1 }).lean(),
    Diagnosis.find({ $or: [{ followUpOf: diagnosis._id }, ...(diagnosis.followUpOf ? [{ _id: diagnosis.followUpOf }] : [])] })
      .populate("image", "imageUrl")
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  if (isApi) {
    return res.json({ diagnosis, advisory, expertReviews, followUps });
  }

  return res.render("diagnosis/show", {
    title: `Assessment: ${diagnosis.multimodalAssessment?.primaryCondition || diagnosis.aiScreening?.predictedCondition}`,
    diagnosis,
    advisory,
    expertReviews,
    followUps,
  });
}

module.exports = {
  listDiagnoses,
  showNewDiagnosisForm,
  analyzeDiagnosis,
  getDiagnosisDetail,
};
