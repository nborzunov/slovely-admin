import { describe, expect, it, vi } from "vitest";

import { ADMIN_CONTRACT_PATHS, AdminRestClient, RestClientError } from "../src/rest-client.js";

describe("AdminRestClient", () => {
  it("authenticates service requests", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ bot_private: false }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = new AdminRestClient("http://rest:8080", "service-token", request);

    await client.getRuntime();

    const [url, init] = request.mock.calls[0] ?? [];
    expect(url).toBe("http://rest:8080/v1/admin/runtime");
    expect(init?.headers).toMatchObject({ authorization: "Bearer service-token" });
  });

  it("keeps every admin client route represented by the generated OpenAPI contract", () => {
    expect(ADMIN_CONTRACT_PATHS).toHaveLength(34);
    expect(new Set(ADMIN_CONTRACT_PATHS).size).toBe(ADMIN_CONTRACT_PATHS.length);
  });

  it("encodes query, path, and mutation contracts", async () => {
    const request = vi.fn<typeof fetch>().mockImplementation((input) => {
      const inputUrl =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(inputUrl);
      const payload = url.pathname.endsWith("/feature-flags")
        ? { flags: [] }
        : url.pathname.endsWith("/overrides")
          ? { overrides: [] }
          : url.pathname.endsWith("/experiments")
            ? { experiments: [] }
            : url.pathname.endsWith("/variants")
              ? { variants: [] }
              : url.pathname.endsWith("/report")
                ? { variants: [] }
                : url.pathname.endsWith("/metadata")
                  ? { items: [] }
                  : url.pathname.endsWith("/stt-reports")
                    ? { reports: [], total: 0 }
                    : url.pathname.endsWith("/phrase-of-the-day")
                      ? { phrases: [] }
                      : {};
      return Promise.resolve(
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    });
    const client = new AdminRestClient("http://rest:8080", "token", request);

    await client.listAnalyticsEvents({
      days: 30,
      page: 2,
      limit: 50,
      eventName: "message.sent",
      userId: 42,
      featureKey: "new/chat",
    });
    await client.putFeatureFlag("new/chat", {
      name: "New chat",
      description: "",
      enabled: true,
      rollout_percentage: 50,
      owner: "product",
      assignment_salt: "default",
    });
    await client.listFeatureFlags();
    await client.listFeatureOverrides("new/chat");
    await client.listExperiments();
    await client.listExperimentVariants("copy/test");
    await client.getExperimentReport("copy/test", 14);
    await client.getConfigMetadata();
    await client.listSttReports("pending", 3, 50);
    await client.getPhrasesOfTheDay();
    await client.banUser(42, "temporary", 24);

    const calls = request.mock.calls.map(([url, init]) => [
      typeof url === "string" ? url : url instanceof URL ? url.href : url.url,
      init?.method ?? "GET",
      init?.body,
    ]);
    expect(calls[0]?.[0]).toContain("event_name=message.sent");
    expect(calls[0]?.[0]).toContain("feature_key=new%2Fchat");
    expect(calls[1]).toEqual([
      "http://rest:8080/v1/admin/feature-flags/new%2Fchat",
      "PUT",
      expect.stringContaining('"rollout_percentage":50'),
    ]);
    expect(calls.at(-1)).toEqual([
      "http://rest:8080/v1/admin/users/42/ban",
      "POST",
      JSON.stringify({ ban_type: "temporary", ban_hours: 24 }),
    ]);
  });

  it("grants manual subscriptions through the admin API", async () => {
    const calls: Array<[string, string, string | undefined]> = [];
    const request = vi.fn<typeof fetch>().mockImplementation((url, init) => {
      calls.push([
        typeof url === "string" ? url : url instanceof URL ? url.href : url.url,
        init?.method ?? "GET",
        init?.body as string | undefined,
      ]);
      return Promise.resolve(new Response(undefined, { status: 204 }));
    });
    const client = new AdminRestClient("http://rest:8080", "token", request);
    await client.grantManualSubscription(42, 30);
    expect(calls.at(-1)).toEqual([
      "http://rest:8080/v1/admin/users/42/subscription",
      "POST",
      JSON.stringify({ duration_days: 30 }),
    ]);
  });

  it("normalizes REST errors and treats missing users as absent", async () => {
    const request = vi.fn<typeof fetch>().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ detail: "not found" }), {
          status: 404,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    const client = new AdminRestClient("http://rest:8080", "token", request);
    await expect(client.getUserDetail(404)).resolves.toBeUndefined();
    await expect(client.getDashboard()).rejects.toMatchObject<Partial<RestClientError>>({
      status: 404,
      body: { detail: "not found" },
    });
  });
});
