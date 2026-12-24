from fastapi import APIRouter, UploadFile, Form, HTTPException
from starlette.concurrency import run_in_threadpool
from app.config import MAX_IMAGE
from app.schemas.crop import Screening
from app.services.crop_image_service import analyze

router = APIRouter()


@router.post("/crop/analyze", response_model=Screening)
async def analyze_leaf(file: UploadFile, crop: str = Form(min_length=1, max_length=60, pattern="^[a-zA-Z -]+$")):
    if not crop.strip():
        raise HTTPException(422, "Crop required")
    if file.content_type not in {"image/png","image/jpeg","image/webp"}:
        raise HTTPException(415, "Upload a JPEG, PNG or WebP")
    raw = await file.read(MAX_IMAGE + 1)
    return await run_in_threadpool(analyze, raw, file.content_type, crop)
