# AgriSentinel AI

**Intelligent Crop Health Monitoring and Early Warning System**

Team GreenPulse · PS-02 · Academic prototype

## Project overview

AgriSentinel AI helps farmers decide which crop health concerns need closer inspection. A farmer selects a registered crop, uploads a leaf photograph and describes the symptoms. The application combines image features, crop growth stage, field observations and local weather to provide a preliminary risk assessment. Agricultural experts can review uncertain cases and recommend next steps.

The prototype uses image-processing rules to screen for possible conditions. A risk score is not a confirmed diagnosis. Weather can indicate conditions favourable to disease, and market prices in the demo are sample records. Profitability figures are estimates.

## Features by role

| Role | Available features |
| --- | --- |
| Farmer | Register fields on a map, track crops, submit scans, review alerts and upload follow-up photos. Explore weather, crop suitability, mandi prices and nearby risk clusters. |
| Agricultural expert | Open the expert queue, review evidence, confirm or correct assessments and provide guidance. |
| Administrator | Manage accounts, check service status, review platform activity and broadcast alerts. |

Government and Sachivalayam access is a proposed integration. The current application has three login roles.

## Setup summary

Install Node.js with npm, Python with pip and MongoDB Community Server. Start MongoDB before launching the app. Internet access is needed for online maps and live weather requests.

### 1. Install dependencies

Extract `Agresentinal1.zip`. Open a terminal in the extracted `Agresentinal1` folder containing `package.json` and `app.js`.

The following commands use Windows PowerShell.

```powershell
npm install
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r ai-service/requirements.txt
```

On macOS or Linux, use `python3 -m venv .venv` and activate the environment with `source .venv/bin/activate`.

### 2. Configure the application

For a new installation, copy `.env.example` to `.env` in the project root. Keep any existing local configuration.

```dotenv
PORT=8080
MONGODB_URI=mongodb://127.0.0.1:27017/agrisentinel
AI_SERVICE_URL=http://127.0.0.1:8001
JWT_SECRET=replace_with_a_unique_random_secret
```

Replace the placeholder with a unique random secret. Keep `.env` private. Cloudinary is optional. The application uses local storage in `uploads/` by default.

### 3. Start both services

In the terminal with the Python environment active, run the image analysis service.

```bash
npm run ai
```

Check the [AI service health endpoint](http://127.0.0.1:8001/health). Keep this terminal open.

In a second terminal, open the same project folder and start the web application.

```bash
npm start
```

Open [AgriSentinel AI](http://localhost:8080). The server initialises demo accounts and sample records on first startup.

## Repository structure

```text
Agresentinal1/
├── app.js                       Application entry point
├── ai-service/
│   ├── main.py                  FastAPI image checks and risk assessment
│   └── requirements.txt         Python dependencies
├── backend/
│   ├── config/                  Database, storage and crop catalogue
│   ├── controllers/             Request handlers
│   ├── middleware/              Authentication and file uploads
│   ├── routes/                  Web and API routes
│   ├── seed/                    Demo accounts and sample data
│   ├── services/                Weather, screening, suitability and advice
│   ├── tests/                   Smoke test
│   ├── app.js                   Express application
│   └── server.js                Database connection and server startup
├── frontend/
│   ├── public/                  Browser scripts and sample leaf images
│   ├── styles/                  Stylesheets
│   └── views/                   EJS page templates
├── schemas/                     Mongoose data schemas
├── models/                      Compatibility exports for schemas
├── uploads/                     Local image storage
├── .env.example                 Configuration template
├── package.json                 Node.js dependencies and scripts
└── package-lock.json            Locked dependency versions
```

## Usage

Open [Sign In](http://localhost:8080/login) and choose a one-click demo account. For manual sign-in, the local demo password is `password123` for all three accounts.

| Portal | Demo email |
| --- | --- |
| Farmer | `farmer@agrisentinel.ai` |
| Agricultural expert | `expert@agrisentinel.ai` |
| Administrator | `admin@agrisentinel.ai` |

### Try a crop screening

1. Sign in as the farmer. Open **Fields** and select **Krishna Delta Paddy Block**, or register a new field.
2. Open **Crops** and select the rice crop. If you created a field, register a crop and its growth stage first.
3. Open **Crop Scan**. Select the field and crop, then upload a leaf photo or choose the built-in rice sample.
4. Record the affected plant parts, visible symptoms, duration, spread and severity. Select **Run Multimodal Crop Risk Analysis**.
5. Review the photo quality, possible conditions, risk level, uncertainty and suggested follow-up. Try the blurry sample separately to see how the app requests a clearer photo.
6. Open **Weather** to compare recent conditions with the seven-day forecast. Use **Suitability** to compare crop options, **Mandi** to explore sample prices and **Geo Monitor** to inspect mapped reports.
7. Sign out and switch to the expert account to inspect pending cases, or use the admin account to check service status and user roles.

## Optional smoke test

The test starts its own Python service on port 8001, uses port 8095 for the web server and reseeds the selected database. Stop the running services first. Use a disposable database to protect existing records.

Run these commands in a separate PowerShell terminal with the Python environment active. Close the terminal after the test to discard the temporary database setting.

```powershell
$env:MONGODB_URI = "mongodb://127.0.0.1:27017/agrisentinel_smoketest"
npm test
```

## Development roadmap

Planned work includes field validation with farmers and agronomists, trained image models, Telugu and Hindi voice support, offline access, verified mandi price feeds and proposed Sachivalayam integration.

