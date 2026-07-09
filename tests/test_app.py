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
        admin_session_https_only=False,
        port=8000,
    )


@pytest.fixture
def admin_client(admin_settings: Settings) -> TestClient:
    rest = MagicMock(spec=AdminRestClient)
    rest.get_dashboard.return_value = {
        "dau": 0,
        "wau": 0,
        "mau": 0,
        "total_users": 0,
        "new_users_7d": 0,
        "messages_today": 0,
        "usage_mix": {},
        "retention": [],
        "product_metrics": {
            "activation_funnel": {},
            "practice_outcomes": [],
            "learning_loop": {},
            "billable_turns": 0,
            "successful_practice_turns": 0,
        },
        "bot_private": False,
        "settings_distributions": {},
    }
    rest.get_costs.return_value = {
        "days": 30,
        "period_start": "2026-07-01T00:00:00Z",
        "period_end": "2026-07-07T00:00:00Z",
        "active_users": 2,
        "billable_users": 1,
        "billable_turns": 4,
        "successful_practice_turns": 3,
        "currency_totals": {"USD": 12.5},
        "averages": {
            "USD": {
                "per_active_user": 6.25,
                "per_billable_user": 12.5,
                "per_billable_turn": 3.125,
                "per_successful_practice_turn": 4.1667,
            }
        },
        "providers": [
            {
                "provider": "openai",
                "label": "OpenAI",
                "status": "ok",
                "source": "OpenAI organization costs API",
                "currency_totals": {"USD": 12.5},
                "message": "",
                "fetched_at": "2026-07-07T00:00:00Z",
            }
        ],
    }
    rest.list_analytics_events.return_value = {"events": [], "total": 0}
    rest.list_feature_flags.return_value = []
    rest.list_experiments.return_value = []
    rest.experiment_report.return_value = []
    rest.list_audit_log.return_value = {"entries": [], "total": 0}
    rest.list_integration_errors.return_value = {
        "errors": [],
        "total": 0,
        "step_totals": [],
        "grouped_stats": [],
        "fallback_warnings": [],
        "architecture_health": {},
    }
    rest.get_runtime.return_value = MagicMock()
    rest.get_config.return_value = {}
    rest.get_config_metadata.return_value = []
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


def test_operator_console_pages_render(admin_client: TestClient) -> None:
    _login(admin_client)
    for path, label in (
        ("/analytics", "Analytics"),
        ("/costs", "Costs"),
        ("/events", "Events"),
        ("/features", "Feature Flags"),
        ("/experiments", "Experiments"),
        ("/audit", "Audit Log"),
        ("/ops-health", "Operational Health"),
    ):
        response = admin_client.get(path)
        assert response.status_code == 200
        assert label in response.text
    dashboard = admin_client.get("/")
    assert "Learning funnel" in dashboard.text
    assert "Practice outcomes" in dashboard.text
    analytics = admin_client.get("/analytics")
    assert "Activation Funnel" in analytics.text
    costs = admin_client.get("/costs")
    assert "Per successful turn" in costs.text
    health = admin_client.get("/ops-health")
    assert "Provider p95" in health.text


def test_admin_filters_render_as_selects(admin_client: TestClient) -> None:
    _login(admin_client)

    events = admin_client.get("/events")
    assert events.status_code == 200
    assert '<select name="event_name">' in events.text
    assert '<option value="provider.fallback"' in events.text
    assert '<select name="source_service">' in events.text

    audit = admin_client.get("/audit")
    assert audit.status_code == 200
    assert '<select name="target_type">' in audit.text
    assert '<option value="feature_flag"' in audit.text
    assert '<select name="action">' in audit.text


def _login(client: TestClient) -> None:
    response = client.post(
        "/login",
        data={
            "username": "admin",
            "password": "secret",
            "csrf_token": _csrf_from_session(client),
        },
        follow_redirects=False,
    )
    assert response.status_code == 303
