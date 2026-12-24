const Advisory = require("../../schemas/Advisory");

function buildIpmPlan({ cropName, condition, category, riskLevel }) {
  if (category === "Healthy" || /healthy/i.test(condition)) {
    return {
      immediateInspection: [
        `Inspect lower and upper canopy of ${cropName} every 4–5 days during early morning.`,
        "Check leaf undersides for early egg clusters, mites, or whitefly activity.",
      ],
      culturalPractices: [
        "Maintain balanced irrigation without prolonged leaf wetness or waterlogging.",
        "Keep field bunds weed-free to reduce alternative pest host shelters.",
      ],
      biologicalControls: [
        "Conserve natural predators (ladybird beetles, lacewings, hoverflies).",
        "Apply preventive Trichoderma viride or Neem oil (1500 ppm) foliar spray if humidity rises.",
      ],
      chemicalGuidance: [
        "No chemical pesticide or fungicide intervention needed at this healthy baseline.",
      ],
      preventiveChecklist: [
        "Monitor 7-day weather forecast for sudden humidity spikes (>78%).",
        "Record a routine follow-up photograph in 10–14 days.",
      ],
      nextCheckDays: 10,
      instructions: `Continue routine scouting and upload a follow-up photo in 10 days or immediately if new spots appear on ${cropName}.`,
    };
  }

  const isFungal = category === "Fungal";
  const isBacterial = category === "Bacterial";
  const isViralOrPest = category === "Viral" || category === "Pest";

  return {
    immediateInspection: [
      `Tag affected ${cropName} plants/clusters and inspect neighboring 10–15 plants for early lesions.`,
      "Check stem collar, leaf undersides, and drainage channels for spreading moisture.",
    ],
    culturalPractices: [
      "Prune and safely destroy heavily infected lower leaves outside the field boundary.",
      "Switch from overhead sprinkler to root-zone/drip irrigation in morning hours to keep foliage dry.",
      "Avoid excess nitrogen top-dressing until active infection stabilizes.",
    ],
    biologicalControls: [
      isFungal
        ? "Apply Pseudomonas fluorescens or Trichoderma harzianum bio-formulation as preventive edge barrier."
        : isViralOrPest
          ? "Install yellow/blue sticky traps (10–12/acre) and spray Azadirachtin (Neem oil 3 ml/L) to suppress vectors."
          : "Use Bacillus subtilis / botanical copper-soap preventive foliar barrier.",
    ],
    chemicalGuidance: [
      isFungal
        ? "If risk remains High/Critical, consult an agricultural expert before targeted protectant/systemic fungicide rotation."
        : isBacterial
          ? "Consult agricultural officer regarding approved copper-based bactericide schedule; avoid spraying during rain."
          : "Avoid non-selective broad-spectrum sprays; target confirmed vectors only upon agronomist confirmation.",
      isViralOrPest
        ? "Remove severely virus-stunted plants early to limit whitefly/thrips secondary transmission."
        : "Follow recommended pre-harvest interval (PHI) and wear protective gear during application.",
    ],
    preventiveChecklist: [
      "Sanitize pruning shears and footwear between healthy and affected plots.",
      "Avoid field entry while canopy is wet with morning dew or rain.",
    ],
    nextCheckDays: riskLevel === "Critical" || riskLevel === "High" ? 3 : 5,
    instructions: `Upload a follow-up photograph of the same ${cropName} plot in ${
      riskLevel === "Critical" || riskLevel === "High" ? 3 : 5
    } days to verify stabilization or recovery.`,
  };
}

async function createOrUpdateAdvisory({ diagnosis, farmerId, cropName, condition, category, riskLevel, generatedBy = "ai-ipm-engine" }) {
  const plan = buildIpmPlan({ cropName, condition, category, riskLevel });
  return Advisory.create({
    diagnosis: diagnosis._id,
    farmer: farmerId,
    cropName,
    condition,
    riskLevel,
    ipmPlan: {
      immediateInspection: plan.immediateInspection,
      culturalPractices: plan.culturalPractices,
      biologicalControls: plan.biologicalControls,
      chemicalGuidance: plan.chemicalGuidance,
      preventiveChecklist: plan.preventiveChecklist,
    },
    followUpSchedule: {
      nextCheckDays: plan.nextCheckDays,
      instructions: plan.instructions,
    },
    generatedBy,
  });
}

module.exports = { buildIpmPlan, createOrUpdateAdvisory };
