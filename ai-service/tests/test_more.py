import asyncio
import httpx
import pytest
from fastapi import HTTPException
from app.services.mandi_service import MarketQuery, prices, RESOURCE
from app.services.risk_assessment_service import RiskRequest, assess


def test_mandi_metadata_and_paging(monkeypatch):
    monkeypatch.setenv("MANDI_RESOURCE_ID", RESOURCE)
    monkeypatch.setenv("MANDI_API_KEY", "test-only")
    row = dict(State="Andhra Pradesh", District="Test", Market="Test", Commodity="Test", Variety="Test",
               Arrival_Date="2026-02-03", Min_x0020_Price="1", Max_x0020_Price="2", Modal_x0020_Price="1")
    async def run():
        def reply(req):
            return httpx.Response(200, json={"records":[row],"total":"2"})
        async with httpx.AsyncClient(transport=httpx.MockTransport(reply)) as c:
            data = await prices(c, MarketQuery())
            assert data.next_offset == 1 and data.prices[0].previous_date is None
            row["Arrival_Date"] = "invalid"
            with pytest.raises(HTTPException) as err:
                await prices(c, MarketQuery())
            assert err.value.status_code == 502
    asyncio.run(run())


def test_missing_weather():
    def fail(req):
        return httpx.Response(503)
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(fail)) as c:
            return await assess(c, RiskRequest(crop="Rice", location={"latitude":16,"longitude":80}))
    result = asyncio.run(run())
    assert "humidity_pct" in result.missing and result.weather_attention is None
    assert result.category == "UNCERTAIN" and result.expert_review
