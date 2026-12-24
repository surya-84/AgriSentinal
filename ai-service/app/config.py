import os
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = ROOT.parent
load_dotenv(ROOT / ".env")

MODEL = "nvidia/nemotron-3-ultra-550b-a55b"
NVIDIA = "https://integrate.api.nvidia.com/v1"
WEIGHTS = ROOT / "weights" / "model_int8.onnx"
SHA = "8a62767ae68917dbf272aeb0b404970b264fd4b5db61d094d69f6496b2389feb"
ORIGINS = [
    s.strip()
    for s in os.getenv("ALLOWED_ORIGINS", "").split(",")
    if s.strip().startswith(("https://", "http://"))
]
MAX_IMAGE = 8 * 1024**2

# Plant Disease Classification Model & Training Paths
DEFAULT_ZIP_PATH = Path(os.getenv("DATASET_ZIP_PATH", str(PROJECT_ROOT / "archive.zip")))
DATASET_DIR = ROOT / "dataset"
RAW_DATASET_DIR = DATASET_DIR / "raw"
PREPARED_DATASET_DIR = DATASET_DIR / "prepared"
MODELS_DIR = ROOT / "models"
REPORTS_DIR = ROOT / "reports"

PLANT_MODEL_PATH = Path(os.getenv("PLANT_MODEL_PATH", str(MODELS_DIR / "best_plant_model.pt")))
PLANT_METADATA_PATH = MODELS_DIR / "model_metadata.json"
PLANT_CLASSES_PATH = MODELS_DIR / "class_to_idx.json"

PLANT_MODEL_VERSION = os.getenv("PLANT_MODEL_VERSION", "1.0.0")
PLANT_IMAGE_SIZE = 224
PLANT_CONFIDENCE_THRESHOLD = float(os.getenv("PLANT_CONFIDENCE_THRESHOLD", "0.75"))
PLANT_LOW_CONFIDENCE_THRESHOLD = float(os.getenv("PLANT_LOW_CONFIDENCE_THRESHOLD", "0.60"))
RANDOM_SEED = 42
