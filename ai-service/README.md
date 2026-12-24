AgriSentinel AI – Intelligent Crop Health & Risk Monitoring System

**AI-Powered Early Crop Stress, Pest and Disease Risk Intelligence**

AgriSentinel AI is an agricultural intelligence platform designed to help farmers identify potential crop health problems early. It combines plant image analysis, weather information, crop growth stages, farmer-reported symptoms, and risk assessment to provide timely crop health alerts and expert guidance.

---

## 1. Key Features

- **AI-Based Plant Disease Detection:** Analyzes plant images to identify possible crop diseases.
- **Image Quality Validation:** Checks uploaded images for readability and quality.
- **Weather Monitoring:** Retrieves current weather conditions and seven-day forecasts using Open-Meteo.
- **Mandi Price Intelligence:** Retrieves agricultural commodity prices from the Government of India's data.gov.in platform.
- **Crop Risk Assessment:** Combines image predictions, weather conditions, crop growth stages, and reported symptoms.
- **Expert Verification:** Routes high-risk and uncertain cases for agricultural expert review.
- **AI Agricultural Assistant:** Uses NVIDIA Nemotron to generate farmer-friendly agricultural guidance in English and Telugu.
- **REST API Integration:** Connects the Python AI service with the existing Express application.

## 2. Technology Stack

| Component | Technology |
|---|---|
| Frontend | EJS, HTML, CSS, JavaScript |
| Backend | Node.js, Express.js |
| Database | MongoDB |
| AI Service | Python, FastAPI |
| Deep Learning | PyTorch, Torchvision |
| Image Classification | EfficientNet-B0, ONNX-based Vision Transformer |
| AI Language Model | NVIDIA Nemotron |
| Weather API | Open-Meteo |
| Mandi Data | Government of India – data.gov.in |
| API Testing | Swagger UI, Pytest |

## 3. System Architecture

```text
Farmer / User
      |
      v
Frontend (EJS)
      |
      v
Node.js + Express Backend
      |
      +------ MongoDB
      |
      v
Python FastAPI AI Service
      |
      +------ Plant Image Classification
      |
      +------ Weather Intelligence
      |
      +------ Mandi Price Intelligence
      |
      +------ Crop Risk Assessment
      |
      +------ NVIDIA Nemotron
      |
      v
AI Results and Agricultural Guidance
      |
      v
Express Backend → Frontend
```

**Architecture principle:** The frontend communicates with Express. Express communicates with the Python AI service. The FastAPI service listens on localhost and should not be exposed directly to the public internet.

## 4. Plant Disease Classification Model

AgriSentinel AI includes a PyTorch-based transfer-learning pipeline.

**Model details:**

- Architecture: EfficientNet-B0.
- Dataset: PlantVillage RGB (color) dataset.
- Total images: 54,305.
- Classification classes: 38.
- Plant species: 14.
- Image input size: 224 × 224 pixels.
- Dataset split: 70% training, 15% validation, 15% testing.
- Training approach: Transfer learning and fine-tuning.
- Evaluation: Accuracy, precision, recall, F1-score and confusion matrix.

**Training stages:**

1. Dataset extraction and validation.
2. Image cleaning and duplicate detection.
3. Class distribution analysis.
4. Training, validation and testing split.
5. EfficientNet-B0 model initialization.
6. Classification head training.
7. Fine-tuning and early stopping.
8. Independent test evaluation.
9. Model checkpoint and report generation.

**Important:** The separate ONNX-based Vision Transformer screening model and the EfficientNet-B0 transfer-learning model serve different prediction pipelines. Their class support and limitations should not be treated as identical.

## 5. AI Service API Endpoints

The authenticated Express interfaces are available under `/api/intelligence`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Check local AI service availability |
| POST | `/ai/ask` | Generate agricultural guidance |
| POST | `/weather/current` | Retrieve current weather |
| POST | `/weather/forecast` | Retrieve seven-day weather forecast |
| GET | `/mandi/prices` | Retrieve agricultural market prices |
| POST | `/crop/analyze` | Analyze crop images |
| POST | `/risk/assess` | Calculate crop health risk |

### Plant Classification API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/plant/health` | Check model availability |
| GET | `/api/plant/classes` | Retrieve supported classification classes |
| POST | `/api/plant/predict` | Predict plant disease from an uploaded image |
| GET | `/api/plant/model-info` | Retrieve model and evaluation information |

The plant endpoints are also proxied through Express under `/api/plant/*`.

## 6. Crop Risk Assessment

The risk engine considers:

- Crop type.
- Crop growth stage.
- Farmer-reported symptoms.
- Symptom severity.
- Whether symptoms are spreading.
- Plant image analysis results.
- Temperature and humidity.
- Rainfall and precipitation probability.

### Risk Levels

| Risk Level | Meaning |
|---|---|
| LOW | Available evidence indicates a lower risk |
| MODERATE | Some warning signs require monitoring |
| HIGH | Concerning symptoms require attention |
| UNCERTAIN | Evidence is incomplete or contradictory |

High-risk and uncertain cases are flagged for expert review.

**Note:** Current risk thresholds are prototype triage rules and require agricultural field validation. Weather conditions alone cannot establish a crop disease diagnosis. The system does not prescribe pesticides.

## 7. External Data Sources

| Service | Purpose |
|---|---|
| NVIDIA Nemotron | Agricultural explanations and guidance |
| Open-Meteo | Weather observations and forecasts |
| data.gov.in | Government agricultural market-price records |
| PlantVillage | Plant disease image dataset |

Market prices must be checked against actual reporting dates, markets, commodities and units. No sample fallback is used for live mandi responses.

## 8. Project Setup – Windows

### Prerequisites

- Python 3.11 or newer.
- Node.js 22 or newer.
- npm.
- MongoDB.
- Git.

### Step 1: Install Node.js dependencies

Open PowerShell in the project root:

```powershell
npm ci
```

### Step 2: Configure environment variables

```powershell
if (!(Test-Path .env)) {
    Copy-Item .env.example .env
}
```

Configure the root `.env`:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/agrisentinel
JWT_SECRET=YOUR_UNIQUE_RANDOM_SECRET
PORT=8080
AI_SERVICE_URL=http://127.0.0.1:8001
```

### Step 3: Install Python dependencies

```powershell
Set-Location ai-service

if (!(Test-Path .env)) {
    Copy-Item .env.example .env
}

python -m venv .venv

.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### Step 4: Configure AI credentials

Inside `ai-service/.env`:

```env
NVIDIA_API_KEY=YOUR_NVIDIA_API_KEY
MANDI_API_KEY=YOUR_DATA_GOV_API_KEY
MANDI_RESOURCE_ID=YOUR_RESOURCE_ID
AI_SERVICE_PORT=8001
```

API keys are optional for local image, risk and Open-Meteo features.

Never upload `.env` files or API keys to GitHub.

## 9. Train the Plant Classification Model

Install PyTorch and the required dependencies.

```powershell
python -m pip install -r ai-service/requirements.txt

python -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
```

Prepare the dataset:

```powershell
python ai-service/training/prepare_dataset.py --variant color
```

Train EfficientNet-B0:

```powershell
python ai-service/training/train.py --arch efficientnet_b0 --head-epochs 3 --finetune-epochs 7 --batch-size 64
```

Evaluate the trained model:

```powershell
python ai-service/training/evaluate.py --batch-size 64
```

Training should be performed using the actual dataset available to the project. The above commands assume the expected `archive.zip` dataset is present in the configured location.

## 10. Run the Application

**Terminal 1 – Start FastAPI**

From the `ai-service` directory:

```powershell
.\.venv\Scripts\python.exe main.py
```

**Terminal 2 – Start Express**

From the project root:

```powershell
npm start
```

Open the application:

http://localhost:8080/login

Useful development links:

- AI Health: http://127.0.0.1:8001/health
- Swagger Documentation: http://127.0.0.1:8001/docs

## 11. Testing

Run Python tests from `ai-service`:

```powershell
$py = '.\.venv\Scripts\python.exe'

& $py -m pytest -q
```

From the project root, run the full Express + FastAPI integration check:

```powershell
npm test
```

These tests cover mocked API responses, trained plant classifier routes, and Express-to-FastAPI integration.

Do not run database-reset tests against a database containing important data.

## 12. Security and Reliability

- Keep API keys inside environment variables.
- Protect Express endpoints with authentication.
- Keep FastAPI bound to localhost.
- Validate uploaded images and file sizes.
- Limit API request rates.
- Avoid storing unnecessary personal information.
- Handle unavailable external APIs safely.
- Display uncertainty when evidence is incomplete.
- Require expert verification for concerning or uncertain results.
- Do not present AI predictions as confirmed agricultural diagnoses.

## 13. Future Enhancements

- Multilingual voice recognition and voice-based farmer assistance.
- Government and Sachivalayam integration.
- Village and district-level crop risk dashboards.
- Satellite-based crop monitoring.
- SMS and WhatsApp alerts.
- Continuous crop growth monitoring.
- More crop varieties and locally collected image datasets.
- Improved disease detection through field-tested models.
- Scalable cloud infrastructure.

These are proposed enhancements and should not be considered implemented until development and testing are complete.

## 14. Project Objective

Our objective is to help farmers identify potential crop health problems early through artificial intelligence, weather intelligence, and expert guidance.

**AgriSentinel AI – Smart Farming. Early Detection. Better Harvests.**

---

© 2026 AgriSentinel AI. All Rights Reserved.