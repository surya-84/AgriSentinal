from functools import lru_cache
from hashlib import sha256
from fastapi import HTTPException
import numpy as np
from app.config import WEIGHTS, SHA
from app.utils.images import decode
from app.legacy import _analyze_quality
from app.schemas.crop import Screening

MODEL_ID = "amritrajbhagat31/plant-disease-vit@78f9620/int8"
# Output order from the publisher's demo, revision 69b916a.
CLASSES = {
    "apple": ["apple scab", "black rot", "cedar apple rust", "healthy"],
    "blueberry": ["healthy"],
    "cherry": ["powdery mildew", "healthy"],
    "maize": ["gray leaf spot", "common rust", "northern leaf blight", "healthy"],
    "grape": ["black rot", "esca", "leaf blight", "healthy"],
    "orange": ["citrus greening"],
    "peach": ["bacterial spot", "healthy"],
    "bell pepper": ["bacterial spot", "healthy"],
    "potato": ["early blight", "late blight", "healthy"],
    "raspberry": ["healthy"],
    "soybean": ["healthy"],
    "squash": ["powdery mildew"],
    "strawberry": ["leaf scorch", "healthy"],
    "tomato": ["bacterial spot", "early blight", "late blight", "leaf mold", "septoria leaf spot",
               "two-spotted spider mite", "target spot", "yellow leaf curl virus", "mosaic virus", "healthy"]
}
LABELS = [(crop, label) for crop, labels in CLASSES.items() for label in labels]


@lru_cache(maxsize=1)
def session():
    import onnxruntime as ort
    raw = WEIGHTS.read_bytes()
    if sha256(raw).hexdigest() != SHA:
        raise ValueError
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    return ort.InferenceSession(raw, options, providers=["CPUExecutionProvider"])


def predict(im):
    scale = 256 / min(im.size)
    w, h = [round(v * scale) for v in im.size]
    im = im.resize((w, h))
    x, y = (w - 224)//2, (h - 224)//2
    arr = np.asarray(im.crop((x, y, x+224, y+224))) / 255.
    arr = (arr - [.485, .456, .406]) / [.229, .224, .225]
    net = session()
    logits = net.run(["logits"], {net.get_inputs()[0].name: arr.transpose(2,0,1)[None].astype("float32")})[0].ravel()
    if len(logits) != len(LABELS) or not np.isfinite(logits).all():
        raise ValueError
    p = np.exp(logits - logits.max())
    return (*LABELS[p.argmax()], float(p.max()/p.sum()))


def analyze(raw, mime, crop):
    im = decode(raw, mime)
    q = _analyze_quality(im)
    name = crop.strip().casefold()
    if name == "corn":
        name = "maize"
    base = dict(crop=name, model=MODEL_ID, quality_score=q["overall_quality_score"])
    if not q["is_acceptable"]:
        return Screening(**base, status="retake", reasons=q["rejection_reasons"])
    if name not in CLASSES:
        return Screening(**base, status="unsupported", reasons=["No model labels for this crop"])
    try:
        matched, label, score = predict(im)
    except Exception:
        raise HTTPException(503, "Image model unavailable or invalid") from None
    if matched != name:
        return Screening(**base, status="uncertain", reasons=["Predicted crop differs from selected crop"])
    reasons = []
    if score < .75:
        reasons.append("Model score below prototype threshold")
    if len(CLASSES[name]) == 1:
        reasons.append("Only one class available for this crop")
    return Screening(**base, predicted_class=label, confidence=score,
                     status="uncertain" if reasons else "candidate", reasons=reasons)
