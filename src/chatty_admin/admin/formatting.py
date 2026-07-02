from __future__ import annotations

from datetime import date, datetime


def format_dt(value: datetime | date | str | None, *, date_only: bool = False) -> str:
    if value is None:
        return "—"
    if isinstance(value, str):
        try:
            if len(value) >= 10 and value[4] == "-" and "T" not in value and " " not in value:
                parsed = date.fromisoformat(value[:10])
                return parsed.strftime("%b %d, %Y")
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            if date_only:
                return parsed.strftime("%b %d, %Y")
            return parsed.strftime("%b %d, %Y %H:%M UTC")
        except ValueError:
            return value
    if date_only or (isinstance(value, date) and not isinstance(value, datetime)):
        return value.strftime("%b %d, %Y")
    if isinstance(value, datetime):
        return value.strftime("%b %d, %Y %H:%M UTC")
    return str(value)
