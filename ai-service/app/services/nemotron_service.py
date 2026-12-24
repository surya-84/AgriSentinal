from fastapi import HTTPException
from app.config import MODEL, NVIDIA
from app.utils.provider import fetch, setting
from app.schemas.ai import Answer, Plan, Question
from app.prompts.agriculture import MESSAGES, SYSTEM


async def ask(client, q: Question):
    payload = {"model": MODEL, "temperature": 0.1, "max_tokens": 512,
               "chat_template_kwargs": {"enable_thinking": False},
               "messages": [{"role": "system", "content": SYSTEM},
                            {"role": "user", "content": q.model_dump_json(exclude_none=True)}]}
    data = await fetch(client, NVIDIA + "/chat/completions", method="POST", timeout=35,
                       headers={"Authorization": "Bearer " + setting("NVIDIA_API_KEY")}, json=payload)
    try:
        plan = Plan.model_validate_json(data["choices"][0]["message"]["content"])
    except (KeyError, IndexError, ValueError, TypeError):
        raise HTTPException(502, "Invalid assistant response") from None
    te = int(q.language == "te")
    topic = plan.topic
    details = []
    if topic == "weather":
        for value, unit in [(q.temperature_c, "°C"), (q.humidity_pct, "%"), (q.rain_mm, "mm")]:
            if value is not None:
                details.append(f"{value:g} {unit}")
    if topic == "image" and q.confidence is not None:
        details.append(f"{q.confidence:.1%}")
    prefix = (("మీ సమాచారం: " if te else "Your input: ") + ", ".join(details) + ". ") if details else ""
    next_step = "expert" if topic in ("unknown", "image") else plan.follow_up
    if next_step == topic:
        next_step = "photo" if topic == "expert" else "expert"
    return Answer(model=MODEL, language=q.language, topic=topic,
                  answer=prefix + MESSAGES[topic][te], follow_up=MESSAGES[next_step][te])
