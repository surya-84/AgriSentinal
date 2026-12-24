from fastapi import APIRouter, Depends
from app.services.nemotron_service import ask
from app.schemas.ai import Answer, Question
from app.utils.provider import http

router = APIRouter()


@router.post("/ai/ask", response_model=Answer)
async def ask_farmer_question(body: Question, client=Depends(http)):
    return await ask(client, body)
