import { describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import { type AdminConfig, loadConfig } from "../src/config.js";
import type { AdminDataClient } from "../src/rest-client.js";

const config: AdminConfig = {
  adminUsername: "admin",
  adminPassword: "secret",
  adminSessionSecret: "long-enough-test-secret",
  adminSessionHttpsOnly: false,
  slovelyRestUrl: "http://rest:8080",
  slovelyRestApiToken: "token",
  port: 8000,
};

const calls: { costs: number[]; events: Parameters<AdminDataClient["listAnalyticsEvents"]>[0][] } =
  {
    costs: [],
    events: [],
  };
const rest: AdminDataClient = {
  getDashboard() {
    return Promise.resolve({
      dau: 12,
      wau: 45,
      mau: 90,
      total_users: 120,
      new_users_7d: 7,
      messages_today: 33,
      settings_distributions: {},
      usage_mix: { text: 20, voice: 13 },
      retention: [],
      product_metrics: { completed_practices: 10 },
      bot_private: false,
    });
  },
  getCosts(days) {
    calls.costs.push(days);
    return Promise.resolve({
      days,
      period_start: "2026-07-01T00:00:00Z",
      period_end: "2026-07-16T00:00:00Z",
      active_users: 12,
      billable_users: 10,
      billable_turns: 50,
      successful_practice_turns: 40,
      currency_totals: { USD: 4.25 },
      averages: {},
      providers: [{ provider: "openrouter", cost: 4.25 }],
    });
  },
  listAnalyticsEvents(filters) {
    calls.events.push(filters);
    return Promise.resolve({
      events: [
        {
          event_name: filters.eventName ?? "practice.completed",
          user_id: filters.userId ?? 42,
          source_service: filters.sourceService ?? "rest",
          occurred_at: "2026-07-16T12:00:00Z",
          metadata: { safe: true },
        },
      ],
      total: filters.eventName === "feature.exposed" ? 10 : 5,
    });
  },
  listFeatureFlags: () =>
    Promise.resolve([
      {
        key: "new-chat",
        name: "New chat",
        enabled: true,
        rollout_percentage: 50,
        owner: "product",
      },
    ]),
  putFeatureFlag: () => Promise.resolve({}),
  archiveFeatureFlag: () => Promise.resolve(),
  listFeatureOverrides: () => Promise.resolve([]),
  putFeatureOverride: () => Promise.resolve({}),
  listExperiments: () =>
    Promise.resolve([
      {
        key: "chat-copy",
        feature_key: "new-chat",
        status: "running",
        primary_metric_key: "message.sent",
      },
    ]),
  putExperiment: () => Promise.resolve({}),
  listExperimentVariants: () => Promise.resolve([]),
  putExperimentVariant: () => Promise.resolve({}),
  getExperimentReport: () => Promise.resolve([]),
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
      recent_turns: [],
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
  listIntegrationErrors: () =>
    Promise.resolve({
      errors: [],
      total: 0,
      step_totals: [],
      grouped_stats: [],
      fallback_warnings: [],
      architecture_health: {},
    }),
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
};

async function authenticatedSession(
  app: ReturnType<typeof createApp>,
): Promise<{ cookie: string; csrfToken: string }> {
  const loginPage = await app.inject({ method: "GET", url: "/login" });
  const cookie = loginPage.headers["set-cookie"];
  const csrfToken = /name="csrf_token" value="([^"]+)"/.exec(loginPage.body)?.[1];
  const login = await app.inject({
    method: "POST",
    url: "/login",
    headers: { cookie: cookie ?? "", "content-type": "application/x-www-form-urlencoded" },
    payload: new URLSearchParams({
      username: "admin",
      password: "secret",
      csrf_token: csrfToken ?? "",
    }).toString(),
  });
  return {
    cookie: login.headers["set-cookie"] ?? cookie ?? "",
    csrfToken: csrfToken ?? "",
  };
}

async function authenticatedCookie(app: ReturnType<typeof createApp>): Promise<string> {
  return (await authenticatedSession(app)).cookie;
}

describe("admin foundation", () => {
  it("serves health and readiness", async () => {
    const app = createApp(config, rest);
    const health = await app.inject({ method: "GET", url: "/health" });
    const ready = await app.inject({ method: "GET", url: "/ready" });
    expect(health.json()).toEqual({ status: "ok", service: "slovely-admin" });
    expect(ready.json()).toEqual({
      status: "ready",
      service: "slovely-admin",
      restUrl: "http://rest:8080",
    });
    await app.close();
  });

  it("validates required configuration", () => {
    expect(() => loadConfig({})).toThrow();
  });

  it("redirects unauthenticated dashboard requests", async () => {
    const app = createApp(config, rest);
    const response = await app.inject({ method: "GET", url: "/" });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe("/login");
    await app.close();
  });

  it("logs in with CSRF protection and logs out", async () => {
    const app = createApp(config, rest);
    const loginPage = await app.inject({ method: "GET", url: "/login" });
    const cookie = loginPage.headers["set-cookie"];
    const csrfToken = /name="csrf_token" value="([^"]+)"/.exec(loginPage.body)?.[1];
    expect(cookie).toBeDefined();
    expect(csrfToken).toBeDefined();

    const login = await app.inject({
      method: "POST",
      url: "/login",
      headers: { cookie: cookie ?? "", "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        username: "admin",
        password: "secret",
        csrf_token: csrfToken ?? "",
      }).toString(),
    });
    expect(login.statusCode).toBe(302);
    expect(login.headers.location).toBe("/");

    const authenticatedCookie = login.headers["set-cookie"] ?? cookie ?? "";
    const dashboard = await app.inject({
      method: "GET",
      url: "/",
      headers: { cookie: authenticatedCookie },
    });
    expect(dashboard.statusCode).toBe(200);
    expect(dashboard.body).toContain("Messages today");
    expect(dashboard.body).toContain("33");
    await app.close();
  });

  it("rejects invalid credentials, CSRF tokens, and route input", async () => {
    const app = createApp(config, rest);
    const loginPage = await app.inject({ method: "GET", url: "/login" });
    const cookie = loginPage.headers["set-cookie"] ?? "";
    const csrfToken = /name="csrf_token" value="([^"]+)"/.exec(loginPage.body)?.[1] ?? "";
    const badLogin = await app.inject({
      method: "POST",
      url: "/login",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        username: "admin",
        password: "wrong",
        csrf_token: csrfToken,
      }).toString(),
    });
    expect(badLogin.statusCode).toBe(401);
    expect(badLogin.body).toContain("Invalid username or password");

    const session = await authenticatedSession(app);
    const badCsrf = await app.inject({
      method: "POST",
      url: "/phrases/trigger",
      headers: { cookie: session.cookie, "content-type": "application/x-www-form-urlencoded" },
      payload: "csrf_token=wrong",
    });
    const badQuery = await app.inject({
      method: "GET",
      url: "/events?days=0",
      headers: { cookie: session.cookie },
    });
    expect(badCsrf.statusCode).toBe(400);
    expect(badQuery.statusCode).toBe(422);
    await app.close();
  });

  it("protects every operator page without a session", async () => {
    const app = createApp(config, rest);
    for (const url of [
      "/",
      "/analytics",
      "/costs",
      "/events",
      "/features",
      "/experiments",
      "/audit",
      "/ops-health",
      "/users",
      "/users/42",
      "/settings",
      "/reports",
      "/errors",
      "/stt-eval",
      "/stt-eval/runs/1",
      "/stt-eval/runs/1/model/openai/whisper-1",
      "/stt-eval/history/openai/whisper-1",
      "/phrases",
    ]) {
      const response = await app.inject({ method: "GET", url });
      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe("/login");
    }
    await app.close();
  });

  it("forwards state-changing forms and preserves redirects", async () => {
    const putFeatureFlag = vi.fn<AdminDataClient["putFeatureFlag"]>().mockResolvedValue({});
    const banUser = vi.fn<AdminDataClient["banUser"]>().mockResolvedValue();
    const grantManualSubscription = vi
      .fn<AdminDataClient["grantManualSubscription"]>()
      .mockResolvedValue();
    const processSttReport = vi.fn<AdminDataClient["processSttReport"]>().mockResolvedValue();
    const triggerPhraseOfTheDay = vi
      .fn<AdminDataClient["triggerPhraseOfTheDay"]>()
      .mockResolvedValue({});
    const app = createApp(config, {
      ...rest,
      putFeatureFlag,
      banUser,
      grantManualSubscription,
      processSttReport,
      triggerPhraseOfTheDay,
    });
    const { cookie, csrfToken } = await authenticatedSession(app);
    const post = (url: string, values: Record<string, string>) =>
      app.inject({
        method: "POST",
        url,
        headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
        payload: new URLSearchParams({ csrf_token: csrfToken, ...values }).toString(),
      });

    const feature = await post("/features", {
      key: "new/chat",
      name: "New chat",
      enabled: "true",
      rollout_percentage: "25",
    });
    const ban = await post("/users/42/ban", { ban_type: "temporary", ban_hours: "12" });
    const premium = await post("/users/42/subscription", { duration_days: "30" });
    const report = await post("/reports/9/process", {});
    const phrase = await post("/phrases/trigger", {});
    expect(feature.headers.location).toBe("/features");
    expect(ban.headers.location).toBe("/users/42");
    expect(premium.headers.location).toBe("/users/42");
    expect(report.headers.location).toBe("/reports");
    expect(phrase.headers.location).toBe("/phrases");
    expect(putFeatureFlag).toHaveBeenCalledWith(
      "new/chat",
      expect.objectContaining({ enabled: true, rollout_percentage: 25 }),
    );
    expect(banUser).toHaveBeenCalledWith(42, "temporary", 12);
    expect(grantManualSubscription).toHaveBeenCalledWith(42, 30);
    expect(processSttReport).toHaveBeenCalledWith(9);
    expect(triggerPhraseOfTheDay).toHaveBeenCalledOnce();
    await app.close();
  });

  it("renders analytics, costs, and filtered events from the REST client", async () => {
    calls.costs.length = 0;
    calls.events.length = 0;
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);

    const analytics = await app.inject({
      method: "GET",
      url: "/analytics?days=30",
      headers: { cookie },
    });
    const costs = await app.inject({
      method: "GET",
      url: "/costs?days=14",
      headers: { cookie },
    });
    const events = await app.inject({
      method: "GET",
      url: "/events?days=10&event_name=practice.completed&user_id=42&source_service=telegram&page=2",
      headers: { cookie },
    });

    expect(analytics.statusCode).toBe(200);
    expect(analytics.body).toContain("Feature exposures");
    expect(costs.statusCode).toBe(200);
    expect(costs.body).toContain("4.25");
    expect(events.statusCode).toBe(200);
    expect(events.body).toContain("practice.completed");
    expect(calls.costs).toEqual([14]);
    expect(calls.events).toContainEqual({
      days: 10,
      page: 2,
      limit: 50,
      eventName: "practice.completed",
      userId: 42,
      sourceService: "telegram",
    });
    await app.close();
  });

  it("protects all analytics pages", async () => {
    const app = createApp(config, rest);
    for (const url of ["/analytics", "/costs", "/events"]) {
      const response = await app.inject({ method: "GET", url });
      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe("/login");
    }
    await app.close();
  });

  it("renders feature, experiment, and audit administration", async () => {
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);
    for (const [url, heading] of [
      ["/features?detail=new-chat", "Feature Flags"],
      ["/experiments?report=chat-copy&days=14", "Experiments"],
      ["/audit?target_type=feature_flag", "Audit Log"],
    ]) {
      const response = await app.inject({ method: "GET", url, headers: { cookie } });
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain(heading);
    }
    await app.close();
  });

  it("renders users, user details, settings, and operational health", async () => {
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);
    for (const [url, heading] of [
      ["/users?search=learner", "Users"],
      ["/users/42", "User 42"],
      ["/settings", "Runtime settings"],
      ["/ops-health?days=30", "Operational Health"],
    ]) {
      const response = await app.inject({ method: "GET", url, headers: { cookie } });
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain(heading);
    }
    await app.close();
  });

  it("renders filtered STT reports and integration errors", async () => {
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);
    const reports = await app.inject({
      method: "GET",
      url: "/reports?status=pending",
      headers: { cookie },
    });
    const errors = await app.inject({
      method: "GET",
      url: "/errors?days=7&step=stt",
      headers: { cookie },
    });
    expect(reports.statusCode).toBe(200);
    expect(reports.body).toContain("Napačen prepis");
    expect(errors.statusCode).toBe(200);
    expect(errors.body).toContain("Integration errors");
    await app.close();
  });

  it("renders STT evaluation dashboard, run, model, and history pages", async () => {
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);
    for (const [url, heading] of [
      ["/stt-eval", "STT Evaluation Benchmarks"],
      ["/stt-eval/runs/1", "STT Benchmark Run #1"],
      [
        "/stt-eval/runs/1/model/openai/whisper-1?sort=wer&direction=desc",
        "Transcriptions for OPENAI",
      ],
      ["/stt-eval/history/openai/whisper-1", "Evaluation History for OPENAI"],
    ]) {
      const response = await app.inject({ method: "GET", url, headers: { cookie } });
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain(heading);
    }
    await app.close();
  });

  it("renders phrase-of-the-day history", async () => {
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);
    const response = await app.inject({ method: "GET", url: "/phrases", headers: { cookie } });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("Phrase of the Day");
    expect(response.body).toContain("Dober tek!");
    await app.close();
  });

  it("Eta escapes template values", async () => {
    const app = createApp(config, rest);
    await app.ready();
    const html = await app.view("login.eta", {
      title: "Login",
      showNav: false,
      csrfToken: 'token"><script>alert(1)</script>',
      error: "<script>alert(2)</script>",
    });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<script>alert(2)</script>");
    expect(html).toContain("&lt;script&gt;alert(2)&lt;/script&gt;");
    await app.close();
  });
});
