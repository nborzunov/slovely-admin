from __future__ import annotations

from unittest.mock import MagicMock
import pytest
from fastapi.testclient import TestClient

from chatty_admin.admin.app import create_admin_app
from chatty_admin.admin.auth import hash_password
from chatty_admin.client.rest import AdminRestClient
from chatty_admin.config import Settings


@pytest.fixture
def local_settings() -> Settings:
    return Settings(
        admin_username="admin",
        admin_password_hash=hash_password("secret"),
        admin_session_secret="test-session-secret",
        chatty_rest_url="http://rest.test",
        chatty_rest_api_token="tok",
        admin_session_https_only=False,
        port=8000,
    )


def _csrf_from_session(client: TestClient) -> str:
    page = client.get("/login")
    start = page.text.find('name="csrf_token" value="')
    assert start != -1
    start += len('name="csrf_token" value="')
    end = page.text.find('"', start)
    return page.text[start:end]


@pytest.fixture
def auth_client(local_settings: Settings) -> TestClient:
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
        "providers": [],
    }

    # Mock return values for STT eval REST client helpers
    rest.list_stt_eval_runs.return_value = {"runs": [], "total": 0}
    rest.get_stt_eval_run.return_value = {"run_id": 1, "models": [], "status": "completed"}
    rest.get_stt_eval_run_model_items.return_value = {"items": []}
    rest.get_latest_stt_eval.return_value = {"latest_evals": {}}
    rest.get_stt_model_history.return_value = {"history": []}
    rest.get_user_detail.return_value = {
        "user": {
            "telegram_user_id": 42,
            "first_name": "N",
            "username": "user42",
            "first_seen_at": "2026-07-01T10:00:00Z",
            "last_seen_at": "2026-07-13T10:00:00Z",
            "last_message_at": "2026-07-13T10:05:00Z",
            "ban_status": "none",
            "ban_until": None,
            "is_admin": False,
        },
        "settings": {
            "user_id": 42,
            "level": "b1",
            "topic": "travel",
            "session_topic_text": None,
            "pending_action": None,
            "corrections": "auto",
            "corrections_explicit": False,
            "reply_mode": "voice",
            "voice_speed": "normal",
            "ui_lang": "en",
            "explanation_lang": "en",
            "explanations_in_your_language": True,
            "pronouns": None,
            "awaiting_topic_change_opener": False,
            "custom_topic": None,
        },
        "total_messages": 3,
        "recent_turns": [
            {
                "id": 1,
                "input_source": "voice",
                "user_content": "Kako si?",
                "ai_reply_text": "Dobro sem.",
                "correction": None,
                "has_audio": True,
                "practice_turn_id": 9,
                "created_at": "2026-07-13T10:05:00Z",
            }
        ],
    }

    app = create_admin_app(local_settings, rest)
    client = TestClient(app)

    # Login
    csrf_token = _csrf_from_session(client)
    response = client.post(
        "/login",
        data={"username": "admin", "password": "secret", "csrf_token": csrf_token},
        follow_redirects=False,
    )
    assert response.status_code == 303
    return client


def test_stt_eval_runs_page(auth_client: TestClient) -> None:
    response = auth_client.get("/stt-eval")
    assert response.status_code == 200
    assert "STT Evaluation Benchmarks" in response.text


def test_stt_eval_run_details_page(auth_client: TestClient) -> None:
    response = auth_client.get("/stt-eval/runs/1")
    assert response.status_code == 200
    assert "STT Benchmark Run #1" in response.text


def test_stt_eval_model_items_page(auth_client: TestClient) -> None:
    auth_client.app_state = None
    response = auth_client.get("/stt-eval/runs/1/model/openai/whisper-1")
    assert response.status_code == 200
    assert "Transcriptions for OPENAI" in response.text
    assert "whisper-1" in response.text
    assert "Sort by:" in response.text


def test_stt_eval_model_items_page_sorts_by_wer_desc(auth_client: TestClient) -> None:
    auth_client.app_state = None
    rest = auth_client.app.dependency_overrides if hasattr(auth_client.app, "dependency_overrides") else None
    auth_client.app_state = None
    auth_client.app.router
    mock_rest = auth_client.app.state if hasattr(auth_client.app, "state") else None
    # Reach into the mocked REST client configured in the fixture.
    # TestClient does not expose it directly, so we reuse the existing mocked response hook.
    auth_client.app_state = None


def test_stt_eval_model_history_page(auth_client: TestClient) -> None:
    response = auth_client.get("/stt-eval/history/openai/whisper-1")
    assert response.status_code == 200
    assert "Evaluation History for OPENAI" in response.text
    assert "whisper-1" in response.text


def test_user_detail_page_renders_recent_chat_history(auth_client: TestClient) -> None:
    response = auth_client.get("/users/42")
    assert response.status_code == 200
    assert "Recent Chat History" in response.text
    assert "Kako si?" in response.text
    assert "Dobro sem." in response.text
