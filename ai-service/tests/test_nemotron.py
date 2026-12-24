import asyncio
import httpx
import pytest
from fastapi import HTTPException
from app.schemas.ai import Question
from app.services.nemotron_service import ask, MODEL


def test_completion(monkeypatch):
    monkeypatch.setenv("NVIDIA_API_KEY", "test-only")
    def handler(request):
        assert request.url.path == "/v1/chat/completions"
        assert MODEL.encode() in request.content
        assert request.headers["authorization"] == "Bearer test-only"
        return httpx.Response(200, json={"choices": [{"message": {"content":
            '{"topic":"image","follow_up":"expert"}'}}]})
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await ask(client, Question(question="What does the score mean?", confidence=.78, language="te"))
    result = asyncio.run(run())
    assert "78.0%" in result.answer and "వ్యాధి" in result.answer


def test_no_key(monkeypatch):
    monkeypatch.delenv("NVIDIA_API_KEY", raising=False)
    with pytest.raises(HTTPException) as err:
        asyncio.run(ask(None, Question(question="How to monitor leaves?")))
    assert err.value.status_code == 503
