import asyncio
import os
import httpx
from fastapi import HTTPException


def setting(name):
    value = os.getenv(name, "").strip()
    if not value:
        raise HTTPException(503, "Provider configuration missing: " + name)
    return value


async def fetch(client, url, *, timeout=12, method="GET", **kwargs):
    try:
        async with asyncio.timeout(timeout):
            response = await client.request(method, url, timeout=timeout, **kwargs)
            if response.status_code == 429:
                raise HTTPException(503, "External service rate limited")
            response.raise_for_status()
            return response.json()
    except (TimeoutError, httpx.TimeoutException):
        raise HTTPException(504, "External service timed out") from None
    except (httpx.HTTPError, ValueError):
        raise HTTPException(502, "External service unavailable or invalid data") from None


async def http():
    async with httpx.AsyncClient(follow_redirects=False) as client:
        yield client
