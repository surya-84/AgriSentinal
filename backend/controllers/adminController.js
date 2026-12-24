const mongoose = require("mongoose");
const User = require("../../schemas/User");
const Field = require("../../schemas/Field");
const Crop = require("../../schemas/Crop");
const Diagnosis = require("../../schemas/Diagnosis");
const Alert = require("../../schemas/Alert");
const { CROP_CATALOG } = require("../config/catalog");
const { checkAiServiceHealth } = require("../services/aiClient");
const { isCloudinaryConfigured } = require("../config/cloudinary");
const { setFlash } = require("../utils/flash");

async function renderAdminDashboard(req, res, isApi = false) {
  const [users, fieldCount, cropCount, diagnosisCount, pendingExpert, aiHealth] = await Promise.all([
    User.find({}).select("-password").sort({ createdAt: -1 }).lean(),
    Field.countDocuments(),
    Crop.countDocuments(),
    Diagnosis.countDocuments(),
    Diagnosis.countDocuments({ status: "pending_expert" }),
    checkAiServiceHealth(),
  ]);

  const systemHealth = {
    mongoConnected: mongoose.connection.readyState === 1,
    aiServiceOnline: aiHealth.online,
    aiServiceUrl: aiHealth.url,
    cloudinaryActive: isCloudinaryConfigured(),
  };

  if (isApi) {
    return res.json({
      users,
      metrics: { fieldCount, cropCount, diagnosisCount, pendingExpert },
      systemHealth,
      catalogCount: CROP_CATALOG.length,
    });
  }

  return res.render("admin/dashboard", {
    title: "Administrator Console — AgriSentinel AI",
    users,
    metrics: { fieldCount, cropCount, diagnosisCount, pendingExpert },
    systemHealth,
    catalog: CROP_CATALOG,
  });
}

async function toggleUserStatus(req, res, isApi = false) {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      if (isApi) return res.status(404).json({ error: "User not found." });
      setFlash(res, "danger", "User not found.");
      return res.redirect("/admin");
    }

    if (String(user._id) === String(req.user._id)) {
      const msg = "You cannot deactivate your own active administrator account.";
      if (isApi) return res.status(400).json({ error: msg });
      setFlash(res, "warning", msg);
      return res.redirect("/admin");
    }

    user.isActive = !user.isActive;
    await user.save();

    if (isApi) return res.json({ user: user.toJSON() });
    setFlash(res, "success", `${user.name} is now ${user.isActive ? "Active" : "Suspended"}.`);
    return res.redirect("/admin");
  } catch (err) {
    if (isApi) return res.status(500).json({ error: err.message });
    setFlash(res, "danger", err.message);
    return res.redirect("/admin");
  }
}

async function broadcastRegionalAlert(req, res, isApi = false) {
  try {
    const { title, message, severity, targetRole } = req.body;
    const filter = targetRole && targetRole !== "all" ? { role: targetRole, isActive: true } : { isActive: true };
    const recipients = await User.find(filter).select("_id").lean();

    if (recipients.length > 0) {
      await Alert.insertMany(
        recipients.map((u) => ({
          user: u._id,
          type: "geospatial_cluster",
          severity: ["low", "medium", "high", "critical"].includes(severity) ? severity : "medium",
          title: String(title).trim(),
          message: String(message).trim(),
          actionUrl: "/geo",
        }))
      );
    }

    if (isApi) return res.status(201).json({ sentCount: recipients.length });
    setFlash(res, "success", `Broadcast alert delivered to ${recipients.length} account(s).`);
    return res.redirect("/admin");
  } catch (err) {
    if (isApi) return res.status(400).json({ error: err.message });
    setFlash(res, "danger", err.message);
    return res.redirect("/admin");
  }
}

module.exports = { renderAdminDashboard, toggleUserStatus, broadcastRegionalAlert };
