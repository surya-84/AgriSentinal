from fastapi import APIRouter, Depends
from app.utils.provider import http
from app.schemas.risk import Risk, RiskRequest
from app.services.risk_assessment_service import assess

router = APIRouter()


@router.post("/risk/assess", response_model=Risk)
async def assess_priority(body: RiskRequest, client=Depends(http)):
    return await assess(client, body)
