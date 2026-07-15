import { describe, it, expect } from "vitest";
import { parseCredentials, parseUsageResponse } from "../src/usage-client";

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
    expect(parseUsageResponse(body)).toEqual({ fiveHourRemaining: 72, sevenDayRemaining: 45 });
  });
  it("clamps to 0-100", () => {
    const body = { five_hour: { utilization: 120 }, seven_day: { utilization: -5 } };
    expect(parseUsageResponse(body)).toEqual({ fiveHourRemaining: 0, sevenDayRemaining: 100 });
  });
  it("throws on malformed body", () => {
    expect(() => parseUsageResponse({})).toThrowError();
  });
});
