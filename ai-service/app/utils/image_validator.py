from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO
from typing import List, Optional, Tuple

import numpy as np
from fastapi import HTTPException
from PIL import Image, ImageOps
from scipy import ndimage

from app.config import MAX_IMAGE

ALLOWED_MIME_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "WEBP"}
MIN_WIDTH = 64
MIN_HEIGHT = 64
QUALITY_RECOMMENDED_MIN_DIM = 224
MAX_PIXELS = 16_000_000


@dataclass
class ValidatedImageResult:
    image: Image.Image
    width: int
    height: int
    image_format: str
    quality_score: float
    quality_acceptable: bool
    quality_issues: List[str]


def validate_and_decode_image(
    raw_bytes: bytes,
    content_type: Optional[str] = None,
    max_bytes: int = MAX_IMAGE,
) -> ValidatedImageResult:
    """Validate uploaded plant image size, MIME type, readability, and quality."""
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty.")

    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Image exceeds maximum allowed size ({max_bytes // (1024 * 1024)} MiB).",
        )

    if content_type and content_type.lower() not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Unsupported media type. Upload a JPEG, PNG, or WebP plant image.",
        )

    try:
        with Image.open(BytesIO(raw_bytes), formats=list(ALLOWED_PIL_FORMATS)) as im:
            img_format = (im.format or "").upper()
            if img_format not in ALLOWED_PIL_FORMATS:
                raise HTTPException(
                    status_code=415,
                    detail="Unsupported image format. Only JPEG, PNG, and WebP are accepted.",
                )

            if getattr(im, "is_animated", False):
                raise HTTPException(
                    status_code=415,
                    detail="Animated images are not supported. Upload a single still photograph.",
                )

            if im.width * im.height > MAX_PIXELS:
                raise HTTPException(
                    status_code=413,
                    detail="Image dimensions exceed 16 megapixels.",
                )

            if im.width < MIN_WIDTH or im.height < MIN_HEIGHT:
                raise HTTPException(
                    status_code=422,
                    detail=f"Image resolution too small ({im.width}x{im.height}px; minimum {MIN_WIDTH}x{MIN_HEIGHT}px required).",
                )

            im.load()
            rgb_image = ImageOps.exif_transpose(im).convert("RGB")
    except HTTPException:
        raise
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(
            status_code=415,
            detail="Corrupted or unreadable image file. Upload a valid JPEG, PNG, or WebP image.",
        ) from None

    quality_score, quality_acceptable, quality_issues = compute_image_quality(rgb_image)
    return ValidatedImageResult(
        image=rgb_image,
        width=rgb_image.width,
        height=rgb_image.height,
        image_format=img_format,
        quality_score=quality_score,
        quality_acceptable=quality_acceptable,
        quality_issues=quality_issues,
    )


def compute_image_quality(img: Image.Image) -> Tuple[float, bool, List[str]]:
    """Evaluate blur, brightness, contrast, resolution, and foliage visibility."""
    width, height = img.size
    resized = img.resize((320, 320)) if max(width, height) > 640 else img
    arr = np.asarray(resized, dtype=np.float32)

    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    gray = 0.299 * r + 0.587 * g + 0.114 * b

    blur_score = float(np.var(ndimage.laplace(gray)))
    brightness_score = float(np.mean(gray))
    contrast_score = float(np.std(gray))

    green_mask = (g > r * 1.02) & (g > b * 1.05) & (g > 35)
    yellow_brown_mask = (r > 60) & (g > 45) & (b < g * 0.92) & (np.abs(r - g) < 95)
    foliage_ratio = float(np.mean(green_mask | yellow_brown_mask))

    sobel_x = ndimage.sobel(gray, axis=0)
    sobel_y = ndimage.sobel(gray, axis=1)
    edge_energy = float(np.mean(np.hypot(sobel_x, sobel_y)))

    issues: List[str] = []
    if width < QUALITY_RECOMMENDED_MIN_DIM or height < QUALITY_RECOMMENDED_MIN_DIM:
        issues.append(
            f"Low resolution ({width}x{height}px); >= {QUALITY_RECOMMENDED_MIN_DIM}x{QUALITY_RECOMMENDED_MIN_DIM}px recommended."
        )
    if blur_score < 20.0:
        issues.append(
            f"Image appears blurry (sharpness {blur_score:.1f} < 20.0); prediction may be unreliable."
        )
    if brightness_score < 30.0:
        issues.append(
            f"Image is too dark (brightness {brightness_score:.1f}/255); capture in natural daylight."
        )
    elif brightness_score > 238.0:
        issues.append(
            f"Image is overexposed (brightness {brightness_score:.1f}/255); avoid harsh glare."
        )
    if contrast_score < 12.0:
        issues.append(f"Very low image contrast ({contrast_score:.1f}).")
    if foliage_ratio < 0.06 and edge_energy < 15.0:
        issues.append("Minimal plant/leaf foliage detected in frame.")

    res_pts = 20.0 if (width >= QUALITY_RECOMMENDED_MIN_DIM and height >= QUALITY_RECOMMENDED_MIN_DIM) else 8.0
    blur_pts = min(30.0, (blur_score / 120.0) * 30.0)
    bright_pts = (
        20.0
        if 45.0 <= brightness_score <= 215.0
        else max(2.0, 20.0 - abs(brightness_score - 130.0) * 0.15)
    )
    contrast_pts = min(15.0, (contrast_score / 45.0) * 15.0)
    leaf_pts = min(15.0, foliage_ratio * 35.0)
    overall = round(min(100.0, res_pts + blur_pts + bright_pts + contrast_pts + leaf_pts), 1)

    return overall, len(issues) == 0, issues
