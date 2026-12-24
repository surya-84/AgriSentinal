const Alert = require("../../schemas/Alert");

async function listAlerts(req, res, isApi = false) {
  const alerts = await Alert.find({ user: req.user._id })
    .populate("field", "name district state")
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();

  if (isApi) return res.json({ alerts });

  return res.render("alerts/index", {
    title: "Notifications & Crop Alerts — AgriSentinel AI",
    alerts,
  });
}

async function markAlertRead(req, res, isApi = false) {
  await Alert.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { isRead: true }
  );
  if (isApi) return res.json({ updated: true });
  return res.redirect("/alerts");
}

async function markAllAlertsRead(req, res, isApi = false) {
  await Alert.updateMany({ user: req.user._id, isRead: false }, { isRead: true });
  if (isApi) return res.json({ updatedAll: true });
  return res.redirect("/alerts");
}

module.exports = { listAlerts, markAlertRead, markAllAlertsRead };
