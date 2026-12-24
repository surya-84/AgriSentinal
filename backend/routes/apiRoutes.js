const express = require("express");
const { requireAuth, requireRole } = require("../middleware/auth");
const { uploadCropPhoto } = require("../middleware/upload");

const auth = require("../controllers/authController");
const fields = require("../controllers/fieldController");
const crops = require("../controllers/cropController");
const diagnosis = require("../controllers/diagnosisController");
const weather = require("../controllers/weatherController");
const expert = require("../controllers/expertController");
const market = require("../controllers/marketController");
const geo = require("../controllers/geoController");
const alerts = require("../controllers/alertController");
const admin = require("../controllers/adminController");
const plant = require("../controllers/plantController");

const router = express.Router();

// Health check
router.get("/health", (_req, res) =>
  res.json({ status: "ok", platform: "AgriSentinel AI" }),
);

// Authentication APIs
router.post("/auth/register", (req, res) => auth.register(req, res, true));
router.post("/auth/login", (req, res) => auth.login(req, res, true));
router.post("/auth/logout", (req, res) => auth.logout(req, res, true));
router.get("/auth/me", requireAuth, auth.getMe);

// Field APIs
router.post("/fields", requireAuth, (req, res) =>
  fields.createField(req, res, true),
);
router.get("/fields", requireAuth, (req, res) =>
  fields.listFields(req, res, true),
);
router.get("/fields/:id", requireAuth, (req, res) =>
  fields.getFieldDetail(req, res, true),
);
router.put("/fields/:id", requireAuth, (req, res) =>
  fields.updateField(req, res, true),
);
router.delete("/fields/:id", requireAuth, (req, res) =>
  fields.deleteField(req, res, true),
);

// Crop APIs
router.post("/crops", requireAuth, (req, res) =>
  crops.createCrop(req, res, true),
);
router.get("/crops", requireAuth, (req, res) =>
  crops.listCrops(req, res, true),
);
router.put("/crops/:id", requireAuth, (req, res) =>
  crops.updateCrop(req, res, true),
);
router.delete("/crops/:id", requireAuth, (req, res) =>
  crops.deleteCrop(req, res, true),
);

// Crop Analysis APIs
router.get("/diagnosis", requireAuth, (req, res) =>
  diagnosis.listDiagnoses(req, res, true),
);
router.post(
  "/diagnosis/analyze",
  requireAuth,
  uploadCropPhoto.single("cropImage"),
  (req, res) => diagnosis.analyzeDiagnosis(req, res, true),
);
router.get("/diagnosis/:id", requireAuth, (req, res) =>
  diagnosis.getDiagnosisDetail(req, res, true),
);

// Weather APIs
router.get("/weather/:fieldId", requireAuth, weather.getFieldWeatherApi);

// Expert APIs
router.get(
  "/expert/pending",
  requireAuth,
  requireRole("expert", "admin"),
  (req, res) => expert.listPendingCases(req, res, true),
);
router.post(
  "/expert/review",
  requireAuth,
  requireRole("expert", "admin"),
  (req, res) => expert.submitExpertReview(req, res, true),
);

// Market & Suitability APIs
router.get("/market/prices", requireAuth, (req, res) =>
  market.listMarketPrices(req, res, true),
);
router.get("/suitability", requireAuth, (req, res) =>
  market.renderSuitability(req, res, true),
);

// Geospatial & Alerts APIs
router.get("/geo/clusters", requireAuth, (req, res) =>
  geo.getGeoMonitoringData(req, res, true),
);
router.get("/alerts", requireAuth, (req, res) =>
  alerts.listAlerts(req, res, true),
);
router.patch("/alerts/:id/read", requireAuth, (req, res) =>
  alerts.markAlertRead(req, res, true),
);

// Trained Plant Disease Classifier APIs (Express -> FastAPI bridge)
router.get("/plant/health", requireAuth, plant.plantHealth);
router.get("/plant/classes", requireAuth, plant.plantClasses);
router.get("/plant/model-info", requireAuth, plant.plantModelInfo);
router.post(
  "/plant/predict",
  requireAuth,
  uploadCropPhoto.single("file"),
  plant.plantPredict,
);

// Admin APIs
router.get("/admin/overview", requireAuth, requireRole("admin"), (req, res) =>
  admin.renderAdminDashboard(req, res, true),
);
router.patch(
  "/admin/users/:id/status",
  requireAuth,
  requireRole("admin"),
  (req, res) => admin.toggleUserStatus(req, res, true),
);
router.post("/admin/alerts", requireAuth, requireRole("admin"), (req, res) =>
  admin.broadcastRegionalAlert(req, res, true),
);

module.exports = router;
