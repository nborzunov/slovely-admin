import { describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import { type AdminConfig, loadConfig } from "../src/config.js";
import type { AdminDataClient } from "../src/rest-client.js";
import { createFakeAdminDataClient } from "../testing/fake-admin-data-client.js";

const config: AdminConfig = {
  adminUsername: "admin",
  adminPassword: "secret",
  adminSessionSecret: "long-enough-test-secret",
  adminSessionHttpsOnly: false,
  slovelyRestUrl: "http://rest:8080",
  slovelyRestApiToken: "token",
  port: 8000,
};

const rest = createFakeAdminDataClient();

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
    const app = createApp(
      config,
      createFakeAdminDataClient({
        putFeatureFlag,
        banUser,
        grantManualSubscription,
        processSttReport,
        triggerPhraseOfTheDay,
      }),
    );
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
    rest.calls.costs.length = 0;
    rest.calls.events.length = 0;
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
    expect(rest.calls.costs).toEqual([14]);
    expect(rest.calls.events).toContainEqual({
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
