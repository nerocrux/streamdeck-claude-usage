import { describe, it, expect, vi, afterEach } from "vitest";
import { parseCredentials, parseUsageResponse, fetchUsage, UsageClientError } from "../src/usage-client";
import { writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("parseCredentials", () => {
  it("extracts accessToken", () => {
    const json = JSON.stringify({ claudeAiOauth: { accessToken: "sk-ant-oat-xxx" } });
    expect(parseCredentials(json)).toBe("sk-ant-oat-xxx");
  });
  it("throws token error when missing", () => {
    expect(() => parseCredentials("{}")).toThrowError(/token/i);
  });
});

describe("parseUsageResponse", () => {
  it("converts utilization to remaining percentage", () => {
    const body = {
      five_hour: { utilization: 28, resets_at: "2026-07-15T10:00:00Z" },
      seven_day: { utilization: 55.4, resets_at: "2026-07-20T10:00:00Z" }
    };
    expect(parseUsageResponse(body)).toEqual({
      fiveHourRemaining: 72,
      sevenDayRemaining: 45,
      fiveHourResetsAt: "2026-07-15T10:00:00Z",
      sevenDayResetsAt: "2026-07-20T10:00:00Z"
    });
  });
  it("clamps to 0-100", () => {
    const body = { five_hour: { utilization: 120 }, seven_day: { utilization: -5 } };
    expect(parseUsageResponse(body)).toEqual({
      fiveHourRemaining: 0,
      sevenDayRemaining: 100,
      fiveHourResetsAt: null,
      sevenDayResetsAt: null
    });
  });
  it("returns null when resets_at is missing or not a string", () => {
    const body = {
      five_hour: { utilization: 10, resets_at: 12345 },
      seven_day: { utilization: 20 }
    };
    const snap = parseUsageResponse(body);
    expect(snap.fiveHourResetsAt).toBeNull();
    expect(snap.sevenDayResetsAt).toBeNull();
  });
  it("throws on malformed body", () => {
    expect(() => parseUsageResponse({})).toThrowError();
  });
});

describe("fetchUsage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws UsageClientError with kind 'api' when 2xx body is not JSON", async () => {
    const dir = await mkdtemp(join(tmpdir(), "usage-client-test-"));
    const credPath = join(dir, ".credentials.json");
    await writeFile(credPath, JSON.stringify({ claudeAiOauth: { accessToken: "sk-ant-oat-test" } }));

    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>not json</html>", {
      status: 200,
      headers: { "content-type": "text/html" }
    })));

    const err = await fetchUsage(credPath).catch((e) => e);
    expect(err).toBeInstanceOf(UsageClientError);
    expect(err.kind).toBe("api");
    expect(err.name).toBe("UsageClientError");
  });

  it("throws UsageClientError with kind 'rate-limited' and retryAfterSeconds on 429 with Retry-After", async () => {
    const dir = await mkdtemp(join(tmpdir(), "usage-client-test-"));
    const credPath = join(dir, ".credentials.json");
    await writeFile(credPath, JSON.stringify({ claudeAiOauth: { accessToken: "sk-ant-oat-test" } }));

    vi.stubGlobal("fetch", vi.fn(async () => new Response("rate limited", {
      status: 429,
      headers: { "Retry-After": "30" }
    })));

    const err = await fetchUsage(credPath).catch((e) => e);
    expect(err).toBeInstanceOf(UsageClientError);
    expect(err.kind).toBe("rate-limited");
    expect(err.retryAfterSeconds).toBe(30);
  });

  it("throws UsageClientError with kind 'rate-limited' and no retryAfterSeconds when header absent", async () => {
    const dir = await mkdtemp(join(tmpdir(), "usage-client-test-"));
    const credPath = join(dir, ".credentials.json");
    await writeFile(credPath, JSON.stringify({ claudeAiOauth: { accessToken: "sk-ant-oat-test" } }));

    vi.stubGlobal("fetch", vi.fn(async () => new Response("rate limited", {
      status: 429
    })));

    const err = await fetchUsage(credPath).catch((e) => e);
    expect(err).toBeInstanceOf(UsageClientError);
    expect(err.kind).toBe("rate-limited");
    expect(err.retryAfterSeconds).toBeUndefined();
  });
});
