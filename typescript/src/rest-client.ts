import type { components, paths } from "./generated/api.js";

export type RuntimeConfigResponse = components["schemas"]["RuntimeConfigResponse"];
export type DashboardResponse = components["schemas"]["DashboardResponse"];
export type CostsResponse = components["schemas"]["CostsResponse"];
export type AnalyticsEventsResponse = components["schemas"]["AnalyticsEventsResponse"];
export type FeatureFlagPut = components["schemas"]["FeatureFlagPut"];
export type FeatureOverridePut = components["schemas"]["FeatureOverridePut"];
export type ExperimentPut = components["schemas"]["ExperimentPut"];
export type ExperimentVariantPut = components["schemas"]["ExperimentVariantPut"];
export type AuditLogResponse = components["schemas"]["AuditLogResponse"];
export type UserListResponse = components["schemas"]["UserListResponse"];
export type UserDetailResponse = components["schemas"]["UserDetailResponse"];
export type IntegrationErrorsResponse = components["schemas"]["IntegrationErrorsResponse"];
export type SttReportsResponse = components["schemas"]["SttReportsResponse"];
export type PhraseOfTheDayResponse = components["schemas"]["PhraseOfTheDayResponse"];

export type SttEvalRunsResponse = { runs: Record<string, unknown>[]; total: number };
export type SttEvalLatestResponse = { latest_evals: Record<string, unknown> };
export type SttEvalRunResponse = { models: Record<string, unknown>[]; status?: string };
export type SttEvalItemsResponse = { items: Record<string, unknown>[] };
export type SttEvalHistoryResponse = { history: Record<string, unknown>[] };

export const ADMIN_CONTRACT_PATHS = [
  "/v1/admin/runtime",
  "/v1/admin/dashboard",
  "/v1/admin/costs",
  "/v1/admin/analytics/events",
  "/v1/admin/feature-flags",
  "/v1/admin/feature-flags/{feature_key}",
  "/v1/admin/feature-flags/{feature_key}/archive",
  "/v1/admin/feature-flags/{feature_key}/overrides",
  "/v1/admin/experiments",
  "/v1/admin/experiments/{experiment_key}",
  "/v1/admin/experiments/{experiment_key}/variants",
  "/v1/admin/experiments/{experiment_key}/variants/{variant_key}",
  "/v1/admin/experiments/{experiment_key}/report",
  "/v1/admin/audit-log",
  "/v1/admin/users",
  "/v1/admin/users/{user_id}",
  "/v1/admin/users/{user_id}/ban",
  "/v1/admin/users/{user_id}/unban",
  "/v1/admin/users/{user_id}/subscription",
  "/v1/admin/users/{user_id}/subscription/revoke",
  "/v1/config",
  "/v1/config/metadata",
  "/v1/admin/integration-errors",
  "/v1/admin/stt-reports",
  "/v1/admin/stt-reports/{report_id}/process",
  "/v1/admin/stt-eval/run",
  "/v1/admin/stt-eval/runs",
  "/v1/admin/stt-eval/runs/{run_id}",
  "/v1/admin/stt-eval/runs/{run_id}/model/{provider_name}/{model_name}",
  "/v1/admin/stt-eval/items/{item_id}/retest",
  "/v1/admin/stt-eval/latest",
  "/v1/admin/stt-eval/history/{provider_name}/{model_name}",
  "/v1/admin/phrase-of-the-day",
  "/v1/admin/phrase-of-the-day/trigger",
] as const satisfies readonly (keyof paths)[];

export type AnalyticsFilters = {
  days: number;
  page: number;
  limit: number;
  eventName?: string;
  userId?: number;
  featureKey?: string;
  experimentKey?: string;
  variantKey?: string;
  sourceService?: string;
};

export interface AdminDataClient {
  getDashboard(): Promise<DashboardResponse>;
  getCosts(days: number): Promise<CostsResponse>;
  listAnalyticsEvents(filters: AnalyticsFilters): Promise<AnalyticsEventsResponse>;
  listFeatureFlags(): Promise<Record<string, unknown>[]>;
  putFeatureFlag(key: string, value: FeatureFlagPut): Promise<unknown>;
  archiveFeatureFlag(key: string): Promise<void>;
  listFeatureOverrides(key: string): Promise<Record<string, unknown>[]>;
  putFeatureOverride(key: string, value: FeatureOverridePut): Promise<unknown>;
  listExperiments(): Promise<Record<string, unknown>[]>;
  putExperiment(key: string, value: ExperimentPut): Promise<unknown>;
  listExperimentVariants(key: string): Promise<Record<string, unknown>[]>;
  putExperimentVariant(
    experimentKey: string,
    variantKey: string,
    value: ExperimentVariantPut,
  ): Promise<unknown>;
  getExperimentReport(key: string, days: number): Promise<Record<string, unknown>[]>;
  listAuditLog(filters: AuditFilters): Promise<AuditLogResponse>;
  listUsers(filters: UserFilters): Promise<UserListResponse>;
  getUserDetail(userId: number): Promise<UserDetailResponse | undefined>;
  banUser(userId: number, banType: string, banHours: number): Promise<void>;
  unbanUser(userId: number): Promise<void>;
  grantManualSubscription(userId: number, durationDays: number): Promise<void>;
  revokeManualSubscription(userId: number): Promise<void>;
  getRuntime(): Promise<RuntimeConfigResponse>;
  getConfig(): Promise<Record<string, string>>;
  getConfigMetadata(): Promise<Record<string, unknown>[]>;
  putConfig(values: Record<string, string>): Promise<void>;
  listIntegrationErrors(filters: IntegrationErrorFilters): Promise<IntegrationErrorsResponse>;
  listSttReports(
    status: string | undefined,
    page: number,
    limit: number,
  ): Promise<SttReportsResponse>;
  processSttReport(reportId: number): Promise<void>;
  listSttEvalRuns(page: number, limit: number): Promise<SttEvalRunsResponse>;
  getLatestSttEval(): Promise<SttEvalLatestResponse>;
  triggerSttEval(models: { provider: string; model: string }[]): Promise<unknown>;
  getSttEvalRun(runId: number): Promise<SttEvalRunResponse>;
  getSttEvalModelItems(
    runId: number,
    provider: string,
    model: string,
  ): Promise<SttEvalItemsResponse>;
  retestSttEvalItem(itemId: number): Promise<unknown>;
  getSttModelHistory(provider: string, model: string): Promise<SttEvalHistoryResponse>;
  getPhrasesOfTheDay(): Promise<PhraseOfTheDayResponse[]>;
  triggerPhraseOfTheDay(): Promise<unknown>;
}

export type IntegrationErrorFilters = {
  days: number;
  page: number;
  limit: number;
  step?: string;
};

export type UserFilters = {
  search: string;
  sort: string;
  order: "asc" | "desc";
  page: number;
  limit: number;
};

export type AuditFilters = {
  days: number;
  page: number;
  limit: number;
  targetType?: string;
  targetKey?: string;
  action?: string;
};

export class RestClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
  ) {
    super(message);
  }
}

export class AdminRestClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiToken: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  private async send<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await this.request(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${this.apiToken}`,
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
      signal: init.signal ?? AbortSignal.timeout(60_000),
    });
    const body: unknown = response.status === 204 ? undefined : await response.json();
    if (!response.ok)
      throw new RestClientError("Slovely REST request failed", response.status, body);
    return body as T;
  }

  getRuntime(): Promise<RuntimeConfigResponse> {
    return this.send<RuntimeConfigResponse>("/v1/admin/runtime");
  }

  getDashboard(): Promise<DashboardResponse> {
    return this.send<DashboardResponse>("/v1/admin/dashboard");
  }

  getCosts(days: number): Promise<CostsResponse> {
    const query = new URLSearchParams({ days: String(days) });
    return this.send<CostsResponse>(`/v1/admin/costs?${query.toString()}`);
  }

  listAnalyticsEvents(filters: AnalyticsFilters): Promise<AnalyticsEventsResponse> {
    const query = new URLSearchParams({
      days: String(filters.days),
      page: String(filters.page),
      limit: String(filters.limit),
    });
    const optional = {
      event_name: filters.eventName,
      user_id: filters.userId?.toString(),
      feature_key: filters.featureKey,
      experiment_key: filters.experimentKey,
      variant_key: filters.variantKey,
      source_service: filters.sourceService,
    };
    for (const [key, value] of Object.entries(optional)) if (value) query.set(key, value);
    return this.send<AnalyticsEventsResponse>(`/v1/admin/analytics/events?${query.toString()}`);
  }

  async listFeatureFlags(): Promise<Record<string, unknown>[]> {
    const result =
      await this.send<components["schemas"]["FeatureFlagsResponse"]>("/v1/admin/feature-flags");
    return result.flags;
  }

  putFeatureFlag(key: string, value: FeatureFlagPut): Promise<unknown> {
    return this.put(`/v1/admin/feature-flags/${encodeURIComponent(key)}`, value);
  }

  async archiveFeatureFlag(key: string): Promise<void> {
    await this.post(`/v1/admin/feature-flags/${encodeURIComponent(key)}/archive`);
  }

  async listFeatureOverrides(key: string): Promise<Record<string, unknown>[]> {
    const result = await this.send<components["schemas"]["FeatureOverridesResponse"]>(
      `/v1/admin/feature-flags/${encodeURIComponent(key)}/overrides`,
    );
    return result.overrides;
  }

  putFeatureOverride(key: string, value: FeatureOverridePut): Promise<unknown> {
    return this.put(`/v1/admin/feature-flags/${encodeURIComponent(key)}/overrides`, value);
  }

  async listExperiments(): Promise<Record<string, unknown>[]> {
    const result =
      await this.send<components["schemas"]["ExperimentsResponse"]>("/v1/admin/experiments");
    return result.experiments;
  }

  putExperiment(key: string, value: ExperimentPut): Promise<unknown> {
    return this.put(`/v1/admin/experiments/${encodeURIComponent(key)}`, value);
  }

  async listExperimentVariants(key: string): Promise<Record<string, unknown>[]> {
    const result = await this.send<components["schemas"]["ExperimentVariantsResponse"]>(
      `/v1/admin/experiments/${encodeURIComponent(key)}/variants`,
    );
    return result.variants;
  }

  putExperimentVariant(
    experimentKey: string,
    variantKey: string,
    value: ExperimentVariantPut,
  ): Promise<unknown> {
    return this.put(
      `/v1/admin/experiments/${encodeURIComponent(experimentKey)}/variants/${encodeURIComponent(variantKey)}`,
      value,
    );
  }

  async getExperimentReport(key: string, days: number): Promise<Record<string, unknown>[]> {
    const query = new URLSearchParams({ days: String(days) });
    const result = await this.send<components["schemas"]["ExperimentReportResponse"]>(
      `/v1/admin/experiments/${encodeURIComponent(key)}/report?${query.toString()}`,
    );
    return result.variants;
  }

  listAuditLog(filters: AuditFilters): Promise<AuditLogResponse> {
    const query = new URLSearchParams({
      days: String(filters.days),
      page: String(filters.page),
      limit: String(filters.limit),
    });
    if (filters.targetType) query.set("target_type", filters.targetType);
    if (filters.targetKey) query.set("target_key", filters.targetKey);
    if (filters.action) query.set("action", filters.action);
    return this.send<AuditLogResponse>(`/v1/admin/audit-log?${query.toString()}`);
  }

  listUsers(filters: UserFilters): Promise<UserListResponse> {
    const query = new URLSearchParams({
      search: filters.search,
      sort: filters.sort,
      order: filters.order,
      page: String(filters.page),
      limit: String(filters.limit),
    });
    return this.send<UserListResponse>(`/v1/admin/users?${query.toString()}`);
  }

  async getUserDetail(userId: number): Promise<UserDetailResponse | undefined> {
    try {
      return await this.send<UserDetailResponse>(`/v1/admin/users/${userId}`);
    } catch (error) {
      if (error instanceof RestClientError && error.status === 404) return undefined;
      throw error;
    }
  }

  async banUser(userId: number, banType: string, banHours: number): Promise<void> {
    await this.post(`/v1/admin/users/${userId}/ban`, {
      ban_type: banType,
      ban_hours: banHours,
    });
  }

  async unbanUser(userId: number): Promise<void> {
    await this.post(`/v1/admin/users/${userId}/unban`);
  }

  async grantManualSubscription(userId: number, durationDays: number): Promise<void> {
    await this.post(`/v1/admin/users/${userId}/subscription`, {
      duration_days: durationDays,
    });
  }

  async revokeManualSubscription(userId: number): Promise<void> {
    await this.post(`/v1/admin/users/${userId}/subscription/revoke`);
  }

  getConfig(): Promise<Record<string, string>> {
    return this.send<Record<string, string>>("/v1/config");
  }

  async getConfigMetadata(): Promise<Record<string, unknown>[]> {
    const result =
      await this.send<components["schemas"]["ConfigMetadataResponse"]>("/v1/config/metadata");
    return result.items;
  }

  async putConfig(values: Record<string, string>): Promise<void> {
    await this.put("/v1/config", { values });
  }

  listIntegrationErrors(filters: IntegrationErrorFilters): Promise<IntegrationErrorsResponse> {
    const query = new URLSearchParams({
      days: String(filters.days),
      page: String(filters.page),
      limit: String(filters.limit),
    });
    if (filters.step) query.set("step", filters.step);
    return this.send<IntegrationErrorsResponse>(`/v1/admin/integration-errors?${query.toString()}`);
  }

  listSttReports(
    status: string | undefined,
    page: number,
    limit: number,
  ): Promise<SttReportsResponse> {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (status) query.set("status", status);
    return this.send<SttReportsResponse>(`/v1/admin/stt-reports?${query.toString()}`);
  }

  async processSttReport(reportId: number): Promise<void> {
    await this.post(`/v1/admin/stt-reports/${reportId}/process`);
  }

  listSttEvalRuns(page: number, limit: number): Promise<SttEvalRunsResponse> {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    return this.send(`/v1/admin/stt-eval/runs?${query.toString()}`);
  }

  getLatestSttEval(): Promise<SttEvalLatestResponse> {
    return this.send("/v1/admin/stt-eval/latest");
  }

  triggerSttEval(models: { provider: string; model: string }[]): Promise<unknown> {
    return this.post("/v1/admin/stt-eval/run", { models });
  }

  getSttEvalRun(runId: number): Promise<SttEvalRunResponse> {
    return this.send(`/v1/admin/stt-eval/runs/${runId}`);
  }

  getSttEvalModelItems(
    runId: number,
    provider: string,
    model: string,
  ): Promise<SttEvalItemsResponse> {
    return this.send(
      `/v1/admin/stt-eval/runs/${runId}/model/${encodeURIComponent(provider)}/${encodeURIComponent(model)}`,
    );
  }

  retestSttEvalItem(itemId: number): Promise<unknown> {
    return this.post(`/v1/admin/stt-eval/items/${itemId}/retest`);
  }

  getSttModelHistory(provider: string, model: string): Promise<SttEvalHistoryResponse> {
    return this.send(
      `/v1/admin/stt-eval/history/${encodeURIComponent(provider)}/${encodeURIComponent(model)}`,
    );
  }

  async getPhrasesOfTheDay(): Promise<PhraseOfTheDayResponse[]> {
    const result = await this.send<components["schemas"]["PhraseOfTheDayListResponse"]>(
      "/v1/admin/phrase-of-the-day",
    );
    return result.phrases;
  }

  triggerPhraseOfTheDay(): Promise<unknown> {
    return this.post("/v1/admin/phrase-of-the-day/trigger?force=true");
  }

  get<T>(path: string): Promise<T> {
    return this.send<T>(path);
  }

  post<T>(path: string, body: unknown = {}): Promise<T> {
    return this.send<T>(path, { method: "POST", body: JSON.stringify(body) });
  }

  put<T>(path: string, body: unknown): Promise<T> {
    return this.send<T>(path, { method: "PUT", body: JSON.stringify(body) });
  }
}
