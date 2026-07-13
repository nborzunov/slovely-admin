from __future__ import annotations

OPENAI_MODELS = (
    "gpt-4o",
    "gpt-4o-mini",
    "gpt-4.1",
    "gpt-4.1-mini",
    "gpt-4.1-nano",
    "o3-mini",
    "o1",
    "o1-mini",
)

GEMINI_MODELS = (
    "gemini-2.5-pro",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
)

STT_OPENAI_MODELS = (
    "gpt-4o-transcribe",
    "gpt-4o-mini-transcribe",
    "whisper-1",
    "scribe_v2->fallback->gemini-3.1-pro-preview@high",
    "scribe_v2->fallback->gpt-4o-transcribe",
)

TTS_MODELS = (
    "tts-1",
    "tts-1-hd",
)

TTS_VOICES = (
    "alloy",
    "echo",
    "fable",
    "onyx",
    "nova",
    "shimmer",
)

LLM_PROVIDERS = ("gemini", "openai")
STT_PROVIDERS = ("chain", "openai")
TTS_PROVIDERS = ("openai",)

SETTINGS_DISTRIBUTION_COLUMNS: dict[str, str] = {
    "level": "Level",
    "topic": "Topic",
    "reply_mode": "Reply mode",
    "corrections": "Corrections",
    "voice_speed": "Voice speed",
    "ui_lang": "Your language",
    "pronouns": "Pronouns",
}

EVENT_FILTER_OPTIONS = (
    "user.started",
    "user.seen",
    "message.sent",
    "voice.transcribed",
    "correction.completed",
    "settings.changed",
    "feature.evaluated",
    "feature.exposed",
    "experiment.assigned",
    "admin.config.updated",
    "admin.flag.updated",
    "admin.experiment.updated",
    "provider.call",
    "provider.failed",
    "provider.fallback",
    "integration.error",
)

SOURCE_SERVICE_OPTIONS = (
    "chatty-rest",
    "chatty-telegram",
    "chatty-admin",
)

AUDIT_TARGET_TYPES = (
    "config",
    "feature_flag",
    "experiment",
    "user",
)

AUDIT_ACTIONS = (
    "config.updated",
    "feature_flag.updated",
    "feature_flag.archived",
    "feature_override.updated",
    "experiment.updated",
    "experiment_variant.updated",
)
