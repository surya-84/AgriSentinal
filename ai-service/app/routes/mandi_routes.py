from typing import Annotated
from fastapi import APIRouter, Depends, Query
from app.schemas.mandi import MarketQuery, Markets
from app.services.mandi_service import prices
from app.utils.provider import http

router = APIRouter()


@router.get("/mandi/prices", response_model=Markets)
async def market_prices(filters: Annotated[MarketQuery, Query()], client=Depends(http)):
    return await prices(client, filters)
