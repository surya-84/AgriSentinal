const express = require("express");
const { requireAuth, requireRole } = require("../middleware/auth");
const { uploadCropPhoto } = require("../middleware/upload");

const auth = require("../controllers/authController");
const dashboard = require("../controllers/dashboardController");
const fields = require("../controllers/fieldController");
const crops = require("../controllers/cropController");
const diagnosis = require("../controllers/diagnosisController");
const weather = require("../controllers/weatherController");
const expert = require("../controllers/expertController");
const market = require("../controllers/marketController");
const geo = require("../controllers/geoController");
const alerts = require("../controllers/alertController");
const admin = require("../controllers/adminController");

const router = express.Router();

// Public routes
router.get("/", dashboard.renderHome);
router.get("/login", auth.showLogin);
router.post("/login", (req, res) => auth.login(req, res, false));
router.get("/register", auth.showRegister);
router.post("/register", (req, res) => auth.register(req, res, false));
router.post("/logout", (req, res) => auth.logout(req, res, false));

// Authenticated dashboard
router.get("/dashboard", requireAuth, dashboard.renderDashboard);

// Field Management
router.get("/fields", requireAuth, (req, res) =>
  fields.listFields(req, res, false),
);
router.post("/fields", requireAuth, (req, res) =>
  fields.createField(req, res, false),
);
router.get("/fields/:id", requireAuth, (req, res) =>
  fields.getFieldDetail(req, res, false),
);
router.put("/fields/:id", requireAuth, (req, res) =>
  fields.updateField(req, res, false),
);
router.delete("/fields/:id", requireAuth, (req, res) =>
  fields.deleteField(req, res, false),
);

// Crop Management
router.get("/crops", requireAuth, (req, res) =>
  crops.listCrops(req, res, false),
);
router.post("/crops", requireAuth, (req, res) =>
  crops.createCrop(req, res, false),
);
router.put("/crops/:id", requireAuth, (req, res) =>
  crops.updateCrop(req, res, false),
);
router.delete("/crops/:id", requireAuth, (req, res) =>
  crops.deleteCrop(req, res, false),
);

// Crop Diagnosis & Follow-Up Monitoring
router.get("/diagnosis", requireAuth, (req, res) =>
  diagnosis.listDiagnoses(req, res, false),
);
router.get("/diagnosis/new", requireAuth, diagnosis.showNewDiagnosisForm);
router.post(
  "/diagnosis/analyze",
  requireAuth,
  uploadCropPhoto.single("cropImage"),
  (req, res) => diagnosis.analyzeDiagnosis(req, res, false),
);
router.get("/diagnosis/:id", requireAuth, (req, res) =>
  diagnosis.getDiagnosisDetail(req, res, false),
);

// Weather Intelligence
router.get("/weather", requireAuth, weather.renderWeatherDashboard);
router.post(
  "/weather/:fieldId/refresh",
  requireAuth,
  weather.refreshFieldWeather,
);

// Agricultural Expert Verification
router.get("/expert", requireAuth, requireRole("expert", "admin"), (req, res) =>
  expert.listPendingCases(req, res, false),
);
router.post(
  "/expert/review",
  requireAuth,
  requireRole("expert", "admin"),
  (req, res) => expert.submitExpertReview(req, res, false),
);

// Market Intelligence & Crop Suitability
router.get("/market", requireAuth, (req, res) =>
  market.listMarketPrices(req, res, false),
);
router.get("/suitability", requireAuth, (req, res) =>
  market.renderSuitability(req, res, false),
);

// Geospatial Monitoring & Alerts
router.get("/geo", requireAuth, (req, res) =>
  geo.getGeoMonitoringData(req, res, false),
);
router.get("/alerts", requireAuth, (req, res) =>
  alerts.listAlerts(req, res, false),
);
router.post("/alerts/read-all", requireAuth, (req, res) =>
  alerts.markAllAlertsRead(req, res, false),
);
router.post("/alerts/:id/read", requireAuth, (req, res) =>
  alerts.markAlertRead(req, res, false),
);

// Administrator Console
router.get("/admin", requireAuth, requireRole("admin"), (req, res) =>
  admin.renderAdminDashboard(req, res, false),
);
router.post(
  "/admin/users/:id/toggle",
  requireAuth,
  requireRole("admin"),
  (req, res) => admin.toggleUserStatus(req, res, false),
);
router.post("/admin/alerts", requireAuth, requireRole("admin"), (req, res) =>
  admin.broadcastRegionalAlert(req, res, false),
);

module.exports = router;
