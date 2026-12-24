from datetime import UTC, datetime
from fastapi import HTTPException
from app.schemas.mandi import Markets, MarketQuery, Quote
from app.utils.provider import fetch, setting

RESOURCE = "9ef84268-d588-465a-a308-a864a43d0070"
PAGE = 500


def normalize(row):
    return {k.lower().replace("_x0020_", "_").replace(" ", "_"): v for k, v in row.items()}


def parse_date(s):
    for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    raise ValueError


async def prices(client, query: MarketQuery):
    resource = setting("MANDI_RESOURCE_ID")
    if resource != RESOURCE:
        raise HTTPException(503, "Unsupported market resource ID")
    url = "https://api.data.gov.in/resource/" + resource
    criteria = query.model_dump(exclude_none=True, exclude={"offset"})
    params = {"api-key": setting("MANDI_API_KEY"), "format": "json",
              "offset": query.offset, "limit": PAGE}
    for k in ("state", "commodity", "market"):
        if k in criteria:
            params[f"filters[{k}]"] = criteria[k]
    data = await fetch(client, url, params=params)
    try:
        rows = data["records"]
        if not isinstance(rows, list) or data.get("status") in ("error", "failed"):
            raise ValueError
        groups = {}
        for record in rows:
            row = normalize(record)
            if any(k not in row for k in criteria):
                raise ValueError
            if any(row[k].strip().casefold() != v.casefold() for k, v in criteria.items()):
                continue
            row["arrival_date"] = parse_date(row["arrival_date"])
            quote = Quote(**{k: row[k] for k in Quote.model_fields if k in row
                             and k not in {"previous_date", "previous_modal", "change"}})
            if not quote.min_price <= quote.modal_price <= quote.max_price:
                raise ValueError
            key = (quote.state, quote.district, quote.market, quote.commodity, quote.variety, quote.grade)
            groups.setdefault(key, {})[quote.arrival_date] = quote
        results = []
        for days in groups.values():
            latest, *past = sorted(days.values(), key=lambda x: x.arrival_date, reverse=True)
            if past:
                latest.previous_date = past[0].arrival_date
                latest.previous_modal = past[0].modal_price
                latest.change = round(latest.modal_price - past[0].modal_price, 2)
            results.append(latest)
        end = query.offset + len(rows)
        more = end < int(data["total"]) if "total" in data else len(rows) == PAGE
        return Markets(source=url, retrieved_at=datetime.now(UTC),
                       unit=data.get("unit") or "Unit not specified by provider",
                       prices=sorted(results, key=lambda q: q.arrival_date, reverse=True),
                       next_offset=end if more and rows else None,
                       scope="Latest per market, commodity, variety and grade within this page. Compare dates across pages.")
    except (AttributeError, TypeError, ValueError, KeyError):
        raise HTTPException(502, "Unrecognized market response") from None
