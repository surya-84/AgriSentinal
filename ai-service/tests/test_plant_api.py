from __future__ import annotations

import io
import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest
import torch
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app, recent
from app.services.model_loader import clear_model_cache
from app.services.training_service import build_model, get_transforms
from app.utils.image_validator import validate_and_decode_image


def _make_png_bytes(size=(256, 256), color=(48, 145, 58)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def client():
    recent.clear()
    clear_model_cache()
    with TestClient(app) as c:
        yield c
    clear_model_cache()


def test_image_validator_rejects_corrupted_and_tiny():
    with pytest.raises(Exception) as exc1:
        validate_and_decode_image(b"not-an-image", "image/jpeg")
    assert exc1.value.status_code == 415

    tiny = _make_png_bytes(size=(32, 32))
    with pytest.raises(Exception) as exc2:
        validate_and_decode_image(tiny, "image/png")
    assert exc2.value.status_code == 422


def test_plant_health_and_model_info(client):
    res = client.get("/api/plant/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] in ("ready", "degraded")
    assert "model_name" in body

    info = client.get("/api/plant/model-info")
    assert info.status_code == 200
    assert info.json()["input_size"] == [3, 224, 224]


def test_plant_predict_with_mocked_model_flags_low_confidence_and_crop_mismatch(client):
    idx_to_class = {
        0: "Tomato___Early_blight",
        1: "Tomato___Late_blight",
        2: "Tomato___healthy",
        3: "Potato___Late_blight",
    }
    tiny_net = build_model("mobilenet_v3_large", num_classes=4, pretrained=False).eval()
    _, eval_tf = get_transforms(224)
    fake_loaded = SimpleNamespace(
        model=tiny_net,
        architecture="mobilenet_v3_large",
        model_name="AgriSentinel-mobilenet_v3_large",
        model_version="1.0.0",
        device=torch.device("cpu"),
        idx_to_class=idx_to_class,
        transform=eval_tf,
        metadata={"num_classes": 4},
    )

    sample_png = _make_png_bytes(size=(256, 256), color=(55, 130, 62))
    with patch("app.routes.plant_routes.load_plant_model", return_value=fake_loaded), patch(
        "app.services.prediction_service.load_plant_model", return_value=fake_loaded
    ), patch("app.routes.plant_routes.get_registered_classes", return_value=[
        {"index": i, "raw_label": lbl, "crop": lbl.split("___")[0], "condition": lbl.split("___")[1], "is_healthy": "healthy" in lbl}
        for i, lbl in idx_to_class.items()
    ]):
        h = client.get("/api/plant/health")
        assert h.status_code == 200
        assert h.json()["model_loaded"] is True
        assert h.json()["num_classes"] == 4

        cls_res = client.get("/api/plant/classes")
        assert cls_res.status_code == 200
        assert cls_res.json()["num_classes"] == 4

        pred = client.post(
            "/api/plant/predict",
            files={"file": ("leaf.png", sample_png, "image/png")},
            data={"crop": "Rice"},
        )
        assert pred.status_code == 200
        data = pred.json()
        assert len(data["top_3_predictions"]) == 3
        assert 0.0 <= data["confidence"] <= 1.0
        # Untrained random weights over 4 classes will have ~25% confidence -> must flag expert verification
        assert data["is_low_confidence"] is True
        assert data["expert_verification_needed"] is True
        assert data["fusion_context"]["crop_matches_prediction"] is False


def test_plant_predict_rejects_bad_upload(client):
    bad = client.post(
        "/api/plant/predict",
        files={"file": ("bad.txt", b"hello", "text/plain")},
    )
    assert bad.status_code == 415
    assert "Traceback" not in bad.text
