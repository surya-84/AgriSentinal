from pathlib import Path
import httpx
import pytest
from fastapi.testclient import TestClient
from app.main import app, recent
from app.utils.provider import http
from app.services.mandi_service import RESOURCE
from app.services.crop_image_service import MODEL_ID
from app.config import ROOT, MAX_IMAGE

SAMPLES = ROOT.parent / "frontend/public/samples"
LOC = {"latitude":16.3, "longitude":80.4}


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("MANDI_RESOURCE_ID", RESOURCE)
    monkeypatch.setenv("MANDI_API_KEY", "mock-secret")
    monkeypatch.setenv("NVIDIA_API_KEY", "mock-secret")
    recent.clear()
    def failed(request):
        raise httpx.ConnectError("mock-secret")
    def use(handler):
        async def override():
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
                yield client
        app.dependency_overrides[http] = override
    use(failed)
    with TestClient(app) as c:
        c.use = use
        yield c
    app.dependency_overrides.clear()


def test_health_and_legacy(api):
    assert api.get("/health").json()["status"] == "ok"
    assert len(api.get("/openapi.json").json()["paths"]) >= 17
    import base64
    payload = {"image_base64":base64.b64encode((SAMPLES/"healthy_tomato.png").read_bytes()).decode()}
    for route in ("image-quality-json", "classify-json"):
        assert api.post("/ai/"+route,json=payload).status_code == 200


@pytest.mark.parametrize("route,data", [("ai/ask",{"question":" "}),("weather/current",{"latitude":91,"longitude":5}),
                                        ("risk/assess",{"crop":"rice","humidity_pct":-1})])
def test_invalid(api, route, data):
    assert api.post("/api/"+route,json=data).status_code == 422


def test_weather(api):
    def handler(req):
        assert req.url.params["latitude"] == "16.3"
        daily = "daily" in req.url.params
        key = "daily" if daily else "current"
        block = ({"time":[f"2026-01-0{i}" for i in range(1,8)], "rain_sum":[1]*7} if daily
                 else {"time":"2026-01-01T10:00","temperature_2m":22})
        return httpx.Response(200,json={**LOC,"timezone":"Asia/Kolkata",key:block,
                                  key+"_units":{k:"test" for k in block}})
    api.use(handler)
    w = api.post("/api/weather/current", json=LOC).json()
    assert w["current"]["temperature_2m"]==22 and w["current"]["rain"] is None and w["missing"]
    assert len(api.post("/api/weather/forecast",json=LOC).json()["forecast"]) == 7


def test_prices(api):
    def handler(req):
        assert req.url.params["filters[state]"]=="Andhra Pradesh"
        assert req.url.params["filters[commodity]"]=="Rice"
        row = dict(state="Andhra Pradesh", district="D", market="M",commodity="Rice",
                   variety="V", min_price="1", max_price="4")
        return httpx.Response(200,json={"records":[dict(row,arrival_date="01/02/2026",modal_price="2"),
                    dict(row,arrival_date="02/02/2026",modal_price="3")]})
    api.use(handler)
    r = api.get("/api/mandi/prices?commodity=Rice&variety=V&district=D")
    assert r.json()["prices"][0]["change"]==1 and "mock-secret" not in r.text
    assert not api.get("/api/mandi/prices?commodity=Rice&district=Other").json()["prices"]


@pytest.mark.parametrize("path",["weather/current","ai/ask","mandi/prices"])
def test_failure(api,path):
    url="/api/"+path
    r = api.get(url) if path.startswith("mandi") else api.post(url,json=LOC if path.startswith("weather") else {"question":"Photo?"})
    assert r.status_code==502 and "mock-secret" not in r.text


def test_timeout_and_invalid_completion(api):
    def slow(req):
        raise httpx.ReadTimeout("mock-secret")
    api.use(slow)
    assert api.post("/api/weather/current",json=LOC).status_code==504
    api.use(lambda _:httpx.Response(200,json={"choices":[{"message":{"content":"unsupported answer"}}]}))
    assert api.post("/api/ai/ask", json={"question":"What is this?"}).status_code==502


def test_upload(api,monkeypatch):
    def upload(blob,crop="tomato"):
        return api.post("/api/crop/analyze",files={"file":("leaf.png",blob,"image/png")},data={"crop":crop})
    assert upload(b"bad").status_code==415
    assert upload(b"x"*(MAX_IMAGE+1)).status_code==413
    assert upload((SAMPLES/"blurry_dark_sample.png").read_bytes()).json()["status"]=="retake"
    sample=(SAMPLES/"healthy_tomato.png").read_bytes()
    assert upload(sample,"rice").json()["status"]=="unsupported"
    monkeypatch.setattr("app.services.crop_image_service.predict",lambda im: ("tomato","healthy",.9))
    assert upload(sample).json()["status"]=="candidate"


def test_risks(api):
    img=dict(crop="tomato",predicted_class="healthy",model=MODEL_ID,status="candidate",
             quality_score=92,confidence=.9,reasons=[])
    base=dict(crop="Tomato",image=img,growth_stage="flowering",symptoms=[],spreading=False,
              severity="none",temperature_c=24,humidity_pct=60,rain_mm=0,forecast_probability_pct=10)
    for extra,want in [({}, "LOW"),({"rain_mm":10},"MODERATE"),({"symptoms":["spots"]},"UNCERTAIN"),
                       ({"severity":"severe"},"HIGH"),({"image":None,"humidity_pct":99},"UNCERTAIN"),
                       ({"location":LOC,"image":None},"UNCERTAIN")]:
        result=api.post("/api/risk/assess",json={**base,**extra}).json()
        assert result["category"]==want and result["expert_review"]==(want in ("HIGH","UNCERTAIN"))


def test_limits(api):
    for i in range(120):
        recent.append(float("inf"))
    assert api.get("/api/mandi/prices").status_code == 429
    recent.clear()
