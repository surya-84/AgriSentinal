const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const { connectDB } = require("../config/db");
const { createApp } = require("../app");
const { ensureInitialSeed } = require("../seed/seedData");

async function waitForUrl(url, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function runTests() {
  const aiProc = spawn(
    "python",
    [path.resolve(__dirname, "../../ai-service/main.py")],
    {
      cwd: path.resolve(__dirname, "../../ai-service"),
      env: { ...process.env, AI_SERVICE_PORT: "8001" },
      stdio: "pipe",
    },
  );

  let server;
  try {
    const aiReady = await waitForUrl("http://127.0.0.1:8001/health", 30000);
    assert.equal(
      aiReady,
      true,
      "Python FastAPI AI service should respond on :8001/health",
    );
    console.log("PASS: Python FastAPI AI service online");

    await connectDB();
    await ensureInitialSeed(true);
    console.log("PASS: MongoDB connected & seeded");

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(8095, resolve);
    });
    const base = "http://127.0.0.1:8095";

    // 1. Test auth login API for Farmer, Expert, Admin
    async function loginApi(email) {
      const res = await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "password123" }),
      });
      assert.equal(res.status, 200, `Login failed for ${email}`);
      const data = await res.json();
      assert.ok(data.token, "JWT token missing");
      return data;
    }

    const farmerAuth = await loginApi("farmer@agrisentinel.ai");
    const expertAuth = await loginApi("expert@agrisentinel.ai");
    const adminAuth = await loginApi("admin@agrisentinel.ai");
    console.log("PASS: Farmer, Expert, and Admin JWT authentication");

    const farmerHeaders = {
      Authorization: `Bearer ${farmerAuth.token}`,
      "Content-Type": "application/json",
    };

    // 2. Test Field & Crop CRUD API
    const fieldRes = await fetch(`${base}/api/fields`, {
      method: "POST",
      headers: farmerHeaders,
      body: JSON.stringify({
        name: "Smoke Test Plot",
        state: "Andhra Pradesh",
        district: "Guntur",
        latitude: 16.44,
        longitude: 80.56,
        areaAcres: 2.0,
        soilType: "Red Loam",
        soilPh: 6.5,
        irrigationMethod: "Drip",
      }),
    });
    assert.equal(fieldRes.status, 201);
    const { field } = await fieldRes.json();
    assert.ok(field._id);

    const cropRes = await fetch(`${base}/api/crops`, {
      method: "POST",
      headers: farmerHeaders,
      body: JSON.stringify({
        fieldId: field._id,
        cropName: "Tomato",
        variety: "Test F1",
        growthStage: "Flowering",
      }),
    });
    assert.equal(cropRes.status, 201);
    const { crop } = await cropRes.json();
    console.log("PASS: Field & Crop API creation");

    // 3. Test Image Quality Rejection Gate using blurry_dark_sample.png
    const blurryBytes = await fs.promises.readFile(
      path.resolve(__dirname, "../../frontend/public/samples/blurry_dark_sample.png"),
    );
    const rejectForm = new FormData();
    rejectForm.append("cropId", crop._id);
    rejectForm.append("fieldId", field._id);
    rejectForm.append(
      "cropImage",
      new Blob([blurryBytes], { type: "image/png" }),
      "blurry_dark_sample.png",
    );
    const rejectRes = await fetch(`${base}/api/diagnosis/analyze`, {
      method: "POST",
      headers: { Authorization: `Bearer ${farmerAuth.token}` },
      body: rejectForm,
    });
    assert.equal(
      rejectRes.status,
      422,
      "Blurry/dark image should be rejected with HTTP 422",
    );
    const rejectPayload = await rejectRes.json();
    assert.equal(rejectPayload.rejected, true);
    assert.equal(
      rejectPayload.qualityMetrics.analyzerEngine,
      "python-fastapi-cv",
    );
    assert.ok(rejectPayload.qualityMetrics.rejectionReasons.length >= 1);
    console.log(
      "PASS: Python CV quality gate rejected blurry/dark image:",
      rejectPayload.qualityMetrics.rejectionReasons[0],
    );

    // 4. Test Crisp Diseased Leaf Screening using late_blight_leaf.png
    const blightBytes = await fs.promises.readFile(
      path.resolve(__dirname, "../../frontend/public/samples/late_blight_leaf.png"),
    );
    const acceptForm = new FormData();
    acceptForm.append("cropId", crop._id);
    acceptForm.append("fieldId", field._id);
    acceptForm.append("affectedParts", "Lower Leaves");
    acceptForm.append("visibleSymptoms", "Brown / Necrotic Spots");
    acceptForm.append("spreadPattern", "Cluster / Patch");
    acceptForm.append("severitySelfReport", "Moderate");
    acceptForm.append(
      "cropImage",
      new Blob([blightBytes], { type: "image/png" }),
      "late_blight_leaf.png",
    );

    const diagRes = await fetch(`${base}/api/diagnosis/analyze`, {
      method: "POST",
      headers: { Authorization: `Bearer ${farmerAuth.token}` },
      body: acceptForm,
    });
    assert.equal(diagRes.status, 201);
    const diagPayload = await diagRes.json();
    assert.equal(diagPayload.rejected, false);
    assert.ok(
      ["python-fastapi-cv", "python-fastapi-pytorch"].includes(
        diagPayload.diagnosis.aiScreening.engine,
      ),
      `Unexpected AI screening engine: ${diagPayload.diagnosis.aiScreening.engine}`,
    );
    assert.ok(diagPayload.advisory.ipmPlan.culturalPractices.length > 0);
    console.log(
      "PASS: Multimodal diagnosis completed ->",
      diagPayload.diagnosis.multimodalAssessment.primaryCondition,
      "| Risk:",
      diagPayload.diagnosis.multimodalAssessment.riskLevel,
    );

    // 5. Test Expert Verification API
    const pendingRes = await fetch(`${base}/api/expert/pending`, {
      headers: { Authorization: `Bearer ${expertAuth.token}` },
    });
    assert.equal(pendingRes.status, 200);
    const pendingData = await pendingRes.json();
    assert.ok(pendingData.pending.length >= 1);

    const reviewRes = await fetch(`${base}/api/expert/review`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${expertAuth.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        diagnosisId: pendingData.pending[0]._id,
        verifiedCondition: "Chilli Thrips Leaf Curl",
        action: "corrected",
        clinicalNotes: "Upward leaf curling confirms thrips feeding stress.",
        treatmentGuidance: "Install blue sticky traps & neem spray.",
        followUpDays: 4,
      }),
    });
    assert.equal(reviewRes.status, 201);
    console.log("PASS: Expert verification workflow");

    // 6. Test RBAC enforcement (Farmer must get 403 on /api/admin/overview)
    const rbacRes = await fetch(`${base}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${farmerAuth.token}` },
    });
    assert.equal(rbacRes.status, 403);
    const adminRes = await fetch(`${base}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${adminAuth.token}` },
    });
    assert.equal(adminRes.status, 200);
    console.log("PASS: Role-based access control verified");

    // 7. Test Market, Suitability, Geo, Weather APIs
    for (const ep of [
      "/api/market/prices",
      "/api/suitability",
      "/api/geo/clusters",
      `/api/weather/${field._id}`,
      "/api/plant/health",
      "/api/plant/classes",
      "/api/plant/model-info",
    ]) {
      const r = await fetch(`${base}${ep}`, {
        headers: { Authorization: `Bearer ${farmerAuth.token}` },
      });
      assert.equal(r.status, 200, `GET ${ep} failed`);
    }

    // Unsigned call to Express plant predict must fail with 401
    const unauthPlant = await fetch(`${base}/api/plant/health`);
    assert.equal(unauthPlant.status, 401);

    // Authenticated POST /api/plant/predict through Express -> FastAPI trained PyTorch model
    const plantForm = new FormData();
    plantForm.append("crop", "Tomato");
    plantForm.append(
      "file",
      new Blob([blightBytes], { type: "image/png" }),
      "late_blight_leaf.png",
    );
    const plantPredRes = await fetch(`${base}/api/plant/predict`, {
      method: "POST",
      headers: { Authorization: `Bearer ${farmerAuth.token}` },
      body: plantForm,
    });
    assert.equal(plantPredRes.status, 200);
    const plantPred = await plantPredRes.json();
    assert.ok(plantPred.predicted_class && plantPred.top_3_predictions.length === 3);
    console.log("PASS: Market, Suitability, Geo, Weather & Plant Model APIs ->", plantPred.predicted_class);

    // 8. Verify EJS pages render HTTP 200 without template errors
    const cookieRes = await fetch(`${base}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "email=admin@agrisentinel.ai&password=password123",
      redirect: "manual",
    });
    const setCookie = cookieRes.headers.get("set-cookie");
    assert.ok(setCookie, "Expected auth cookie on form login");
    const cookieHeader = setCookie.split(";")[0];

    const pages = [
      "/",
      "/dashboard",
      "/fields",
      `/fields/${field._id}`,
      "/crops",
      "/diagnosis",
      "/diagnosis/new",
      `/diagnosis/${diagPayload.diagnosis._id}`,
      "/weather",
      "/suitability",
      "/market",
      "/geo",
      "/alerts",
      "/expert",
      "/admin",
      "/styles/style.css",
    ];
    for (const p of pages) {
      const pageRes = await fetch(`${base}${p}`, {
        headers: { Cookie: cookieHeader },
      });
      assert.equal(
        pageRes.status,
        200,
        `EJS/static route ${p} returned ${pageRes.status}`,
      );
    }
    console.log(
      `PASS: All ${pages.length} EJS views and style.css rendered HTTP 200`,
    );
    console.log("\nALL AGRISENTINEL AI SMOKE TESTS PASSED!");
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    aiProc.kill();
    const mongoose = require("mongoose");
    await mongoose.connection.close();
  }
}

runTests().catch((err) => {
  console.error("SMOKE TEST FAILED:", err);
  process.exit(1);
});
