from __future__ import annotations

import secrets
from typing import Any

import bcrypt
from starlette.requests import Request


def verify_password(plain: str, password_hash: str) -> bool:
    return bcrypt.checkpw(
        plain.encode("utf-8"),
        password_hash.encode("utf-8"),
    )


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def is_authenticated(request: Request) -> bool:
    return bool(request.session.get("admin_user"))


def require_auth(request: Request) -> None:
    if not is_authenticated(request):
        from fastapi.responses import RedirectResponse

        raise _AuthRedirect(RedirectResponse(url="/login", status_code=303))


class _AuthRedirect(Exception):
    def __init__(self, response: Any) -> None:
        self.response = response


def ensure_csrf_token(request: Request) -> str:
    token = request.session.get("csrf_token")
    if not token:
        token = secrets.token_urlsafe(32)
        request.session["csrf_token"] = token
    return token


def validate_csrf(request: Request, token: str | None) -> None:
    expected = request.session.get("csrf_token")
    if not expected or not token or not secrets.compare_digest(expected, token):
        raise ValueError("Invalid CSRF token")
