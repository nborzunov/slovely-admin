import { describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import { type AdminConfig, loadConfig } from "../src/config.js";
import { OPERATOR_NAV_LINKS } from "../src/operator-nav.js";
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
    expect(dashboard.body).toContain("Practice Turns");
    expect(dashboard.body).toContain("33");
    expect(dashboard.body).not.toContain("DAU");
    expect(dashboard.body).not.toContain("WAU");
    expect(dashboard.body).not.toContain("MAU");
    await app.close();
  });

  it("shows only the slim operator nav after login", async () => {
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);
    const overview = await app.inject({ method: "GET", url: "/", headers: { cookie } });
    expect(overview.statusCode).toBe(200);
    const nav = /<nav>([\s\S]*?)<\/nav>/.exec(overview.body)?.[1] ?? "";
    for (const link of OPERATOR_NAV_LINKS) {
      expect(nav).toContain(`href="${link.href}">${link.label}</a>`);
    }
    expect(OPERATOR_NAV_LINKS).toHaveLength(8);
    for (const cut of [
      "Analytics",
      "Costs",
      "Events",
      "Flags",
      "Experiments",
      "Errors",
      ">Audit<",
      "Health",
      "ops-health",
      "/features",
      "/experiments",
      "/costs",
      "/analytics",
      "/events",
      "/errors",
      "/audit",
    ]) {
      expect(nav).not.toContain(cut);
    }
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
      url: "/users?page=0",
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
      "/reliability",
      "/operator-log",
      "/users",
      "/users/42",
      "/settings",
      "/reports",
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

    const ban = await post("/users/42/ban", { ban_type: "temporary", ban_hours: "12" });
    const premium = await post("/users/42/subscription", { duration_days: "30" });
    const report = await post("/reports/9/process", {});
    const phrase = await post("/phrases/trigger", {});
    expect(ban.headers.location).toBe("/users/42");
    expect(premium.headers.location).toBe("/users/42");
    expect(report.headers.location).toBe("/reports");
    expect(phrase.headers.location).toBe("/phrases");
    expect(banUser).toHaveBeenCalledWith(42, "temporary", 12);
    expect(grantManualSubscription).toHaveBeenCalledWith(42, 30);
    expect(processSttReport).toHaveBeenCalledWith(9);
    expect(triggerPhraseOfTheDay).toHaveBeenCalledOnce();
    await app.close();
  });

  it("renders Operator Log and Reliability pages", async () => {
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);
    const operatorLog = await app.inject({
      method: "GET",
      url: "/operator-log?target_type=feature_flag",
      headers: { cookie },
    });
    const legacyAudit = await app.inject({
      method: "GET",
      url: "/audit?target_type=feature_flag",
      headers: { cookie },
    });
    const reliability = await app.inject({
      method: "GET",
      url: "/reliability?operation=tts",
      headers: { cookie },
    });
    expect(operatorLog.statusCode).toBe(200);
    expect(operatorLog.body).toContain("Operator Log");
    expect(operatorLog.body).not.toContain("Audit Log");
    expect(legacyAudit.statusCode).toBe(303);
    expect(legacyAudit.headers.location).toBe("/operator-log?target_type=feature_flag");
    expect(reliability.statusCode).toBe(200);
    expect(reliability.body).toContain("Reliability");
    expect(reliability.body).toContain("STT");
    expect(reliability.body).toContain("Subscription checkout");
    expect(reliability.body).toContain("24h");
    expect(reliability.body).toContain("Recent failures: TTS");
    expect(reliability.body).toContain("TTS unavailable");
    await app.close();
  });

  it("renders Overview product pulse without DAU/WAU/MAU or empty stubs", async () => {
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);
    const overview = await app.inject({ method: "GET", url: "/", headers: { cookie } });
    expect(overview.statusCode).toBe(200);
    expect(overview.body).toContain("<h1>Overview</h1>");
    expect(overview.body).toContain("Recently Active Learners");
    expect(overview.body).toContain("Practice Turns");
    expect(overview.body).toContain("Active Subscriptions");
    expect(overview.body).toContain("New Subscriptions");
    expect(overview.body).toContain("Open failures");
    expect(overview.body).toContain("Tracked Operation rates");
    expect(overview.body).toContain("STT");
    expect(overview.body).toContain("Product volume: 7 days");
    expect(overview.body).not.toContain("DAU");
    expect(overview.body).not.toContain("WAU");
    expect(overview.body).not.toContain("MAU");
    expect(overview.body).not.toContain("settings_distributions");
    expect(overview.body).not.toContain("architecture_health");
    expect(overview.body).not.toContain('"providers"');
    expect(overview.body).not.toContain("Settings distribution");
    expect(overview.body).not.toContain("Cost providers");
    expect(overview.body).not.toContain("Usage mix");
    await app.close();
  });

  it("renders users, user details, and settings", async () => {
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);
    for (const [url, heading] of [
      ["/users?search=learner", "Users"],
      ["/users/42", "User 42"],
      ["/settings", "Runtime settings"],
    ]) {
      const response = await app.inject({ method: "GET", url, headers: { cookie } });
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain(heading);
    }
    await app.close();
  });

  it("renders Practice Turns and How-to-Say Queries on user detail", async () => {
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);
    const response = await app.inject({
      method: "GET",
      url: "/users/42",
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("Practice Turns");
    expect(response.body).toContain("Danes je lepo.");
    expect(response.body).toContain("Res je. Kam greš?");
    expect(response.body).toContain("voice");
    expect(response.body).toContain("Correction:");
    expect(response.body).toContain("1 mistake");
    expect(response.body).toContain("Try a follow-up question.");
    expect(response.body).toContain("How-to-Say Queries");
    expect(response.body).toContain("how do you say cheers?");
    expect(response.body).toContain("Na zdravje!");
    expect(response.body).not.toContain("Recent Chat History");
    expect(response.body).not.toContain('role":"user"');
    await app.close();
  });

  it("renders filtered STT reports", async () => {
    const app = createApp(config, rest);
    const cookie = await authenticatedCookie(app);
    const reports = await app.inject({
      method: "GET",
      url: "/reports?status=pending",
      headers: { cookie },
    });
    expect(reports.statusCode).toBe(200);
    expect(reports.body).toContain("Napačen prepis");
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
