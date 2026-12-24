from io import BytesIO
from fastapi import HTTPException
from PIL import Image, ImageOps
from app.config import MAX_IMAGE


def decode(raw, mime=None):
    if len(raw) > MAX_IMAGE:
        raise HTTPException(413, "Image exceeds 8 MiB")
    try:
        with Image.open(BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as im:
            if mime and mime != Image.MIME.get(im.format):
                raise HTTPException(415, "Image type mismatch")
            if im.width * im.height > 16_000_000 or getattr(im, "is_animated", False):
                raise HTTPException(413, "Use a still image up to 16 megapixels")
            im.load()
            return ImageOps.exif_transpose(im).convert("RGB")
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(415, "Invalid JPEG, PNG or WebP") from None
