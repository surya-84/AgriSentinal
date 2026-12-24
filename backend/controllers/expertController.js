const Diagnosis = require("../../schemas/Diagnosis");
const ExpertReview = require("../../schemas/ExpertReview");
const Advisory = require("../../schemas/Advisory");
const Alert = require("../../schemas/Alert");
const Crop = require("../../schemas/Crop");
const { createOrUpdateAdvisory } = require("../services/advisoryService");
const { setFlash } = require("../utils/flash");

async function listPendingCases(req, res, isApi = false) {
  const [pending, reviewed] = await Promise.all([
    Diagnosis.find({ status: "pending_expert" })
      .populate("farmer", "name phone state district")
      .populate("field", "name district state soilType irrigationMethod")
      .populate("crop", "cropName variety growthStage")
      .populate("image")
      .sort({ createdAt: -1 })
      .lean(),
    ExpertReview.find({})
      .populate("expert", "name expertise")
      .populate({
        path: "diagnosis",
        populate: [
          { path: "crop", select: "cropName growthStage" },
          { path: "field", select: "name district state" },
        ],
      })
      .sort({ reviewedAt: -1 })
      .limit(12)
      .lean(),
  ]);

  if (isApi) return res.json({ pending, reviewed });

  return res.render("expert/dashboard", {
    title: "Expert Verification Queue — AgriSentinel AI",
    pending,
    reviewed,
  });
}

async function submitExpertReview(req, res, isApi = false) {
  try {
    const {
      diagnosisId,
      verifiedCondition,
      action,
      confidenceOverride,
      clinicalNotes,
      treatmentGuidance,
      followUpDays,
    } = req.body;

    const diagnosis = await Diagnosis.findById(diagnosisId).populate("crop", "cropName").populate("field", "name");
    if (!diagnosis) {
      const msg = "Diagnosis record not found.";
      if (isApi) return res.status(404).json({ error: msg });
      setFlash(res, "danger", msg);
      return res.redirect("/expert");
    }

    const finalCondition = String(verifiedCondition || diagnosis.multimodalAssessment?.primaryCondition || "").trim();
    const review = await ExpertReview.create({
      diagnosis: diagnosis._id,
      expert: req.user._id,
      originalPrediction: diagnosis.aiScreening?.predictedCondition || "Pending",
      verifiedCondition: finalCondition,
      action: ["confirmed", "corrected", "needs_more_info"].includes(action) ? action : "confirmed",
      confidenceOverride: confidenceOverride ? Number(confidenceOverride) : 0.94,
      clinicalNotes: String(clinicalNotes || "").trim(),
      treatmentGuidance: String(treatmentGuidance || "").trim(),
      followUpDays: Number(followUpDays || 5),
    });

    diagnosis.status = action === "needs_more_info" ? "needs_better_image" : "expert_verified";
    diagnosis.finalVerifiedCondition = finalCondition;
    diagnosis.multimodalAssessment.primaryCondition = finalCondition;
    diagnosis.multimodalAssessment.confidenceScore = review.confidenceOverride;
    diagnosis.multimodalAssessment.uncertaintyScore = Number((1 - review.confidenceOverride).toFixed(2));
    diagnosis.multimodalAssessment.requiresExpertReview = false;
    await diagnosis.save();

    const isHealthy = /healthy/i.test(finalCondition);
    const inferredCategory = isHealthy
      ? "Healthy"
      : /virus|curl/i.test(finalCondition)
        ? "Viral"
        : /bacterial/i.test(finalCondition)
          ? "Bacterial"
          : /pest|thrips|bollworm/i.test(finalCondition)
            ? "Pest"
            : "Fungal";

    await Advisory.deleteMany({ diagnosis: diagnosis._id });
    const advisory = await createOrUpdateAdvisory({
      diagnosis,
      farmerId: diagnosis.farmer,
      cropName: diagnosis.crop?.cropName || "Crop",
      condition: finalCondition,
      category: inferredCategory,
      riskLevel: diagnosis.multimodalAssessment?.riskLevel || "Moderate",
      generatedBy: "agricultural-expert",
    });

    if (treatmentGuidance) {
      advisory.ipmPlan.chemicalGuidance.unshift(`Expert Guidance: ${treatmentGuidance}`);
      advisory.followUpSchedule.nextCheckDays = review.followUpDays;
      await advisory.save();
    }

    await Crop.findByIdAndUpdate(diagnosis.crop?._id, {
      healthStatus: isHealthy ? "Healthy" : diagnosis.multimodalAssessment?.riskLevel === "Critical" ? "Critical" : "At Risk",
    });

    await Alert.create({
      user: diagnosis.farmer,
      field: diagnosis.field?._id,
      diagnosis: diagnosis._id,
      type: "expert_review",
      severity: isHealthy ? "low" : "medium",
      title: `Expert Verified Diagnosis: ${finalCondition}`,
      message: `${req.user.name} reviewed your ${diagnosis.crop?.cropName || "crop"} case (${review.action}): ${review.clinicalNotes}`,
      actionUrl: `/diagnosis/${diagnosis._id}`,
    });

    if (isApi) return res.status(201).json({ review, diagnosis });
    setFlash(res, "success", `Verified case as "${finalCondition}" and notified the farmer.`);
    return res.redirect("/expert");
  } catch (err) {
    if (isApi) return res.status(400).json({ error: err.message });
    setFlash(res, "danger", err.message);
    return res.redirect("/expert");
  }
}

module.exports = { listPendingCases, submitExpertReview };
