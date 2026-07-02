from __future__ import annotations

from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from chatty_admin.admin.app import create_admin_app
from chatty_admin.admin.auth import hash_password
from chatty_admin.client.rest import AdminRestClient
from chatty_admin.config import Settings


@pytest.fixture
def admin_settings() -> Settings:
    return Settings(
        admin_username="admin",
        admin_password_hash=hash_password("secret"),
        admin_session_secret="test-session-secret",
        chatty_rest_url="http://rest.test",
        chatty_rest_api_token="tok",
        port=8000,
    )


@pytest.fixture
def admin_client(admin_settings: Settings) -> TestClient:
    rest = MagicMock(spec=AdminRestClient)
    rest.get_dashboard.return_value = {
        "dau": 0,
        "wau": 0,
        "mau": 0,
        "settings_distributions": {},
    }
    return TestClient(create_admin_app(admin_settings, rest))


def test_health(admin_client: TestClient) -> None:
    response = admin_client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_login_redirects_to_dashboard(admin_client: TestClient) -> None:
    login_page = admin_client.get("/login")
    assert login_page.status_code == 200
    csrf = login_page.cookies.get("session")
    assert csrf is not None or "csrf_token" in login_page.text

    response = admin_client.post(
        "/login",
        data={
            "username": "admin",
            "password": "secret",
            "csrf_token": _csrf_from_session(admin_client),
        },
        follow_redirects=False,
    )
    assert response.status_code == 303
    assert response.headers["location"] == "/"


def _csrf_from_session(client: TestClient) -> str:
    page = client.get("/login")
    start = page.text.find('name="csrf_token" value="')
    assert start != -1
    start += len('name="csrf_token" value="')
    end = page.text.find('"', start)
    return page.text[start:end]


def test_protected_route_redirects_without_session(admin_client: TestClient) -> None:
    response = admin_client.get("/", follow_redirects=False)
    assert response.status_code == 303
    assert response.headers["location"] == "/login"
