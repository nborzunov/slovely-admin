from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse, urlunparse

from dotenv import load_dotenv


def _env_str(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def _is_railway() -> bool:
    return bool(os.getenv("RAILWAY_ENVIRONMENT") or os.getenv("RAILWAY_PROJECT_ID"))


def _resolve_rest_url(raw: str) -> str:
    url = raw.strip().rstrip("/")
    if not url:
        raise ValueError("CHATTY_REST_URL is required")
    if "://" not in url:
        url = f"http://{url}"
    if _is_railway() and ("localhost" in url or "127.0.0.1" in url):
        raise ValueError(
            "CHATTY_REST_URL must point at the chatty-rest Railway service "
            "(not localhost). Use the private URL "
            "(http://<rest-service>.railway.internal:8080) or the public https URL."
        )
    parsed = urlparse(url)
    if (
        parsed.hostname
        and parsed.hostname.endswith(".railway.internal")
        and parsed.port is None
    ):
        url = urlunparse(parsed._replace(netloc=f"{parsed.hostname}:8080"))
    return url


def _env_int(name: str, default: int) -> int:
    value = os.getenv(name)
    return int(value.strip()) if value is not None else default


def _env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _normalize_password_hash(value: str) -> str:
    return value.strip().strip('"').strip("'")


def _project_root() -> Path:
    return Path(__file__).resolve().parents[2]


def _load_env_file() -> None:
    for env_path in (_project_root() / ".env", Path("/app/.env"), Path.cwd() / ".env"):
        if env_path.is_file():
            load_dotenv(env_path)
            return
    load_dotenv()


@dataclass(frozen=True)
class Settings:
    admin_username: str
    admin_password_hash: str
    admin_session_secret: str
    chatty_rest_url: str
    chatty_rest_api_token: str
    admin_session_https_only: bool
    port: int

    @classmethod
    def from_env(cls) -> Settings:
        _load_env_file()
        admin_username = _env_str("ADMIN_USERNAME")
        admin_password_plain = _env_str("ADMIN_PASSWORD")
        admin_password_hash = _normalize_password_hash(_env_str("ADMIN_PASSWORD_HASH"))
        admin_session_secret = _env_str("ADMIN_SESSION_SECRET")
        rest_url = _resolve_rest_url(
            _env_str("CHATTY_REST_URL", "http://localhost:8080")
        )
        rest_token = _env_str("ADMIN_REST_API_TOKEN") or _env_str("CHATTY_REST_API_TOKEN")
        if not admin_username or not admin_session_secret:
            raise ValueError("ADMIN_USERNAME and ADMIN_SESSION_SECRET are required")
        if not rest_token:
            raise ValueError("ADMIN_REST_API_TOKEN or CHATTY_REST_API_TOKEN is required")
        if admin_password_plain:
            from chatty_admin.admin.auth import hash_password

            admin_password_hash = hash_password(admin_password_plain)
        if not admin_password_hash:
            raise ValueError("ADMIN_PASSWORD_HASH or ADMIN_PASSWORD is required")
        return cls(
            admin_username=admin_username,
            admin_password_hash=admin_password_hash,
            admin_session_secret=admin_session_secret,
            chatty_rest_url=rest_url,
            chatty_rest_api_token=rest_token,
            admin_session_https_only=_env_bool("ADMIN_SESSION_HTTPS_ONLY", _is_railway()),
            port=_env_int("PORT", _env_int("ADMIN_PORT", 8000)),
        )
