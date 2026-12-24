const User = require("../../schemas/User");
const Field = require("../../schemas/Field");
const Crop = require("../../schemas/Crop");
const CropImage = require("../../schemas/CropImage");
const Diagnosis = require("../../schemas/Diagnosis");
const WeatherRecord = require("../../schemas/WeatherRecord");
const ExpertReview = require("../../schemas/ExpertReview");
const Advisory = require("../../schemas/Advisory");
const MarketPrice = require("../../schemas/MarketPrice");
const Alert = require("../../schemas/Alert");
const { connectDB } = require("../config/db");

async function seedMarketPrices() {
  const count = await MarketPrice.countDocuments();
  if (count > 0) return;

  const baseDate = new Date();
  const daysBack = (n) => {
    const d = new Date(baseDate);
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  };

  const marketRows = [
    {
      commodity: "Tomato",
      variety: "Hybrid / Deshi",
      state: "Andhra Pradesh",
      district: "Chittoor",
      mandiName: "Madanapalle APMC",
      minPrice: 1600,
      maxPrice: 2300,
      modalPrice: 1950,
      trend: "up",
      changePct: 8.3,
      priceHistory: [
        { date: daysBack(21), modalPrice: 1720 },
        { date: daysBack(14), modalPrice: 1790 },
        { date: daysBack(7), modalPrice: 1860 },
        { date: daysBack(0), modalPrice: 1950 },
      ],
    },
    {
      commodity: "Potato",
      variety: "Jyoti / Kufri",
      state: "Uttar Pradesh",
      district: "Agra",
      mandiName: "Agra Mandi",
      minPrice: 1350,
      maxPrice: 1800,
      modalPrice: 1580,
      trend: "stable",
      changePct: 1.2,
      priceHistory: [
        { date: daysBack(21), modalPrice: 1540 },
        { date: daysBack(14), modalPrice: 1560 },
        { date: daysBack(7), modalPrice: 1570 },
        { date: daysBack(0), modalPrice: 1580 },
      ],
    },
    {
      commodity: "Rice",
      variety: "Sona Masoori / Paddy",
      state: "Telangana",
      district: "Nalgonda",
      mandiName: "Miryalaguda Market",
      minPrice: 2240,
      maxPrice: 2580,
      modalPrice: 2410,
      trend: "up",
      changePct: 4.1,
      priceHistory: [
        { date: daysBack(21), modalPrice: 2280 },
        { date: daysBack(14), modalPrice: 2310 },
        { date: daysBack(7), modalPrice: 2360 },
        { date: daysBack(0), modalPrice: 2410 },
      ],
    },
    {
      commodity: "Wheat",
      variety: "Sharbati / HD-2967",
      state: "Punjab",
      district: "Ludhiana",
      mandiName: "Khanna Grain Mandi",
      minPrice: 2350,
      maxPrice: 2620,
      modalPrice: 2485,
      trend: "stable",
      changePct: 0.8,
      priceHistory: [
        { date: daysBack(21), modalPrice: 2440 },
        { date: daysBack(14), modalPrice: 2455 },
        { date: daysBack(7), modalPrice: 2470 },
        { date: daysBack(0), modalPrice: 2485 },
      ],
    },
    {
      commodity: "Cotton",
      variety: "Long Staple Bt",
      state: "Maharashtra",
      district: "Yavatmal",
      mandiName: "Yavatmal Cotton Market",
      minPrice: 6750,
      maxPrice: 7450,
      modalPrice: 7180,
      trend: "up",
      changePct: 3.4,
      priceHistory: [
        { date: daysBack(21), modalPrice: 6890 },
        { date: daysBack(14), modalPrice: 6960 },
        { date: daysBack(7), modalPrice: 7090 },
        { date: daysBack(0), modalPrice: 7180 },
      ],
    },
    {
      commodity: "Maize",
      variety: "Yellow Dent",
      state: "Karnataka",
      district: "Davangere",
      mandiName: "Davangere APMC",
      minPrice: 2050,
      maxPrice: 2380,
      modalPrice: 2225,
      trend: "down",
      changePct: -2.1,
      priceHistory: [
        { date: daysBack(21), modalPrice: 2290 },
        { date: daysBack(14), modalPrice: 2275 },
        { date: daysBack(7), modalPrice: 2250 },
        { date: daysBack(0), modalPrice: 2225 },
      ],
    },
    {
      commodity: "Chilli",
      variety: "Teja / Guntur Sannam",
      state: "Andhra Pradesh",
      district: "Guntur",
      mandiName: "Guntur Mirchi Yard",
      minPrice: 13200,
      maxPrice: 16400,
      modalPrice: 14900,
      trend: "up",
      changePct: 6.8,
      priceHistory: [
        { date: daysBack(21), modalPrice: 13700 },
        { date: daysBack(14), modalPrice: 14100 },
        { date: daysBack(7), modalPrice: 14450 },
        { date: daysBack(0), modalPrice: 14900 },
      ],
    },
    {
      commodity: "Groundnut",
      variety: "Bold / Pod",
      state: "Gujarat",
      district: "Rajkot",
      mandiName: "Gondal APMC",
      minPrice: 5900,
      maxPrice: 6800,
      modalPrice: 6420,
      trend: "stable",
      changePct: 0.5,
      priceHistory: [
        { date: daysBack(21), modalPrice: 6380 },
        { date: daysBack(14), modalPrice: 6390 },
        { date: daysBack(7), modalPrice: 6410 },
        { date: daysBack(0), modalPrice: 6420 },
      ],
    },
  ];

  await MarketPrice.insertMany(marketRows);
}

async function ensureInitialSeed(force = false) {
  await seedMarketPrices();

  const existingUsers = await User.countDocuments();
  if (existingUsers > 0 && !force) return;

  if (force) {
    await Promise.all([
      User.deleteMany({}),
      Field.deleteMany({}),
      Crop.deleteMany({}),
      CropImage.deleteMany({}),
      Diagnosis.deleteMany({}),
      WeatherRecord.deleteMany({}),
      ExpertReview.deleteMany({}),
      Advisory.deleteMany({}),
      Alert.deleteMany({}),
    ]);
  }

  const farmer = await User.create({
    name: "Ravi Kumar Reddy",
    email: "farmer@agrisentinel.ai",
    password: "password123",
    phone: "9876543210",
    role: "farmer",
    language: "en",
    state: "Andhra Pradesh",
    district: "Guntur",
  });

  const expert = await User.create({
    name: "Dr. Ananya Sharma",
    email: "expert@agrisentinel.ai",
    password: "password123",
    phone: "9811223344",
    role: "expert",
    language: "en",
    state: "Telangana",
    district: "Hyderabad",
    expertise: "Plant Pathology & Integrated Pest Management",
  });

  const admin = await User.create({
    name: "Platform Admin",
    email: "admin@agrisentinel.ai",
    password: "password123",
    phone: "9800001111",
    role: "admin",
    language: "en",
    state: "India",
    district: "National Ops",
  });

  const field1 = await Field.create({
    farmer: farmer._id,
    name: "Green Valley Plot A",
    state: "Andhra Pradesh",
    district: "Guntur",
    village: "Mangalagiri",
    latitude: 16.4307,
    longitude: 80.5521,
    areaAcres: 3.5,
    soilType: "Black Cotton",
    soilPh: 6.7,
    irrigationMethod: "Drip",
    waterAvailability: "Moderate",
    notes: "Irrigated vegetable & chilli block near canal distributary.",
  });

  const field2 = await Field.create({
    farmer: farmer._id,
    name: "Krishna Delta Paddy Block",
    state: "Andhra Pradesh",
    district: "Krishna",
    village: "Vuyyuru",
    latitude: 16.3652,
    longitude: 80.8453,
    areaAcres: 5.0,
    soilType: "Alluvial",
    soilPh: 6.4,
    irrigationMethod: "Canal",
    waterAvailability: "High",
    notes: "Lowland paddy block sensitive to humid dew nights.",
  });

  const cropTomato = await Crop.create({
    farmer: farmer._id,
    field: field1._id,
    cropName: "Tomato",
    variety: "Arka Rakshak F1",
    season: "Kharif",
    plantingDate: new Date(Date.now() - 42 * 86400000),
    growthStage: "Flowering",
    healthStatus: "At Risk",
    lastAssessedAt: new Date(),
  });

  const cropChilli = await Crop.create({
    farmer: farmer._id,
    field: field1._id,
    cropName: "Chilli",
    variety: "Guntur Teja",
    season: "Kharif",
    plantingDate: new Date(Date.now() - 35 * 86400000),
    growthStage: "Vegetative",
    healthStatus: "Watch",
    lastAssessedAt: new Date(),
  });

  const cropRice = await Crop.create({
    farmer: farmer._id,
    field: field2._id,
    cropName: "Rice",
    variety: "BPT-5204 Sona",
    season: "Kharif",
    plantingDate: new Date(Date.now() - 50 * 86400000),
    growthStage: "Fruiting / Grain Fill",
    healthStatus: "Healthy",
    lastAssessedAt: new Date(),
  });

  // Sample Weather records
  const today = new Date();
  const makeDays = (offsetStart, count) =>
    Array.from({ length: count }, (_, idx) => {
      const d = new Date(today);
      d.setDate(today.getDate() + offsetStart + idx);
      return {
        date: d.toISOString().slice(0, 10),
        tempMax: 30 + (idx % 3),
        tempMin: 22 + (idx % 2),
        humidityMean: 79 + (idx % 8),
        precipitationMm: idx === 1 ? 14.5 : 2.5,
        windMaxKmh: 15,
        weatherCode: idx === 1 ? 61 : 2,
      };
    });

  await WeatherRecord.create([
    {
      field: field1._id,
      latitude: field1.latitude,
      longitude: field1.longitude,
      current: {
        temperatureC: 24.8,
        humidityPct: 83,
        precipitationMm: 6.4,
        windSpeedKmh: 12,
        weatherCode: 61,
        conditionLabel: "Light Rain",
      },
      historical7d: makeDays(-7, 7),
      forecast7d: makeDays(0, 7),
      diseaseRiskIndex: 74,
      riskLevel: "High",
      riskDrivers: [
        "High canopy humidity (83%) and 24.8°C favor Tomato Late Blight spore spread.",
        "Light rainfall increases splash transmission across lower leaves.",
      ],
      source: "open-meteo",
    },
    {
      field: field2._id,
      latitude: field2.latitude,
      longitude: field2.longitude,
      current: {
        temperatureC: 28.5,
        humidityPct: 71,
        precipitationMm: 0.5,
        windSpeedKmh: 10,
        weatherCode: 2,
        conditionLabel: "Partly Cloudy",
      },
      historical7d: makeDays(-7, 7),
      forecast7d: makeDays(0, 7),
      diseaseRiskIndex: 38,
      riskLevel: "Moderate",
      riskDrivers: ["Moderate evening dew; monitor Rice Leaf Blast in dense tillers."],
      source: "open-meteo",
    },
  ]);

  // Seed 1 High-risk Tomato Late Blight diagnosis
  const img1 = await CropImage.create({
    farmer: farmer._id,
    field: field1._id,
    crop: cropTomato._id,
    originalFilename: "late_blight_leaf.png",
    imageUrl: "/samples/late_blight_leaf.png",
    storageProvider: "sample",
    qualityMetrics: {
      width: 640,
      height: 480,
      blurScore: 142.5,
      brightnessScore: 112.4,
      contrastScore: 48.2,
      leafVisibilityScore: 88.0,
      overallQualityScore: 91.5,
      isAcceptable: true,
      rejectionReasons: [],
      analyzerEngine: "python-fastapi-cv",
    },
  });

  const diag1 = await Diagnosis.create({
    farmer: farmer._id,
    field: field1._id,
    crop: cropTomato._id,
    image: img1._id,
    symptomQuestionnaire: {
      affectedParts: ["Lower Leaves", "Stem / Petiole"],
      visibleSymptoms: ["Brown / Necrotic Spots", "Water-soaked Lesions"],
      durationDays: 4,
      spreadPattern: "Cluster / Patch",
      severitySelfReport: "Moderate",
      farmerNotes: "Noticed dark margins after two days of evening drizzle.",
    },
    aiScreening: {
      predictedCondition: "Tomato Late Blight",
      diseaseCategory: "Fungal",
      confidence: 0.84,
      isHealthy: false,
      topPredictions: [
        { condition: "Tomato Late Blight", category: "Fungal", probability: 0.84 },
        { condition: "Tomato Early Blight", category: "Fungal", probability: 0.11 },
        { condition: "Tomato Healthy", category: "Healthy", probability: 0.05 },
      ],
      visualFeatures: { greenRatio: 0.42, yellowRatio: 0.19, necroticRatio: 0.28, whiteSpotRatio: 0.01 },
      engine: "python-fastapi-cv",
    },
    weatherRisk: {
      riskScore: 74,
      riskLevel: "High",
      temperatureC: 24.8,
      humidityPct: 83,
      rainfallMm: 6.4,
      favorableDiseases: ["Late Blight", "Fungal Blights & Rust"],
      summary: "High canopy humidity (83%) and mild temperature strongly favor Phytophthora infestans.",
    },
    multimodalAssessment: {
      overallRiskScore: 78.5,
      riskLevel: "Critical",
      primaryCondition: "Tomato Late Blight",
      confidenceScore: 0.86,
      uncertaintyScore: 0.14,
      requiresExpertReview: false,
      uncertaintyReasons: [],
      evidenceBreakdown: [
        { modality: "Computer Vision Screening", signal: "Tomato Late Blight (84%)", weight: 0.46, impact: "Primary Disease Signal" },
        { modality: "Weather Intelligence", signal: "High Risk (74/100) — 83% humidity", weight: 0.28, impact: "Amplifying Factor" },
        { modality: "Farmer Field Observations", signal: "Moderate severity, Cluster / Patch", weight: 0.26, impact: "Corroborates Stress" },
      ],
      explanation: "Visual lesions, humid rainy weather, and lower-leaf cluster observations strongly align with Tomato Late Blight.",
    },
    status: "completed",
  });
  img1.diagnosis = diag1._id;
  await img1.save();

  await Advisory.create({
    diagnosis: diag1._id,
    farmer: farmer._id,
    cropName: "Tomato",
    condition: "Tomato Late Blight",
    riskLevel: "Critical",
    ipmPlan: {
      immediateInspection: ["Inspect lower Tomato canopy and neighboring 15 plants for water-soaked spots."],
      culturalPractices: [
        "Prune and destroy infected lower foliage outside the plot.",
        "Run drip irrigation in morning hours only to avoid overnight leaf wetness.",
      ],
      biologicalControls: ["Apply Trichoderma viride or Pseudomonas fluorescens preventive canopy spray."],
      chemicalGuidance: ["Consult agricultural officer for targeted protectant/systemic blight fungicide rotation."],
      preventiveChecklist: ["Sanitize pruning tools between plots.", "Schedule 3-day follow-up photo."],
    },
    followUpSchedule: {
      nextCheckDays: 3,
      instructions: "Upload a follow-up photo in 3 days to track lesion arrest.",
    },
  });

  // Seed 2 Uncertain Chilli case pending Expert Verification
  const img2 = await CropImage.create({
    farmer: farmer._id,
    field: field1._id,
    crop: cropChilli._id,
    originalFilename: "yellow_curl_leaf.png",
    imageUrl: "/samples/yellow_curl_leaf.png",
    storageProvider: "sample",
    qualityMetrics: {
      width: 640,
      height: 480,
      blurScore: 118.0,
      brightnessScore: 138.0,
      contrastScore: 41.0,
      leafVisibilityScore: 84.0,
      overallQualityScore: 88.0,
      isAcceptable: true,
      rejectionReasons: [],
      analyzerEngine: "python-fastapi-cv",
    },
  });

  const diag2 = await Diagnosis.create({
    farmer: farmer._id,
    field: field1._id,
    crop: cropChilli._id,
    image: img2._id,
    symptomQuestionnaire: {
      affectedParts: ["Upper / New Leaves"],
      visibleSymptoms: ["Yellowing / Chlorosis", "Leaf Curling / Distortion"],
      durationDays: 5,
      spreadPattern: "Field Edge",
      severitySelfReport: "Moderate",
      farmerNotes: "Upper shoots curling upward near south bund.",
    },
    aiScreening: {
      predictedCondition: "Chilli Leaf Curl & Thrips Stress",
      diseaseCategory: "Pest",
      confidence: 0.56,
      isHealthy: false,
      topPredictions: [
        { condition: "Chilli Leaf Curl & Thrips Stress", category: "Pest", probability: 0.56 },
        { condition: "Chilli Powdery Mildew", category: "Fungal", probability: 0.25 },
        { condition: "Chilli Healthy", category: "Healthy", probability: 0.19 },
      ],
      visualFeatures: { greenRatio: 0.31, yellowRatio: 0.48, necroticRatio: 0.05, whiteSpotRatio: 0.02 },
      engine: "python-fastapi-cv",
    },
    weatherRisk: {
      riskScore: 52,
      riskLevel: "Moderate",
      temperatureC: 24.8,
      humidityPct: 83,
      rainfallMm: 6.4,
      favorableDiseases: ["Early Blight / Leaf Spot"],
      summary: "Mixed humidity and leaf yellowing overlap between thrips/mite curl and viral mosaic.",
    },
    multimodalAssessment: {
      overallRiskScore: 61.0,
      riskLevel: "High",
      primaryCondition: "Chilli Leaf Curl & Thrips Stress",
      confidenceScore: 0.54,
      uncertaintyScore: 0.46,
      requiresExpertReview: true,
      uncertaintyReasons: [
        "Visual model confidence (56%) shows competing pest vs nutrient/viral chlorosis signatures.",
        "Thrips feeding vs viral leaf curl requires expert inspection before treatment.",
      ],
      evidenceBreakdown: [
        { modality: "Computer Vision Screening", signal: "Chilli Leaf Curl & Thrips Stress (56%)", weight: 0.46, impact: "Borderline Signal" },
        { modality: "Weather Intelligence", signal: "Moderate Risk (52/100)", weight: 0.28, impact: "Mixed Context" },
        { modality: "Farmer Field Observations", signal: "Upper leaf curling along field edge", weight: 0.26, impact: "Needs Verification" },
      ],
      explanation: "Borderline visual confidence (54% fused certainty) triggered automatic escalation to Agricultural Experts.",
    },
    status: "pending_expert",
  });
  img2.diagnosis = diag2._id;
  await img2.save();

  await Advisory.create({
    diagnosis: diag2._id,
    farmer: farmer._id,
    cropName: "Chilli",
    condition: "Chilli Leaf Curl & Thrips Stress",
    riskLevel: "High",
    ipmPlan: {
      immediateInspection: ["Check curled upper buds with hand lens for tiny thrips or mites."],
      culturalPractices: ["Remove weed hosts along south bund."],
      biologicalControls: ["Install blue/yellow sticky traps (10/acre) and apply Neem oil (1500 ppm) pending expert review."],
      chemicalGuidance: ["Await Agricultural Expert confirmation before targeted vector spray."],
      preventiveChecklist: ["Avoid broad-spectrum pyrethroids that flare mite populations."],
    },
    followUpSchedule: {
      nextCheckDays: 4,
      instructions: "Await expert verification and upload follow-up shoot image in 4 days.",
    },
  });

  // Seed 3 Healthy Rice assessment
  const img3 = await CropImage.create({
    farmer: farmer._id,
    field: field2._id,
    crop: cropRice._id,
    originalFilename: "healthy_tomato.png",
    imageUrl: "/samples/healthy_tomato.png",
    storageProvider: "sample",
    qualityMetrics: {
      width: 640,
      height: 480,
      blurScore: 155.2,
      brightnessScore: 124.0,
      contrastScore: 44.5,
      leafVisibilityScore: 92.0,
      overallQualityScore: 94.0,
      isAcceptable: true,
      rejectionReasons: [],
      analyzerEngine: "python-fastapi-cv",
    },
  });

  const diag3 = await Diagnosis.create({
    farmer: farmer._id,
    field: field2._id,
    crop: cropRice._id,
    image: img3._id,
    symptomQuestionnaire: {
      affectedParts: ["Whole Plant"],
      visibleSymptoms: ["No visible symptoms"],
      durationDays: 0,
      spreadPattern: "None Observed",
      severitySelfReport: "None",
      farmerNotes: "Routine grain-fill check.",
    },
    aiScreening: {
      predictedCondition: "Rice Healthy",
      diseaseCategory: "Healthy",
      confidence: 0.91,
      isHealthy: true,
      topPredictions: [
        { condition: "Rice Healthy", category: "Healthy", probability: 0.91 },
        { condition: "Rice Brown Spot", category: "Fungal", probability: 0.06 },
        { condition: "Rice Leaf Blast", category: "Fungal", probability: 0.03 },
      ],
      visualFeatures: { greenRatio: 0.78, yellowRatio: 0.04, necroticRatio: 0.01, whiteSpotRatio: 0.0 },
      engine: "python-fastapi-cv",
    },
    weatherRisk: {
      riskScore: 38,
      riskLevel: "Moderate",
      temperatureC: 28.5,
      humidityPct: 71,
      rainfallMm: 0.5,
      favorableDiseases: ["Low Pathogen Pressure"],
      summary: "Moderate evening dew; canopy looks vigorous.",
    },
    multimodalAssessment: {
      overallRiskScore: 19.5,
      riskLevel: "Low",
      primaryCondition: "Rice Healthy",
      confidenceScore: 0.91,
      uncertaintyScore: 0.09,
      requiresExpertReview: false,
      uncertaintyReasons: [],
      evidenceBreakdown: [
        { modality: "Computer Vision Screening", signal: "Rice Healthy (91%)", weight: 0.46, impact: "Healthy Baseline" },
        { modality: "Weather Intelligence", signal: "Moderate Risk (38/100)", weight: 0.28, impact: "Baseline Context" },
        { modality: "Farmer Field Observations", signal: "No symptoms reported", weight: 0.26, impact: "Confirms Healthy" },
      ],
      explanation: "Strong chlorophyll density and absence of field symptoms confirm healthy Rice canopy.",
    },
    status: "completed",
  });
  img3.diagnosis = diag3._id;
  await img3.save();

  await Advisory.create({
    diagnosis: diag3._id,
    farmer: farmer._id,
    cropName: "Rice",
    condition: "Rice Healthy",
    riskLevel: "Low",
    ipmPlan: {
      immediateInspection: ["Continue weekly panicle scouting."],
      culturalPractices: ["Maintain shallow intermittent standing water during grain filling."],
      biologicalControls: ["Conserve field spiders and mirid bugs."],
      chemicalGuidance: ["No chemical treatment required."],
      preventiveChecklist: ["Re-scan in 10 days."],
    },
    followUpSchedule: {
      nextCheckDays: 10,
      instructions: "Routine follow-up scan in 10 days.",
    },
  });

  await Alert.create([
    {
      user: farmer._id,
      field: field1._id,
      diagnosis: diag1._id,
      type: "weather_risk",
      severity: "critical",
      title: "Critical Risk on Tomato (Green Valley Plot A)",
      message: "83% canopy humidity favors Tomato Late Blight spread. Follow IPM pruning & morning drip schedule.",
      actionUrl: `/diagnosis/${diag1._id}`,
    },
    {
      user: expert._id,
      field: field1._id,
      diagnosis: diag2._id,
      type: "expert_review",
      severity: "medium",
      title: "Expert Verification Requested: Chilli",
      message: "Borderline AI prediction (54% certainty) in Guntur, Andhra Pradesh awaits agronomist verification.",
      actionUrl: "/expert",
    },
    {
      user: admin._id,
      type: "system",
      severity: "low",
      title: "AgriSentinel AI Initialized",
      message: "Demo farmer, expert, fields, weather, and mandi price intelligence records loaded.",
      actionUrl: "/admin",
    },
  ]);

  console.log("AgriSentinel AI initial seed data loaded.");
}

if (require.main === module) {
  connectDB()
    .then(() => ensureInitialSeed(true))
    .then(() => {
      console.log("Database re-seeded successfully.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed error:", err);
      process.exit(1);
    });
}

module.exports = { ensureInitialSeed };
