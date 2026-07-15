from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx

from chatty_admin.config import Settings
from chatty_admin.admin.constants import SETTINGS_DISTRIBUTION_COLUMNS


@dataclass
class RuntimeView:
    bot_private: bool
    maintenance_message: str
    rate_limit_short_count: int
    rate_limit_short_hours: float
    rate_limit_long_count: int
    rate_limit_long_days: float
    llm_provider: str
    openai_correction_model: str
    openai_conversation_model: str
    gemini_correction_model: str
    gemini_conversation_model: str
    correction_temperature: float
    conversation_temperature: float
    history_limit: int
    stt_provider: str
    stt_model: str
    stt_prompt: str
    tts_provider: str
    tts_model: str
    tts_voice: str
    admin_telegram_ids: frozenset[int]

    @classmethod
    def from_api(cls, data: dict[str, Any]) -> RuntimeView:
        raw_ids = data.get("admin_telegram_ids", "")
        ids = (
            frozenset(int(x.strip()) for x in str(raw_ids).split(",") if x.strip())
            if raw_ids
            else frozenset()
        )
        return cls(
            bot_private=data["bot_private"],
            maintenance_message=data["maintenance_message"],
            rate_limit_short_count=data["rate_limit_short_count"],
            rate_limit_short_hours=data["rate_limit_short_hours"],
            rate_limit_long_count=data["rate_limit_long_count"],
            rate_limit_long_days=data["rate_limit_long_days"],
            llm_provider=data["llm_provider"],
            openai_correction_model=data["openai_correction_model"],
            openai_conversation_model=data["openai_conversation_model"],
            gemini_correction_model=data["gemini_correction_model"],
            gemini_conversation_model=data["gemini_conversation_model"],
            correction_temperature=data["correction_temperature"],
            conversation_temperature=data["conversation_temperature"],
            history_limit=data["history_limit"],
            stt_provider=data["stt_provider"],
            stt_model=data["stt_model"],
            stt_prompt=data["stt_prompt"],
            tts_provider=data["tts_provider"],
            tts_model=data["tts_model"],
            tts_voice=data["tts_voice"],
            admin_telegram_ids=ids,
        )


class AdminRestClient:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._settings.chatty_rest_api_token}"}

    def _get(self, path: str, **params: Any) -> Any:
        with httpx.Client(timeout=60.0) as client:
            r = client.get(
                f"{self._settings.chatty_rest_url}{path}",
                headers=self._headers(),
                params=params,
            )
            r.raise_for_status()
            return r.json()

    def _post(self, path: str, json: dict | None = None) -> Any:
        with httpx.Client(timeout=60.0) as client:
            r = client.post(
                f"{self._settings.chatty_rest_url}{path}",
                headers=self._headers(),
                json=json or {},
            )
            r.raise_for_status()
            return r.json() if r.content else None

    def _put(self, path: str, json: dict) -> Any:
        with httpx.Client(timeout=60.0) as client:
            r = client.put(
                f"{self._settings.chatty_rest_url}{path}",
                headers=self._headers(),
                json=json,
            )
            r.raise_for_status()
            return r.json()

    def get_runtime(self) -> RuntimeView:
        return RuntimeView.from_api(self._get("/v1/admin/runtime"))

    def get_dashboard(self) -> dict[str, Any]:
        return self._get("/v1/admin/dashboard")

    def get_costs(self, *, days: int) -> dict[str, Any]:
        return self._get("/v1/admin/costs", days=days)

    def list_users(
        self, *, search: str, sort: str, order: str, page: int, limit: int = 50
    ) -> tuple[list[Any], int]:
        data = self._get(
            "/v1/admin/users",
            search=search,
            sort=sort,
            order=order,
            page=page,
            limit=limit,
        )
        return data["users"], data["total"]

    def get_user_detail(self, user_id: int) -> dict[str, Any]:
        return self._get(f"/v1/admin/users/{user_id}")

    def ban_user(self, user_id: int, ban_type: str, ban_hours: int = 24) -> None:
        self._post(
            f"/v1/admin/users/{user_id}/ban",
            json={"ban_type": ban_type, "ban_hours": ban_hours},
        )

    def unban_user(self, user_id: int) -> None:
        self._post(f"/v1/admin/users/{user_id}/unban")

    def get_config(self) -> dict[str, str]:
        return self._get("/v1/config")

    def get_config_metadata(self) -> list[dict[str, Any]]:
        return self._get("/v1/config/metadata")["items"]

    def put_config(self, values: dict[str, str]) -> None:
        self._put("/v1/config", {"values": values})

    def list_analytics_events(
        self,
        *,
        days: int,
        event_name: str = "",
        user_id: int | None = None,
        feature_key: str = "",
        experiment_key: str = "",
        variant_key: str = "",
        source_service: str = "",
        page: int,
        limit: int = 50,
    ) -> dict[str, Any]:
        params: dict[str, Any] = {
            "days": days,
            "event_name": event_name,
            "feature_key": feature_key,
            "experiment_key": experiment_key,
            "variant_key": variant_key,
            "source_service": source_service,
            "page": page,
            "limit": limit,
        }
        if user_id is not None:
            params["user_id"] = user_id
        return self._get("/v1/admin/analytics/events", **params)

    def list_feature_flags(self) -> list[dict[str, Any]]:
        return self._get("/v1/admin/feature-flags")["flags"]

    def put_feature_flag(self, key: str, values: dict[str, Any]) -> dict[str, Any]:
        return self._put(f"/v1/admin/feature-flags/{key}", values)

    def archive_feature_flag(self, key: str) -> None:
        self._post(f"/v1/admin/feature-flags/{key}/archive")

    def list_feature_overrides(self, key: str) -> list[dict[str, Any]]:
        return self._get(f"/v1/admin/feature-flags/{key}/overrides")["overrides"]

    def put_feature_override(self, key: str, values: dict[str, Any]) -> dict[str, Any]:
        return self._put(f"/v1/admin/feature-flags/{key}/overrides", values)

    def list_experiments(self) -> list[dict[str, Any]]:
        return self._get("/v1/admin/experiments")["experiments"]

    def put_experiment(self, key: str, values: dict[str, Any]) -> dict[str, Any]:
        return self._put(f"/v1/admin/experiments/{key}", values)

    def list_experiment_variants(self, key: str) -> list[dict[str, Any]]:
        return self._get(f"/v1/admin/experiments/{key}/variants")["variants"]

    def put_experiment_variant(
        self, experiment_key: str, variant_key: str, values: dict[str, Any]
    ) -> dict[str, Any]:
        return self._put(
            f"/v1/admin/experiments/{experiment_key}/variants/{variant_key}",
            values,
        )

    def experiment_report(self, key: str, *, days: int) -> list[dict[str, Any]]:
        return self._get(f"/v1/admin/experiments/{key}/report", days=days)["variants"]

    def list_audit_log(
        self,
        *,
        days: int,
        target_type: str = "",
        target_key: str = "",
        action: str = "",
        page: int,
        limit: int = 50,
    ) -> dict[str, Any]:
        return self._get(
            "/v1/admin/audit-log",
            days=days,
            target_type=target_type,
            target_key=target_key,
            action=action,
            page=page,
            limit=limit,
        )

    def list_stt_reports(
        self, *, status: str | None, page: int, limit: int = 50
    ) -> tuple[list[Any], int]:
        params: dict[str, Any] = {"page": page, "limit": limit}
        if status:
            params["status"] = status
        data = self._get("/v1/admin/stt-reports", **params)
        return data["reports"], data["total"]

    def mark_stt_report_processed(self, report_id: int) -> None:
        self._post(f"/v1/admin/stt-reports/{report_id}/process")

    def list_integration_errors(
        self, *, days: int, step: str | None, page: int, limit: int = 50
    ) -> dict[str, Any]:
        params: dict[str, Any] = {"days": days, "page": page, "limit": limit}
        if step:
            params["step"] = step
        return self._get("/v1/admin/integration-errors", **params)

    def settings_distribution(self, key: str) -> list[dict]:
        dash = self.get_dashboard()
        return dash["settings_distributions"].get(key, [])

    def trigger_stt_eval(self, models: list[dict]) -> dict[str, Any]:
        return self._post("/v1/admin/stt-eval/run", json={"models": models})

    def list_stt_eval_runs(self, page: int, limit: int = 50) -> dict[str, Any]:
        return self._get("/v1/admin/stt-eval/runs", page=page, limit=limit)

    def get_stt_eval_run(self, run_id: int) -> dict[str, Any]:
        return self._get(f"/v1/admin/stt-eval/runs/{run_id}")

    def get_stt_eval_run_model_items(self, run_id: int, provider: str, model: str) -> dict[str, Any]:
        # Since model might have slashes (e.g. gpt-4o-mini), FastAPI endpoint has path parameter
        return self._get(f"/v1/admin/stt-eval/runs/{run_id}/model/{provider}/{model}")

    def retest_stt_eval_item(self, item_id: int) -> dict[str, Any]:
        return self._post(f"/v1/admin/stt-eval/items/{item_id}/retest")

    def get_latest_stt_eval(self) -> dict[str, Any]:
        return self._get("/v1/admin/stt-eval/latest")

    def get_stt_model_history(self, provider: str, model: str) -> dict[str, Any]:
        return self._get(f"/v1/admin/stt-eval/history/{provider}/{model}")

    def get_gemini_models(self) -> dict[str, Any]:
        return self._get("/v1/admin/stt-eval/gemini-models")

    def get_phrases_of_the_day(self) -> dict[str, Any]:
        return self._get("/v1/admin/phrase-of-the-day")

    def trigger_phrase_of_the_day(self) -> dict[str, Any]:
        return self._post("/v1/admin/phrase-of-the-day/trigger")

    @property
    def distribution_columns(self) -> dict[str, str]:
        return SETTINGS_DISTRIBUTION_COLUMNS
