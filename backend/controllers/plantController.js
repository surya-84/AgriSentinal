const fs = require("fs");
const {
  getPlantModelHealth,
  getPlantClasses,
  getPlantModelInfo,
  predictPlantDisease,
} = require("../services/aiClient");

async function plantHealth(_req, res) {
  const result = await getPlantModelHealth();
  const status = result.online === false ? 503 : 200;
  return res.status(status).json(result);
}

async function plantClasses(_req, res) {
  try {
    const data = await getPlantClasses();
    return res.json(data);
  } catch (err) {
    return res.status(err.status || 503).json({ error: err.message });
  }
}

async function plantModelInfo(_req, res) {
  try {
    const data = await getPlantModelInfo();
    return res.json(data);
  } catch (err) {
    return res.status(err.status || 503).json({ error: err.message });
  }
}

async function plantPredict(req, res) {
  if (!req.file) {
    return res.status(400).json({ error: "Plant image file ('file' or 'cropImage') is required." });
  }

  try {
    const data = await predictPlantDisease(
      req.file.path,
      req.file.mimetype,
      req.body?.crop || null
    );
    return res.json(data);
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  } finally {
    // Clean up temporary file uploaded solely for direct stateless /api/plant/predict calls
    if (req.file?.path) {
      fs.promises.unlink(req.file.path).catch(() => {});
    }
  }
}

module.exports = {
  plantHealth,
  plantClasses,
  plantModelInfo,
  plantPredict,
};
