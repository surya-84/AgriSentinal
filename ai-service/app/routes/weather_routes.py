from fastapi import APIRouter, Depends
from app.services.weather_service import weather
from app.schemas.weather import Weather, Location
from app.utils.provider import http

router = APIRouter()


@router.post("/weather/current", response_model=Weather)
async def current(body: Location, client=Depends(http)):
    return await weather(client, body)


@router.post("/weather/forecast", response_model=Weather)
async def forecast(body: Location, client=Depends(http)):
    return await weather(client, body, True)
