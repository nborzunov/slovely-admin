from __future__ import annotations

import json
from pathlib import Path

from fastapi import FastAPI, Form, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.middleware.sessions import SessionMiddleware

from chatty_admin.admin.auth import (
    _AuthRedirect,
    ensure_csrf_token,
    is_authenticated,
    validate_csrf,
    verify_password,
)
from chatty_admin.admin.constants import (
    AUDIT_ACTIONS,
    AUDIT_TARGET_TYPES,
    EVENT_FILTER_OPTIONS,
    GEMINI_MODELS,
    LLM_PROVIDERS,
    OPENAI_MODELS,
    SOURCE_SERVICE_OPTIONS,
    SETTINGS_DISTRIBUTION_COLUMNS,
    STT_OPENAI_MODELS,
    STT_PROVIDERS,
    TTS_MODELS,
    TTS_PROVIDERS,
    TTS_VOICES,
)
from chatty_admin.admin.formatting import format_dt
from chatty_admin.client.rest import AdminRestClient
from chatty_admin.config import Settings

_TEMPLATES_DIR = Path(__file__).parent / "templates"


def _extract_stt_item_language_metadata(item: dict) -> dict:
    raw = item.get("raw_response")
    language_code = None
    language_probability = None
    avg_word_logprob = None
    stages: list[dict] = []
    payload = _decode_stt_payload(raw)
    selected_payload = payload
    elevenlabs_payload = None
    elevenlabs_analysis = None
    if isinstance(payload, dict):
        stages = _extract_stt_stages(payload)
        selected_payload = _extract_selected_stage_payload(payload) or payload
        elevenlabs_payload = _extract_stage_payload(payload, "elevenlabs")
        elevenlabs_analysis = _extract_stage_analysis(payload, "elevenlabs")
    metadata_payload = selected_payload if isinstance(selected_payload, dict) else None
    if isinstance(metadata_payload, dict):
        language_code = metadata_payload.get("language_code")
        language_probability = metadata_payload.get("language_probability")
        words = metadata_payload.get("words")
        if isinstance(words, list):
            word_logprobs = [
                float(part["logprob"])
                for part in words
                if isinstance(part, dict)
                and part.get("type") == "word"
                and isinstance(part.get("logprob"), (int, float))
            ]
            if word_logprobs:
                avg_word_logprob = sum(word_logprobs) / len(word_logprobs)
    if language_code is None and isinstance(elevenlabs_payload, dict):
        language_code = elevenlabs_payload.get("language_code")
    if language_probability is None and isinstance(elevenlabs_payload, dict):
        language_probability = elevenlabs_payload.get("language_probability")
    if avg_word_logprob is None:
        if isinstance(elevenlabs_analysis, dict) and isinstance(elevenlabs_analysis.get("avg_logprob"), (int, float)):
            avg_word_logprob = float(elevenlabs_analysis["avg_logprob"])
        elif isinstance(elevenlabs_payload, dict):
            words = elevenlabs_payload.get("words")
            if isinstance(words, list):
                word_logprobs = [
                    float(part["logprob"])
                    for part in words
                    if isinstance(part, dict)
                    and part.get("type") == "word"
                    and isinstance(part.get("logprob"), (int, float))
                ]
                if word_logprobs:
                    avg_word_logprob = sum(word_logprobs) / len(word_logprobs)
    return {
        **item,
        "language_code": language_code,
        "language_probability": language_probability,
        "avg_word_logprob": avg_word_logprob,
        "stages": stages,
    }


def _sort_stt_items(items: list[dict], sort_by: str, sort_dir: str) -> list[dict]:
    allowed_sorts = {"audio", "correctness", "wer", "cer", "latency", "avg_logprob"}
    if sort_by not in allowed_sorts:
        sort_by = "audio"
    reverse = sort_dir == "desc"

    def _num_value(value: object, *, default: float) -> float:
        if isinstance(value, (int, float)):
            return float(value)
        return default

    def _correctness_key(item: dict) -> tuple[float, float, float, float, str]:
        success_rank = 0.0 if item.get("status") == "success" else 1.0
        wer = _num_value(item.get("wer"), default=999.0)
        cer = _num_value(item.get("cer"), default=999.0)
        semantic = -_num_value(item.get("semantic_score"), default=-1.0)
        audio_file = str(item.get("audio_file") or "")
        return (success_rank, wer, cer, semantic, audio_file)

    if sort_by == "correctness":
        return sorted(items, key=_correctness_key, reverse=reverse)
    if sort_by == "wer":
        return sorted(
            items,
            key=lambda item: (_num_value(item.get("wer"), default=999.0), str(item.get("audio_file") or "")),
            reverse=reverse,
        )
    if sort_by == "cer":
        return sorted(
            items,
            key=lambda item: (_num_value(item.get("cer"), default=999.0), str(item.get("audio_file") or "")),
            reverse=reverse,
        )
    if sort_by == "latency":
        return sorted(
            items,
            key=lambda item: (_num_value(item.get("latency_ms"), default=999999.0), str(item.get("audio_file") or "")),
            reverse=reverse,
        )
    if sort_by == "avg_logprob":
        return sorted(
            items,
            key=lambda item: (_num_value(item.get("avg_word_logprob"), default=-999999.0), str(item.get("audio_file") or "")),
            reverse=reverse,
        )
    return sorted(items, key=lambda item: str(item.get("audio_file") or ""), reverse=reverse)


def _decode_stt_payload(raw: object) -> dict | None:
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            payload = json.loads(raw)
        except Exception:  # noqa: BLE001
            return None
        return payload if isinstance(payload, dict) else None
    return None


def _extract_selected_stage_payload(payload: dict) -> dict | None:
    stages = payload.get("stages")
    if not isinstance(stages, list):
        return None
    selected_stage_name = payload.get("selected_stage")
    for stage in stages:
        if not isinstance(stage, dict):
            continue
        if stage.get("name") == selected_stage_name or stage.get("selected") is True:
            raw = stage.get("raw_response")
            return raw if isinstance(raw, dict) else None
    return None


def _extract_stage_payload(payload: dict, stage_name: str) -> dict | None:
    stages = payload.get("stages")
    if not isinstance(stages, list):
        return None
    for stage in stages:
        if not isinstance(stage, dict) or stage.get("name") != stage_name:
            continue
        raw = stage.get("raw_response")
        return raw if isinstance(raw, dict) else None
    return None


def _extract_stage_analysis(payload: dict, stage_name: str) -> dict | None:
    stages = payload.get("stages")
    if not isinstance(stages, list):
        return None
    for stage in stages:
        if not isinstance(stage, dict) or stage.get("name") != stage_name:
            continue
        analysis = stage.get("analysis")
        return analysis if isinstance(analysis, dict) else None
    return None


def _extract_stt_stages(payload: dict) -> list[dict]:
    stages = payload.get("stages")
    if not isinstance(stages, list):
        return []
    extracted: list[dict] = []
    for stage in stages:
        if not isinstance(stage, dict):
            continue
        analysis = stage.get("analysis")
        if not isinstance(analysis, dict):
            analysis = None
        extracted.append(
            {
                "name": stage.get("name"),
                "provider": stage.get("provider"),
                "model": stage.get("model"),
                "status": stage.get("status"),
                "selected": bool(stage.get("selected")),
                "text": stage.get("text"),
                "latency_ms": stage.get("latency_ms"),
                "error_message": stage.get("error_message"),
                "analysis": analysis,
                "raw_response": stage.get("raw_response"),
            }
        )
    return extracted


def create_admin_app(
    settings: Settings,
    rest: AdminRestClient,
) -> FastAPI:
    app = FastAPI(title="Chatty Admin")
    app.state.disable_external_assets = False
    app.add_middleware(
        SessionMiddleware,
        secret_key=settings.admin_session_secret,
        https_only=settings.admin_session_https_only,
    )
    templates = Jinja2Templates(directory=str(_TEMPLATES_DIR))
    templates.env.filters["format_dt"] = format_dt
    templates.env.filters["tojson"] = json.dumps

    @app.exception_handler(_AuthRedirect)
    async def auth_redirect_handler(_request: Request, exc: _AuthRedirect):
        return exc.response

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/login", response_class=HTMLResponse)
    async def login_page(request: Request) -> HTMLResponse:
        if is_authenticated(request):
            return RedirectResponse(url="/", status_code=303)  # type: ignore[return-value]
        return templates.TemplateResponse(
            request,
            "login.html",
            {"csrf_token": ensure_csrf_token(request), "error": None},
        )

    @app.post("/login")
    async def login_submit(
        request: Request,
        username: str = Form(...),
        password: str = Form(...),
        csrf_token: str = Form(...),
    ):
        validate_csrf(request, csrf_token)
        if username != settings.admin_username or not verify_password(
            password, settings.admin_password_hash
        ):
            return templates.TemplateResponse(
                request,
                "login.html",
                {
                    "csrf_token": ensure_csrf_token(request),
                    "error": "Invalid username or password",
                },
                status_code=401,
            )
        request.session["admin_user"] = username
        return RedirectResponse(url="/", status_code=303)

    @app.post("/logout")
    async def logout(request: Request, csrf_token: str = Form(...)):
        validate_csrf(request, csrf_token)
        request.session.clear()
        return RedirectResponse(url="/login", status_code=303)

    @app.get("/", response_class=HTMLResponse)
    async def dashboard(request: Request) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        dash = rest.get_dashboard()
        settings_distributions = {
            key: {
                "title": SETTINGS_DISTRIBUTION_COLUMNS[key],
                "rows": dash["settings_distributions"].get(key, []),
                "max_count": max(
                    [row["count"] for row in dash["settings_distributions"].get(key, [])]
                    or [0]
                ),
            }
            for key in SETTINGS_DISTRIBUTION_COLUMNS
        }
        mix = dash["usage_mix"]
        return templates.TemplateResponse(
            request,
            "dashboard.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "dau": dash["dau"],
                "wau": dash["wau"],
                "mau": dash["mau"],
                "total_users": dash["total_users"],
                "new_users_7d": dash["new_users_7d"],
                "messages_today": dash["messages_today"],
                "settings_distributions": settings_distributions,
                "usage_mix": mix,
                "retention": dash["retention"],
                "product_metrics": dash.get("product_metrics", {}),
                "bot_private": dash["bot_private"],
            },
        )

    @app.get("/analytics", response_class=HTMLResponse)
    async def analytics_page(request: Request, days: int = 7) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        dash = rest.get_dashboard()
        events = rest.list_analytics_events(days=days, page=1, limit=10)
        exposures = rest.list_analytics_events(
            days=days,
            event_name="feature.exposed",
            page=1,
            limit=10,
        )
        message_events = rest.list_analytics_events(
            days=days,
            event_name="message.sent",
            page=1,
            limit=10,
        )
        funnel_rate = (
            round(message_events["total"] / exposures["total"], 3)
            if exposures["total"]
            else 0
        )
        return templates.TemplateResponse(
            request,
            "analytics.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "days": days,
                "dash": dash,
                "events": events["events"],
                "exposures": exposures["events"],
                "exposure_total": exposures["total"],
                "message_event_total": message_events["total"],
                "funnel_rate": funnel_rate,
                "product_metrics": dash.get("product_metrics", {}),
            },
        )

    @app.get("/costs", response_class=HTMLResponse)
    async def costs_page(request: Request, days: int = 30) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        days = max(1, min(days, 365))
        report = rest.get_costs(days=days)
        return templates.TemplateResponse(
            request,
            "costs.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "days": days,
                "report": report,
            },
        )

    @app.get("/events", response_class=HTMLResponse)
    async def events_page(
        request: Request,
        days: int = 7,
        event_name: str = "",
        user_id: str = "",
        feature_key: str = "",
        experiment_key: str = "",
        variant_key: str = "",
        source_service: str = "",
        page: int = 1,
    ) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        parsed_user = int(user_id) if user_id.strip().isdigit() else None
        limit = 50
        data = rest.list_analytics_events(
            days=days,
            event_name=event_name,
            user_id=parsed_user,
            feature_key=feature_key,
            experiment_key=experiment_key,
            variant_key=variant_key,
            source_service=source_service,
            page=page,
            limit=limit,
        )
        flags = rest.list_feature_flags()
        experiments = rest.list_experiments()
        return templates.TemplateResponse(
            request,
            "events.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "days": days,
                "event_name": event_name,
                "user_id": user_id,
                "feature_key": feature_key,
                "experiment_key": experiment_key,
                "variant_key": variant_key,
                "source_service": source_service,
                "event_options": EVENT_FILTER_OPTIONS,
                "source_options": SOURCE_SERVICE_OPTIONS,
                "feature_options": [flag["key"] for flag in flags],
                "experiment_options": [experiment["key"] for experiment in experiments],
                "events": data["events"],
                "total": data["total"],
                "page": page,
                "pages": max(1, (data["total"] + limit - 1) // limit),
            },
        )

    @app.get("/features", response_class=HTMLResponse)
    async def features_page(request: Request, detail: str = "") -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        overrides = rest.list_feature_overrides(detail) if detail else []
        audit = (
            rest.list_audit_log(
                days=30,
                target_type="feature_flag",
                target_key=detail,
                page=1,
                limit=10,
            )["entries"]
            if detail
            else []
        )
        return templates.TemplateResponse(
            request,
            "features.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "flags": rest.list_feature_flags(),
                "detail": detail,
                "overrides": overrides,
                "audit_entries": audit,
            },
        )

    @app.post("/features")
    async def feature_save(
        request: Request,
        csrf_token: str = Form(...),
        key: str = Form(...),
        name: str = Form(...),
        description: str = Form(""),
        enabled: str = Form("false"),
        rollout_percentage: float = Form(0),
        default_variant_key: str = Form(""),
        owner: str = Form("product"),
        assignment_salt: str = Form("default"),
    ):
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)
        validate_csrf(request, csrf_token)
        rest.put_feature_flag(
            key.strip(),
            {
                "name": name.strip() or key.strip(),
                "description": description,
                "enabled": enabled == "true",
                "rollout_percentage": rollout_percentage,
                "default_variant_key": default_variant_key.strip() or None,
                "owner": owner.strip() or "product",
                "assignment_salt": assignment_salt.strip() or "default",
                "targeting_rules": {},
            },
        )
        return RedirectResponse(url="/features", status_code=303)

    @app.post("/features/{feature_key}/archive")
    async def feature_archive(
        request: Request,
        feature_key: str,
        csrf_token: str = Form(...),
    ):
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)
        validate_csrf(request, csrf_token)
        rest.archive_feature_flag(feature_key)
        return RedirectResponse(url="/features", status_code=303)

    @app.post("/features/{feature_key}/overrides")
    async def feature_override_save(
        request: Request,
        feature_key: str,
        csrf_token: str = Form(...),
        user_id: int = Form(...),
        enabled: str = Form("false"),
        variant_key: str = Form(""),
        reason: str = Form(""),
    ):
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)
        validate_csrf(request, csrf_token)
        rest.put_feature_override(
            feature_key,
            {
                "user_id": user_id,
                "enabled": enabled == "true",
                "variant_key": variant_key.strip() or None,
                "reason": reason,
            },
        )
        return RedirectResponse(url=f"/features?detail={feature_key}", status_code=303)

    @app.get("/experiments", response_class=HTMLResponse)
    async def experiments_page(
        request: Request,
        report: str = "",
        days: int = 30,
    ) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        flags = rest.list_feature_flags()
        report_rows = rest.experiment_report(report, days=days) if report else []
        variants = rest.list_experiment_variants(report) if report else []
        audit = (
            rest.list_audit_log(
                days=30,
                target_type="experiment",
                target_key=report,
                page=1,
                limit=10,
            )["entries"]
            if report
            else []
        )
        return templates.TemplateResponse(
            request,
            "experiments.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "experiments": rest.list_experiments(),
                "feature_options": [flag["key"] for flag in flags],
                "event_options": EVENT_FILTER_OPTIONS,
                "report": report,
                "days": days,
                "report_rows": report_rows,
                "variants": variants,
                "audit_entries": audit,
            },
        )

    @app.post("/experiments")
    async def experiment_save(
        request: Request,
        csrf_token: str = Form(...),
        key: str = Form(...),
        feature_key: str = Form(...),
        name: str = Form(...),
        status: str = Form("draft"),
        primary_metric_key: str = Form(...),
        primary_event_name: str = Form(""),
        owner: str = Form("product"),
        assignment_salt: str = Form("default"),
    ):
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)
        validate_csrf(request, csrf_token)
        rest.put_experiment(
            key.strip(),
            {
                "feature_key": feature_key.strip(),
                "name": name.strip() or key.strip(),
                "status": status,
                "primary_metric_key": primary_metric_key.strip(),
                "primary_event_name": primary_event_name.strip() or None,
                "owner": owner.strip() or "product",
                "assignment_salt": assignment_salt.strip() or "default",
                "description": "",
                "eligibility_rules": {},
                "guardrail_metrics": [],
            },
        )
        return RedirectResponse(url="/experiments", status_code=303)

    @app.post("/experiments/{experiment_key}/variants")
    async def experiment_variant_save(
        request: Request,
        experiment_key: str,
        csrf_token: str = Form(...),
        variant_key: str = Form(...),
        name: str = Form(...),
        weight: float = Form(...),
    ):
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)
        validate_csrf(request, csrf_token)
        rest.put_experiment_variant(
            experiment_key,
            variant_key.strip(),
            {
                "name": name.strip() or variant_key.strip(),
                "weight": weight,
                "config": {},
            },
        )
        return RedirectResponse(url=f"/experiments?report={experiment_key}", status_code=303)

    @app.get("/audit", response_class=HTMLResponse)
    async def audit_page(
        request: Request,
        days: int = 30,
        target_type: str = "",
        target_key: str = "",
        action: str = "",
        page: int = 1,
    ) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        limit = 50
        data = rest.list_audit_log(
            days=days,
            target_type=target_type,
            target_key=target_key,
            action=action,
            page=page,
            limit=limit,
        )
        return templates.TemplateResponse(
            request,
            "audit.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "days": days,
                "target_type": target_type,
                "target_key": target_key,
                "action": action,
                "target_type_options": AUDIT_TARGET_TYPES,
                "action_options": AUDIT_ACTIONS,
                "entries": data["entries"],
                "total": data["total"],
                "page": page,
                "pages": max(1, (data["total"] + limit - 1) // limit),
            },
        )

    @app.get("/ops-health", response_class=HTMLResponse)
    async def ops_health_page(request: Request, days: int = 7) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        errors = rest.list_integration_errors(days=days, step=None, page=1, limit=10)
        events = rest.list_analytics_events(
            days=days,
            event_name="provider.call",
            page=1,
            limit=10,
        )
        fallback_events = rest.list_analytics_events(
            days=days,
            event_name="provider.fallback",
            page=1,
            limit=10,
        )
        return templates.TemplateResponse(
            request,
            "ops_health.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "days": days,
                "step_totals": errors["step_totals"],
                "grouped_stats": errors["grouped_stats"],
                "fallback_warnings": errors.get("fallback_warnings", []),
                "provider_events": events["events"],
                "fallback_events": fallback_events["events"],
                "fallback_total": fallback_events["total"],
                "architecture_health": errors.get("architecture_health", {}),
            },
        )

    @app.get("/users", response_class=HTMLResponse)
    async def users_list(
        request: Request,
        search: str = "",
        sort: str = "last_message_at",
        order: str = "desc",
        page: int = 1,
    ) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        limit = 50
        rows, total = rest.list_users(
            search=search, sort=sort, order=order, page=page, limit=limit
        )
        return templates.TemplateResponse(
            request,
            "users.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "users": rows,
                "total": total,
                "search": search,
                "sort": sort,
                "order": order,
                "page": page,
                "pages": max(1, (total + limit - 1) // limit),
            },
        )

    @app.get("/users/{user_id}", response_class=HTMLResponse)
    async def user_detail(request: Request, user_id: int) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        detail = rest.get_user_detail(user_id)
        if detail is None:
            return RedirectResponse(url="/users", status_code=303)  # type: ignore[return-value]
        return templates.TemplateResponse(
            request,
            "user_detail.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "user": detail["user"],
                "settings": detail["settings"],
                "total_messages": detail["total_messages"],
                "recent_turns": detail.get("recent_turns", []),
            },
        )

    @app.post("/users/{user_id}/ban")
    async def ban_user(
        request: Request,
        user_id: int,
        ban_type: str = Form(...),
        ban_hours: int = Form(24),
        csrf_token: str = Form(...),
    ):
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)
        validate_csrf(request, csrf_token)
        if ban_type == "permanent":
            rest.ban_user(user_id, "permanent")
        else:
            rest.ban_user(user_id, "temporary", ban_hours)
        return RedirectResponse(url=f"/users/{user_id}", status_code=303)

    @app.post("/users/{user_id}/unban")
    async def unban_user(
        request: Request, user_id: int, csrf_token: str = Form(...)
    ):
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)
        validate_csrf(request, csrf_token)
        rest.unban_user(user_id)
        return RedirectResponse(url=f"/users/{user_id}", status_code=303)

    @app.get("/settings", response_class=HTMLResponse)
    async def settings_page(request: Request) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        runtime_config = rest.get_runtime()
        return templates.TemplateResponse(
            request,
            "settings.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "config": rest.get_config(),
                "config_metadata": rest.get_config_metadata(),
                "runtime": runtime_config,
                "openai_models": OPENAI_MODELS,
                "gemini_models": GEMINI_MODELS,
                "llm_providers": LLM_PROVIDERS,
                "stt_providers": STT_PROVIDERS,
                "stt_openai_models": STT_OPENAI_MODELS,
                "tts_providers": TTS_PROVIDERS,
                "tts_models": TTS_MODELS,
                "tts_voices": TTS_VOICES,
                "saved": request.query_params.get("saved"),
            },
        )

    @app.post("/settings")
    async def settings_save(
        request: Request,
        csrf_token: str = Form(...),
        bot_private: str = Form("false"),
        maintenance_message: str = Form(...),
        admin_telegram_ids: str = Form(""),
        rate_limit_short_count: int = Form(...),
        rate_limit_short_hours: float = Form(...),
        rate_limit_long_count: int = Form(...),
        rate_limit_long_days: float = Form(...),
        llm_provider: str = Form(...),
        openai_correction_model: str = Form(...),
        openai_conversation_model: str = Form(...),
        gemini_correction_model: str = Form(...),
        gemini_conversation_model: str = Form(...),
        correction_temperature: float = Form(...),
        conversation_temperature: float = Form(...),
        history_limit: int = Form(...),
        stt_provider: str = Form(...),
        stt_model: str = Form(...),
        stt_prompt: str = Form(...),
        tts_provider: str = Form(...),
        tts_model: str = Form(...),
        tts_voice: str = Form(...),
    ):
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)
        validate_csrf(request, csrf_token)
        updates = {
            "bot_private": "true" if bot_private == "true" else "false",
            "maintenance_message": maintenance_message,
            "admin_telegram_ids": admin_telegram_ids.strip(),
            "rate_limit_short_count": str(rate_limit_short_count),
            "rate_limit_short_hours": str(rate_limit_short_hours),
            "rate_limit_long_count": str(rate_limit_long_count),
            "rate_limit_long_days": str(rate_limit_long_days),
            "llm_provider": llm_provider.strip().lower(),
            "openai_correction_model": openai_correction_model.strip(),
            "openai_model": openai_correction_model.strip(),
            "openai_conversation_model": openai_conversation_model.strip(),
            "gemini_correction_model": gemini_correction_model.strip(),
            "gemini_model": gemini_correction_model.strip(),
            "gemini_conversation_model": gemini_conversation_model.strip(),
            "correction_temperature": str(correction_temperature),
            "conversation_temperature": str(conversation_temperature),
            "history_limit": str(history_limit),
            "stt_provider": stt_provider.strip().lower(),
            "stt_model": stt_model.strip(),
            "stt_prompt": stt_prompt,
            "tts_provider": tts_provider.strip().lower(),
            "tts_model": tts_model.strip(),
            "tts_voice": tts_voice.strip(),
        }
        rest.put_config(updates)
        return RedirectResponse(url="/settings?saved=1", status_code=303)

    @app.get("/reports", response_class=HTMLResponse)
    async def reports_page(
        request: Request,
        status: str = "",
        page: int = 1,
    ) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        status_filter = status.strip() or None
        limit = 50
        offset = max(0, page - 1) * limit
        reports, total = rest.list_stt_reports(
            status=status_filter, page=page, limit=limit
        )
        return templates.TemplateResponse(
            request,
            "reports.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "reports": reports,
                "status": status,
                "page": page,
                "pages": max(1, (total + limit - 1) // limit),
            },
        )

    @app.post("/reports/{report_id}/process")
    async def process_report(
        request: Request,
        report_id: int,
        csrf_token: str = Form(...),
    ):
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)
        validate_csrf(request, csrf_token)
        rest.mark_stt_report_processed(report_id)
        return RedirectResponse(url="/reports", status_code=303)

    @app.get("/errors", response_class=HTMLResponse)
    async def errors_page(
        request: Request,
        days: int = 7,
        step: str = "",
        page: int = 1,
    ) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        days = max(1, min(days, 90))
        step_filter = step.strip() or None
        limit = 50
        offset = max(0, page - 1) * limit
        data = rest.list_integration_errors(
            days=days, step=step_filter, page=page, limit=limit
        )
        errors, total = data["errors"], data["total"]
        return templates.TemplateResponse(
            request,
            "errors.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "days": days,
                "step": step,
                "errors": errors,
                "total": total,
                "page": page,
                "pages": max(1, (total + limit - 1) // limit),
                "step_totals": data["step_totals"],
                "grouped_stats": data["grouped_stats"],
                "fallback_warnings": data.get("fallback_warnings", []),
            },
        )

    AVAILABLE_STT_MODELS = [
        {"provider": "openai", "model": "gpt-4o-mini-transcribe", "display_name": "OpenAI GPT-4o-mini Transcribe"},
        {"provider": "openai", "model": "gpt-4o-transcribe", "display_name": "OpenAI GPT-4o Transcribe"},
        {"provider": "gemini", "model": "gemini-3.1-pro-preview@low", "display_name": "Gemini 3.1 Pro Preview Low"},
        {"provider": "gemini", "model": "gemini-3.1-pro-preview@high", "display_name": "Gemini 3.1 Pro Preview High"},
        {"provider": "elevenlabs", "model": "scribe_v2", "display_name": "ElevenLabs Scribe v2"},
        {"provider": "chain", "model": "scribe_v2->fallback->gpt-4o-transcribe", "display_name": "Chain: ElevenLabs -> GPT-4o"},
        {"provider": "chain", "model": "scribe_v2->fallback->gemini-3.1-pro-preview@high", "display_name": "Chain: ElevenLabs -> Gemini 3.1 Pro High"},
    ]

    @app.get("/stt-eval", response_class=HTMLResponse)
    async def stt_eval_page(
        request: Request,
        page: int = 1,
    ) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        limit = 50
        data = rest.list_stt_eval_runs(page=page, limit=limit)
        runs, total = data["runs"], data["total"]

        # Get latest evaluations for each model
        latest_data = rest.get_latest_stt_eval()
        latest_evals = latest_data.get("latest_evals", {})

        models_with_status = []
        for m in AVAILABLE_STT_MODELS:
            key = f"{m['provider']}/{m['model']}"
            latest = latest_evals.get(key)
            models_with_status.append({
                **m,
                "latest": latest
            })

        any_running = any(r["status"] == "running" for r in runs)

        return templates.TemplateResponse(
            request,
            "stt_eval_runs.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "runs": runs,
                "total": total,
                "page": page,
                "pages": max(1, (total + limit - 1) // limit),
                "models": models_with_status,
                "any_running": any_running,
            },
        )

    @app.post("/stt-eval/run")
    async def stt_eval_run_trigger(
        request: Request,
        csrf_token: str = Form(...),
    ) -> RedirectResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        validate_csrf(request, csrf_token)

        # Parse selected models from form
        form_data = await request.form()
        models = []
        
        # Check if "run_all" was requested or specific models
        if "run_all" in form_data:
            models = [{"provider": m["provider"], "model": m["model"]} for m in AVAILABLE_STT_MODELS]
        else:
            for key in form_data.keys():
                if key.startswith("model_"):
                    # Format: model_{provider}_{model_name}
                    parts = key.split("_", 2)
                    if len(parts) == 3:
                        models.append({"provider": parts[1], "model": parts[2]})

        if models:
            rest.trigger_stt_eval(models)

        return RedirectResponse(url="/stt-eval", status_code=303)

    @app.get("/stt-eval/runs/{run_id}", response_class=HTMLResponse)
    async def stt_eval_run_details_page(
        request: Request,
        run_id: int,
    ) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        data = rest.get_stt_eval_run(run_id)
        return templates.TemplateResponse(
            request,
            "stt_eval_run_details.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "run_id": run_id,
                "models": data["models"],
                "status": data.get("status", "completed"),
            },
        )

    @app.get("/stt-eval/runs/{run_id}/model/{provider}/{model:path}", response_class=HTMLResponse)
    async def stt_eval_model_items_page(
        request: Request,
        run_id: int,
        provider: str,
        model: str,
        sort: str = "audio",
        direction: str = "asc",
    ) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        data = rest.get_stt_eval_run_model_items(run_id, provider, model)
        items = [_extract_stt_item_language_metadata(item) for item in data["items"]]
        normalized_direction = "desc" if direction == "desc" else "asc"
        items = _sort_stt_items(items, sort, normalized_direction)
        return templates.TemplateResponse(
            request,
            "stt_eval_model_items.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "run_id": run_id,
                "provider": provider,
                "model": model,
                "items": items,
                "sort": sort,
                "direction": normalized_direction,
            },
        )

    @app.post("/stt-eval/items/{item_id}/retest")
    async def stt_eval_retest_item(
        request: Request,
        item_id: int,
        csrf_token: str = Form(...),
    ) -> RedirectResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        validate_csrf(request, csrf_token)

        rest.retest_stt_eval_item(item_id)

        # Redirect back to referrer
        referer = request.headers.get("referer", "/stt-eval")
        return RedirectResponse(url=referer, status_code=303)

    @app.get("/stt-eval/history/{provider}/{model:path}", response_class=HTMLResponse)
    async def stt_eval_model_history_page(
        request: Request,
        provider: str,
        model: str,
    ) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)  # type: ignore[return-value]
        data = rest.get_stt_model_history(provider, model)
        return templates.TemplateResponse(
            request,
            "stt_eval_model_history.html",
            {
                "csrf_token": ensure_csrf_token(request),
                "provider": provider,
                "model": model,
                "history": data["history"],
            },
        )


    @app.get("/phrases", response_class=HTMLResponse)
    async def get_phrases(request: Request) -> HTMLResponse:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)
        data = rest.get_phrases_of_the_day()
        return templates.TemplateResponse(
            request,
            "phrases.html",
            {
                "phrases": data.get("phrases", []),
                "active_tab": "phrases"
            },
        )

    @app.post("/phrases/trigger")
    async def trigger_phrase(request: Request) -> Response:
        if not is_authenticated(request):
            return RedirectResponse(url="/login", status_code=303)
        rest.trigger_phrase_of_the_day()
        return RedirectResponse(url="/phrases", status_code=303)

    static_dir = _TEMPLATES_DIR / "static"
    if static_dir.is_dir():
        app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")

    return app
