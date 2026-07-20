import type { AdminDataClient } from "../src/rest-client.js";

export function createFakeAdminDataClient(
  overrides: Partial<AdminDataClient> = {},
): AdminDataClient {
  const client: AdminDataClient = {
    getDashboard() {
      return Promise.resolve({
        window_days: 7,
        recently_active_learners: 12,
        practice_turns: 33,
        active_subscriptions: 4,
        new_subscriptions: 2,
        reliability_window_hours: 24,
        operations: [
          {
            operation: "stt",
            label: "STT",
            attempts: 10,
            successes: 9,
            failures: 1,
            success_rate: 0.9,
          },
          {
            operation: "correction",
            label: "Correction",
            attempts: 8,
            successes: 8,
            failures: 0,
            success_rate: 1,
          },
          {
            operation: "conversation",
            label: "Conversation",
            attempts: 8,
            successes: 8,
            failures: 0,
            success_rate: 1,
          },
          {
            operation: "tts",
            label: "TTS",
            attempts: 5,
            successes: 4,
            failures: 1,
            success_rate: 0.8,
          },
          {
            operation: "how_to_say",
            label: "How-to-Say",
            attempts: 0,
            successes: 0,
            failures: 0,
            success_rate: null,
          },
          {
            operation: "opener",
            label: "Opener",
            attempts: 0,
            successes: 0,
            failures: 0,
            success_rate: null,
          },
          {
            operation: "daily_phrase_generation",
            label: "Daily Phrase generation",
            attempts: 0,
            successes: 0,
            failures: 0,
            success_rate: null,
          },
          {
            operation: "subscription_checkout",
            label: "Subscription checkout",
            attempts: 0,
            successes: 0,
            failures: 0,
            success_rate: null,
          },
        ],
        open_failures: 2,
        bot_private: false,
      });
    },
    getReliability() {
      return Promise.resolve({
        window_hours: 24,
        operations: [
          {
            operation: "stt",
            label: "STT",
            attempts: 10,
            successes: 9,
            failures: 1,
            success_rate: 0.9,
          },
          {
            operation: "correction",
            label: "Correction",
            attempts: 8,
            successes: 8,
            failures: 0,
            success_rate: 1,
          },
          {
            operation: "conversation",
            label: "Conversation",
            attempts: 8,
            successes: 8,
            failures: 0,
            success_rate: 1,
          },
          {
            operation: "tts",
            label: "TTS",
            attempts: 5,
            successes: 4,
            failures: 1,
            success_rate: 0.8,
          },
          {
            operation: "how_to_say",
            label: "How-to-Say",
            attempts: 0,
            successes: 0,
            failures: 0,
            success_rate: null,
          },
          {
            operation: "opener",
            label: "Opener",
            attempts: 0,
            successes: 0,
            failures: 0,
            success_rate: null,
          },
          {
            operation: "daily_phrase_generation",
            label: "Daily Phrase generation",
            attempts: 0,
            successes: 0,
            failures: 0,
            success_rate: null,
          },
          {
            operation: "subscription_checkout",
            label: "Subscription checkout",
            attempts: 0,
            successes: 0,
            failures: 0,
            success_rate: null,
          },
        ],
      });
    },
    listReliabilityFailures(filters) {
      return Promise.resolve({
        window_hours: filters.hours ?? 24,
        operation: filters.operation,
        failures:
          filters.operation === "tts"
            ? [
                {
                  id: 1,
                  user_id: 42,
                  operation: "tts",
                  error_message: "TTS unavailable",
                  details: {},
                  created_at: "2026-07-20T00:00:00.000Z",
                },
              ]
            : [],
        total: filters.operation === "tts" ? 1 : 0,
        page: filters.page ?? 1,
        limit: filters.limit ?? 50,
      });
    },
    listAuditLog: () => Promise.resolve({ entries: [], total: 0 }),
    listUsers: () =>
      Promise.resolve({
        users: [
          {
            id: 42,
            username: "learner",
            first_name: "Nika",
            first_seen_at: "2026-07-01T00:00:00Z",
            last_seen_at: "2026-07-16T00:00:00Z",
            last_message_at: "2026-07-16T00:00:00Z",
            ban_status: "none",
            is_admin: false,
          },
        ],
        total: 1,
      }),
    getUserDetail: () =>
      Promise.resolve({
        user: {
          id: 42,
          username: "learner",
          first_name: "Nika",
          first_seen_at: "2026-07-01T00:00:00Z",
          last_seen_at: "2026-07-16T00:00:00Z",
          ban_status: "none",
          is_admin: false,
        },
        settings: {
          user_id: 42,
          level: "intermediate",
          topic: "everyday",
          corrections_explicit: false,
          reply_mode: "voice",
          voice_speed: "normal",
          ui_lang: "en",
          explanation_lang: "en",
          explanations_in_your_language: true,
          awaiting_topic_change_opener: false,
        },
        total_messages: 3,
        practice_turns: [
          {
            learner_input: "Danes je lepo.",
            correction_summary: {
              corrected: "Danes je lepo.",
              mistakes: [{ original: "lepo", corrected: "lepo", explanation: "ok" }],
              fluency_tip: { tip: "Try a follow-up question." },
            },
            tutor_reply: "Res je. Kam greš?",
            voice: true,
            created_at: "2026-07-20T10:00:00.000Z",
          },
        ],
        how_to_say_queries: [
          {
            query: "how do you say cheers?",
            phrase_text: "Na zdravje!",
            translation: "Cheers!",
            created_at: "2026-07-20T10:05:00.000Z",
          },
        ],
        is_premium: false,
        billable_usage: 4,
        subscriptions: [],
      }),
    banUser: () => Promise.resolve(),
    unbanUser: () => Promise.resolve(),
    grantManualSubscription: () => Promise.resolve(),
    revokeManualSubscription: () => Promise.resolve(),
    getRuntime: () =>
      Promise.resolve({
        bot_private: false,
        maintenance_message: "Maintenance",
        rate_limit_short_count: 10,
        rate_limit_short_hours: 1,
        rate_limit_long_count: 100,
        rate_limit_long_days: 7,
        llm_provider: "openrouter",
        openai_correction_model: "",
        openai_conversation_model: "",
        gemini_correction_model: "",
        gemini_conversation_model: "",
        correction_temperature: 0.2,
        conversation_temperature: 0.7,
        history_limit: 20,
        stt_provider: "openai",
        stt_model: "gpt-4o-mini-transcribe",
        stt_prompt: "Slovenian",
        tts_provider: "openai",
        tts_model: "gpt-4o-mini-tts",
        tts_voice: "alloy",
        llm_timeout_seconds: 60,
        stt_timeout_seconds: 60,
        tts_timeout_seconds: 60,
        practice_turn_max_budget_ms: 90000,
        practice_turn_min_fallback_budget_ms: 10000,
        practice_turn_min_tts_budget_ms: 10000,
        max_message_chars: 5000,
        max_voice_bytes: 10000000,
        max_transcript_chars: 10000,
        max_reply_audio_bytes: 10000000,
        admin_telegram_ids: "1,2",
      }),
    getConfig: () => Promise.resolve({}),
    getConfigMetadata: () => Promise.resolve([]),
    putConfig: () => Promise.resolve(),
    listSttReports: () =>
      Promise.resolve({
        reports: [
          {
            id: 9,
            user_id: 42,
            transcript_text: "Napačen prepis",
            status: "pending",
            created_at: "2026-07-16T00:00:00Z",
          },
        ],
        total: 1,
      }),
    processSttReport: () => Promise.resolve(),
    listSttEvalRuns: () =>
      Promise.resolve({ runs: [{ id: 1, status: "completed", total_samples: 2 }], total: 1 }),
    getLatestSttEval: () => Promise.resolve({ latest_evals: {} }),
    triggerSttEval: () => Promise.resolve({}),
    getSttEvalRun: () =>
      Promise.resolve({
        models: [{ provider: "openai", model: "whisper-1", total_samples: 2, success_count: 2 }],
        status: "completed",
      }),
    getSttEvalModelItems: () =>
      Promise.resolve({
        items: [
          {
            id: 1,
            audio_file: "b.wav",
            status: "success",
            transcription: "dober dan",
            ground_truth: "dober dan",
            wer: 0,
            cer: 0,
            latency_ms: 300,
          },
        ],
      }),
    retestSttEvalItem: () => Promise.resolve({}),
    getSttModelHistory: () =>
      Promise.resolve({ history: [{ run_id: 1, total_samples: 2, success_count: 2 }] }),
    getPhrasesOfTheDay: () =>
      Promise.resolve([
        {
          date_sent: "2026-07-16",
          phrase_text: "Dober tek!",
          useful_count: 8,
          not_useful_count: 1,
          telegram_broadcasted: true,
        },
      ]),
    triggerPhraseOfTheDay: () => Promise.resolve({}),
    ...overrides,
  };

  return client;
}
