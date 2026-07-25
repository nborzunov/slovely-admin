import { createHash } from "node:crypto";

import formbody from "@fastify/formbody";
import rateLimit from "@fastify/rate-limit";
import secureSession from "@fastify/secure-session";
import pointOfView from "@fastify/view";
import { Eta } from "eta";
import Fastify, { type FastifyInstance } from "fastify";
import { z } from "zod";

import { createCsrfToken, CsrfError, hashPassword, validateCsrf, verifyPassword } from "./auth.js";
import type { AdminConfig } from "./config.js";
import { OPERATOR_NAV_LINKS } from "./operator-nav.js";
import { AdminRestClient, type AdminDataClient } from "./rest-client.js";
import { enrichSttItem, sortSttItems } from "./stt-eval.js";

const STT_MODELS = [
  ["openai", "gpt-4o-mini-transcribe", "OpenAI GPT-4o-mini Transcribe"],
  ["openai", "gpt-4o-transcribe", "OpenAI GPT-4o Transcribe"],
  ["gemini", "gemini-3.1-pro-preview@low", "Gemini 3.1 Pro Low"],
  ["gemini", "gemini-3.1-pro-preview@high", "Gemini 3.1 Pro High"],
  ["elevenlabs", "scribe_v2", "ElevenLabs Scribe v2"],
  ["chain", "scribe_v2->fallback->gpt-4o-transcribe", "Chain: ElevenLabs → OpenAI"],
  [
    "chain",
    "scribe_v2->fallback->gemini-3.1-pro-preview@high",
    "Production chain: ElevenLabs → Gemini 3.1 Pro High",
  ],
] as const;

function sessionString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function createApp(
  config: AdminConfig,
  rest: AdminDataClient = new AdminRestClient(config.slovelyRestUrl, config.slovelyRestApiToken),
): FastifyInstance {
  const app = Fastify({ logger: true });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof CsrfError) return reply.code(400).send({ detail: error.message });
    if (error instanceof z.ZodError) return reply.code(422).send({ detail: error.issues });
    return reply.send(error);
  });
  const passwordHash = config.adminPasswordHash ?? hashPassword(config.adminPassword ?? "");
  app.register(formbody);
  app.register(rateLimit, { max: 100, timeWindow: "1 minute" });
  app.register(pointOfView, {
    engine: { eta: new Eta() },
    templates: "typescript/templates",
    layout: "layout.eta",
  });
  app.register(secureSession, {
    key: createHash("sha256").update(config.adminSessionSecret).digest(),
    cookie: {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: config.adminSessionHttpsOnly,
    },
  });
  app.get("/health", () => ({ status: "ok", service: "slovely-admin" }));
  app.get("/ready", () => ({
    status: "ready",
    service: "slovely-admin",
    restUrl: config.slovelyRestUrl,
  }));

  app.get("/login", (request, reply) => {
    if (sessionString(request.session.get("adminUser"))) return reply.redirect("/");
    const csrfToken = sessionString(request.session.get("csrfToken")) ?? createCsrfToken();
    request.session.set("csrfToken", csrfToken);
    return reply.view("login.eta", {
      title: "Login — Slovely Admin",
      showNav: false,
      csrfToken,
      error: "",
    });
  });

  app.post(
    "/login",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute",
        },
      },
    },
    (request, reply) => {
      const body = z
        .object({ username: z.string(), password: z.string(), csrf_token: z.string() })
        .safeParse(request.body);
      if (!body.success) return reply.code(400).send({ detail: "Invalid form" });
      try {
        validateCsrf(sessionString(request.session.get("csrfToken")), body.data.csrf_token);
      } catch {
        return reply.code(400).send({ detail: "Invalid CSRF token" });
      }
      if (
        body.data.username !== config.adminUsername ||
        !verifyPassword(body.data.password, passwordHash)
      ) {
        return reply.code(401).view("login.eta", {
          title: "Login — Slovely Admin",
          showNav: false,
          csrfToken: sessionString(request.session.get("csrfToken")) ?? createCsrfToken(),
          error: "Invalid username or password",
        });
      }
      request.session.set("adminUser", body.data.username);
      return reply.redirect("/");
    },
  );

  app.post("/logout", (request, reply) => {
    const body = z.object({ csrf_token: z.string() }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ detail: "Invalid form" });
    try {
      validateCsrf(sessionString(request.session.get("csrfToken")), body.data.csrf_token);
    } catch {
      return reply.code(400).send({ detail: "Invalid CSRF token" });
    }
    request.session.delete();
    return reply.redirect("/login");
  });

  app.get("/", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    return reply.view("dashboard.eta", {
      ...pageContext(request, "Overview — Slovely Admin"),
      dashboard: await rest.getDashboard(),
    });
  });

  app.get("/reliability", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const query = z
      .object({
        hours: z.coerce.number().int().min(1).max(168).default(24),
        operation: z.string().default(""),
        page: z.coerce.number().int().min(1).default(1),
      })
      .parse(request.query);
    const summary = await rest.getReliability(query.hours);
    const failures = query.operation
      ? await rest.listReliabilityFailures({
          operation: query.operation,
          hours: query.hours,
          page: query.page,
          limit: 50,
        })
      : { failures: [], total: 0, page: 1, limit: 50, operation: "", window_hours: query.hours };
    const selectedLabel =
      summary.operations.find((op) => op.operation === query.operation)?.label ?? query.operation;
    return reply.view("reliability.eta", {
      ...pageContext(request, "Reliability — Slovely Admin"),
      hours: query.hours,
      selectedOperation: query.operation,
      selectedOperationLabel: selectedLabel,
      operations: summary.operations,
      failures: failures.failures,
      failureTotal: failures.total,
      failurePages: Math.max(1, Math.ceil(failures.total / 50)),
      failurePage: query.page,
    });
  });

  app.get("/audit", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const query = new URL(request.url, "http://localhost").search;
    return reply.redirect(`/operator-log${query}`, 303);
  });

  app.get("/operator-log", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const query = z
      .object({
        days: z.coerce.number().int().min(1).max(365).default(30),
        target_type: z.string().default(""),
        target_key: z.string().default(""),
        action: z.string().default(""),
        page: z.coerce.number().int().min(1).default(1),
      })
      .parse(request.query);
    const data = await rest.listAuditLog({
      days: query.days,
      page: query.page,
      limit: 50,
      ...(query.target_type ? { targetType: query.target_type } : {}),
      ...(query.target_key ? { targetKey: query.target_key } : {}),
      ...(query.action ? { action: query.action } : {}),
    });
    return reply.view("operator-log.eta", {
      ...pageContext(request, "Operator Log — Slovely Admin"),
      query,
      entries: data.entries,
      total: data.total,
      pages: Math.max(1, Math.ceil(data.total / 50)),
    });
  });

  app.get("/users", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const query = z
      .object({
        search: z.string().default(""),
        sort: z
          .enum([
            "id",
            "telegram_user_id",
            "msgs_total",
            "msgs_7d",
            "last_message_at",
            "first_seen_at",
            "last_seen_at",
          ])
          .default("last_message_at"),
        order: z.enum(["asc", "desc"]).default("desc"),
        page: z.coerce.number().int().min(1).default(1),
      })
      .parse(request.query);
    const data = await rest.listUsers({ ...query, limit: 50 });
    return reply.view("users.eta", {
      ...pageContext(request, "Users — Slovely Admin"),
      query,
      users: data.users,
      total: data.total,
      pages: Math.max(1, Math.ceil(data.total / 50)),
    });
  });

  app.get("/users/:userId", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const { userId } = z.object({ userId: z.coerce.number().int() }).parse(request.params);
    const detail = await rest.getUserDetail(userId);
    if (!detail) return reply.redirect("/users", 303);
    return reply.view("user-detail.eta", {
      ...pageContext(request, `User ${userId} — Slovely Admin`),
      ...detail,
    });
  });

  app.post("/users/:userId/ban", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const { userId } = z.object({ userId: z.coerce.number().int() }).parse(request.params);
    const body = z
      .object({
        csrf_token: z.string(),
        ban_type: z.enum(["temporary", "permanent"]),
        ban_hours: z.coerce.number().int().min(1).default(24),
      })
      .parse(request.body);
    validateCsrf(sessionString(request.session.get("csrfToken")), body.csrf_token);
    await rest.banUser(userId, body.ban_type, body.ban_type === "permanent" ? 24 : body.ban_hours);
    return reply.redirect(`/users/${userId}`, 303);
  });

  app.post("/users/:userId/unban", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const { userId } = z.object({ userId: z.coerce.number().int() }).parse(request.params);
    const { csrf_token } = z.object({ csrf_token: z.string() }).parse(request.body);
    validateCsrf(sessionString(request.session.get("csrfToken")), csrf_token);
    await rest.unbanUser(userId);
    return reply.redirect(`/users/${userId}`, 303);
  });

  app.post("/users/:userId/subscription", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const { userId } = z.object({ userId: z.coerce.number().int() }).parse(request.params);
    const body = z
      .object({
        csrf_token: z.string(),
        duration_days: z.coerce.number().int().min(1).max(3650).default(365),
      })
      .parse(request.body);
    validateCsrf(sessionString(request.session.get("csrfToken")), body.csrf_token);
    await rest.grantManualSubscription(userId, body.duration_days);
    return reply.redirect(`/users/${userId}`, 303);
  });

  app.post("/users/:userId/subscription/revoke", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const { userId } = z.object({ userId: z.coerce.number().int() }).parse(request.params);
    const { csrf_token } = z.object({ csrf_token: z.string() }).parse(request.body);
    validateCsrf(sessionString(request.session.get("csrfToken")), csrf_token);
    await rest.revokeManualSubscription(userId);
    return reply.redirect(`/users/${userId}`, 303);
  });

  app.get("/settings", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const { saved } = z.object({ saved: z.string().optional() }).parse(request.query);
    const [configValues, metadata] = await Promise.all([
      rest.getConfig(),
      rest.getConfigMetadata(),
    ]);
    return reply.view("settings.eta", {
      ...pageContext(request, "Settings — Slovely Admin"),
      runtime: configValues,
      configValues,
      metadata,
      saved: Boolean(saved),
    });
  });

  app.post("/settings", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const body = z
      .object({
        csrf_token: z.string(),
        bot_private: z.enum(["true", "false"]).default("false"),
        maintenance_message: z.string(),
        admin_telegram_ids: z.string().default(""),
        rate_limit_short_count: z.coerce.number().int(),
        rate_limit_short_hours: z.coerce.number(),
        rate_limit_long_count: z.coerce.number().int(),
        rate_limit_long_days: z.coerce.number(),
        correction_temperature: z.coerce.number(),
        conversation_temperature: z.coerce.number(),
        history_limit: z.coerce.number().int(),
        stt_provider: z.string().trim().min(1),
        stt_model: z.string().trim().min(1),
        stt_prompt: z.string(),
        tts_provider: z.string().trim().min(1),
        tts_model: z.string().trim().min(1),
        tts_voice: z.string().trim().min(1),
      })
      .parse(request.body);
    validateCsrf(sessionString(request.session.get("csrfToken")), body.csrf_token);
    const { csrf_token: _csrfToken, ...values } = body;
    void _csrfToken;
    await rest.putConfig(
      Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value)])),
    );
    return reply.redirect("/settings?saved=1", 303);
  });

  app.get("/reports", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const query = z
      .object({
        status: z.enum(["", "pending", "processed"]).default(""),
        page: z.coerce.number().int().min(1).default(1),
      })
      .parse(request.query);
    const data = await rest.listSttReports(query.status || undefined, query.page, 50);
    return reply.view("reports.eta", {
      ...pageContext(request, "STT Reports — Slovely Admin"),
      query,
      reports: data.reports,
      total: data.total,
      pages: Math.max(1, Math.ceil(data.total / 50)),
    });
  });

  app.post("/reports/:reportId/process", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const { reportId } = z.object({ reportId: z.coerce.number().int() }).parse(request.params);
    const { csrf_token } = z.object({ csrf_token: z.string() }).parse(request.body);
    validateCsrf(sessionString(request.session.get("csrfToken")), csrf_token);
    await rest.processSttReport(reportId);
    return reply.redirect("/reports", 303);
  });

  app.get("/stt-eval", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const { page } = z
      .object({ page: z.coerce.number().int().min(1).default(1) })
      .parse(request.query);
    const [runData, latestData] = await Promise.all([
      rest.listSttEvalRuns(page, 50),
      rest.getLatestSttEval(),
    ]);
    const runs = Array.isArray(runData.runs)
      ? runData.runs.filter((run): run is Record<string, unknown> =>
          Boolean(run && typeof run === "object" && !Array.isArray(run)),
        )
      : [];
    const latest =
      latestData.latest_evals && typeof latestData.latest_evals === "object"
        ? latestData.latest_evals
        : {};
    const models = STT_MODELS.map(([provider, model, displayName]) => ({
      provider,
      model,
      displayName,
      latest: latest[`${provider}/${model}`],
    }));
    const total = typeof runData.total === "number" ? runData.total : 0;
    return reply.view("stt-eval.eta", {
      ...pageContext(request, "STT Evaluation — Slovely Admin"),
      runs,
      models,
      page,
      total,
      pages: Math.max(1, Math.ceil(total / 50)),
      anyRunning: runs.some((run) => run.status === "running"),
    });
  });

  app.post("/stt-eval/run", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const body = z.record(z.string(), z.string()).parse(request.body);
    validateCsrf(sessionString(request.session.get("csrfToken")), body.csrf_token);
    const models = body.run_all
      ? STT_MODELS.map(([provider, model]) => ({ provider, model }))
      : Object.keys(body).flatMap((key) => {
          if (!key.startsWith("model_")) return [];
          const separator = key.indexOf("_", 6);
          return separator < 0
            ? []
            : [{ provider: key.slice(6, separator), model: key.slice(separator + 1) }];
        });
    if (models.length) await rest.triggerSttEval(models);
    return reply.redirect("/stt-eval", 303);
  });

  app.get("/stt-eval/runs/:runId", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const { runId } = z.object({ runId: z.coerce.number().int() }).parse(request.params);
    const data = await rest.getSttEvalRun(runId);
    return reply.view("stt-eval-run.eta", {
      ...pageContext(request, `STT Run ${runId} — Slovely Admin`),
      runId,
      models: Array.isArray(data.models) ? data.models : [],
      status: typeof data.status === "string" ? data.status : "completed",
    });
  });

  app.get("/stt-eval/runs/:runId/model/:provider/:model", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const params = z
      .object({ runId: z.coerce.number().int(), provider: z.string(), model: z.string() })
      .parse(request.params);
    const query = z
      .object({
        sort: z
          .enum(["audio", "correctness", "wer", "cer", "latency", "avg_logprob"])
          .default("audio"),
        direction: z.enum(["asc", "desc"]).default("asc"),
      })
      .parse(request.query);
    const data = await rest.getSttEvalModelItems(params.runId, params.provider, params.model);
    const rawItems = Array.isArray(data.items)
      ? data.items.filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object" && !Array.isArray(item)),
        )
      : [];
    const items = sortSttItems(rawItems.map(enrichSttItem), query.sort, query.direction);
    return reply.view("stt-eval-items.eta", {
      ...pageContext(request, "STT Transcriptions — Slovely Admin"),
      ...params,
      ...query,
      items,
    });
  });

  app.post("/stt-eval/items/:itemId/retest", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const { itemId } = z.object({ itemId: z.coerce.number().int() }).parse(request.params);
    const { csrf_token } = z.object({ csrf_token: z.string() }).parse(request.body);
    validateCsrf(sessionString(request.session.get("csrfToken")), csrf_token);
    await rest.retestSttEvalItem(itemId);
    return reply.redirect(request.headers.referer ?? "/stt-eval", 303);
  });

  app.get("/stt-eval/history/:provider/:model", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const params = z.object({ provider: z.string(), model: z.string() }).parse(request.params);
    const data = await rest.getSttModelHistory(params.provider, params.model);
    return reply.view("stt-eval-history.eta", {
      ...pageContext(request, "STT Evaluation History — Slovely Admin"),
      ...params,
      history: Array.isArray(data.history) ? data.history : [],
    });
  });

  app.get("/phrases", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    return reply.view("phrases.eta", {
      ...pageContext(request, "Phrase of the Day — Slovely Admin"),
      phrases: await rest.getPhrasesOfTheDay(),
    });
  });

  app.post("/phrases/trigger", async (request, reply) => {
    if (!sessionString(request.session.get("adminUser"))) return reply.redirect("/login");
    const { csrf_token } = z.object({ csrf_token: z.string() }).parse(request.body);
    validateCsrf(sessionString(request.session.get("csrfToken")), csrf_token);
    await rest.triggerPhraseOfTheDay();
    return reply.redirect("/phrases", 303);
  });
  return app;
}

function pageContext(request: { session: { get(key: string): unknown } }, title: string) {
  return {
    title,
    showNav: true,
    navLinks: OPERATOR_NAV_LINKS,
    csrfToken: sessionString(request.session.get("csrfToken")) ?? createCsrfToken(),
  };
}
