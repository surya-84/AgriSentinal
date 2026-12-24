import logging
from time import monotonic
from collections import deque
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.config import ORIGINS, WEIGHTS, MAX_IMAGE
from app.legacy import router as legacy
from app.routes import ai_routes, crop_routes, mandi_routes, plant_routes, risk_routes, weather_routes

logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)
app = FastAPI(title="AgriSentinel AI", version="2.0", description="Prototype screening and monitoring priorities. Legacy /ai routes use demo heuristics.")
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["POST","GET"], allow_headers=["Content-Type"])
app.include_router(legacy)
for group in (ai_routes, weather_routes, mandi_routes, crop_routes, risk_routes, plant_routes):
    prefix_tag = group.__name__.split(".")[-1].split("_")[0]
    if group is plant_routes:
        app.include_router(group.router, prefix="/api")
    else:
        app.include_router(group.router, prefix="/api", tags=[prefix_tag])

recent = deque()


@app.middleware("http")
async def limits(req: Request, call_next):
    if req.method == "POST":
        length = req.headers.get("content-length", "")
        limit = MAX_IMAGE+65536 if req.url.path in {"/api/crop/analyze", "/api/plant/predict"} else 65536
        if req.url.path.startswith("/ai/"):
            limit = 12*1024**2
        if not length.isdecimal() or len(length)>12:
            return JSONResponse({"detail":"Content-Length required"}, 411)
        if int(length)>limit:
            return JSONResponse({"detail":"Request too large"}, 413)
    if req.url.path.startswith("/api/"):
        now = monotonic()
        while recent and recent[0] <= now-60:
            recent.popleft()
        if len(recent)>=120:
            return JSONResponse({"detail":"Rate limited"}, 429)
        recent.append(now)
    try:
        return await call_next(req)
    except Exception:
        return JSONResponse({"detail":"Processing failed"}, 500)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse({"detail":"Invalid input"}, 422)


@app.get("/health")
def health() -> dict[str,str]:
    return {"status":"ok", "service":"AgriSentinel AI", "version":"2.0",
            "image_weights":"present" if WEIGHTS.is_file() else "missing"}
