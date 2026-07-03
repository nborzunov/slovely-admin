from __future__ import annotations

import pytest

from chatty_admin.config import Settings


def test_railway_rejects_localhost_rest_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RAILWAY_ENVIRONMENT", "production")
    monkeypatch.setenv("ADMIN_USERNAME", "admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "secret")
    monkeypatch.setenv("ADMIN_SESSION_SECRET", "session-secret")
    monkeypatch.setenv("CHATTY_REST_URL", "http://localhost:8080")
    monkeypatch.setenv("CHATTY_REST_API_TOKEN", "api-token")
    with pytest.raises(ValueError, match="CHATTY_REST_URL"):
        Settings.from_env()


def test_scheme_optional_for_railway_internal(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ADMIN_USERNAME", "admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "secret")
    monkeypatch.setenv("ADMIN_SESSION_SECRET", "session-secret")
    monkeypatch.setenv("CHATTY_REST_URL", "chatty-rest.railway.internal")
    monkeypatch.setenv("CHATTY_REST_API_TOKEN", "api-token")
    settings = Settings.from_env()
    assert settings.chatty_rest_url == "http://chatty-rest.railway.internal:8080"
