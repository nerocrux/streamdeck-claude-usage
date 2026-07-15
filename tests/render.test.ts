import { describe, it, expect } from "vitest";
import { renderUsage, renderUsageStale, renderError, formatResetIn } from "../src/render";

function decode(dataUrl: string): string {
  expect(dataUrl.startsWith("data:image/svg+xml;base64,")).toBe(true);
  return Buffer.from(dataUrl.split(",")[1], "base64").toString("utf8");
}

const NOW = Date.parse("2026-07-15T00:00:00Z");
const snap = (over: Partial<Parameters<typeof renderUsage>[0]> = {}) => ({
  fiveHourRemaining: 72,
  sevenDayRemaining: 45,
  fiveHourResetsAt: "2026-07-15T02:00:00Z",
  sevenDayResetsAt: "2026-07-18T00:00:00Z",
  ...over
});

describe("formatResetIn", () => {
  it("formats minutes under an hour", () => {
    expect(formatResetIn("2026-07-15T00:35:00Z", NOW)).toBe("in 35m");
  });
  it("rounds up seconds into minutes so it never shows 0m early", () => {
    expect(formatResetIn("2026-07-15T00:01:30Z", NOW)).toBe("in 2m");
  });
  it("formats exact hours under a day without minutes", () => {
    expect(formatResetIn("2026-07-15T02:00:00Z", NOW)).toBe("in 2h");
  });
  it("formats hours plus minutes under a day", () => {
    expect(formatResetIn("2026-07-15T03:15:00Z", NOW)).toBe("in 3h 15m");
  });
  it("normalizes hour carry at the day boundary to 1d", () => {
    expect(formatResetIn("2026-07-15T23:59:59.001Z", NOW)).toBe("in 1d");
  });
  it("formats exact days at 24h and beyond without hours", () => {
    expect(formatResetIn("2026-07-18T00:00:00Z", NOW)).toBe("in 3d");
  });
  it("formats days plus hours at 24h and beyond", () => {
    expect(formatResetIn("2026-07-17T03:00:00Z", NOW)).toBe("in 2d 3h");
  });
  it("returns now when already passed", () => {
    expect(formatResetIn("2026-07-14T23:00:00Z", NOW)).toBe("now");
  });
  it("returns empty string for null", () => {
    expect(formatResetIn(null, NOW)).toBe("");
  });
});

describe("renderUsage", () => {
  it("shows both percentages and reset times", () => {
    const svg = decode(renderUsage(snap(), 20, NOW));
    expect(svg).toContain("5h");
    expect(svg).toContain("72%");
    expect(svg).toContain("7d");
    expect(svg).toContain("45%");
    expect(svg).toContain("in 2h");
    expect(svg).toContain("in 3d");
  });
  it("uses warning color below threshold", () => {
    const svg = decode(renderUsage(snap({ fiveHourRemaining: 10 }), 20, NOW));
    expect(svg).toContain("#e05555"); // 5h bar red
    expect(svg).toContain("#4caf7d"); // 7d bar green
  });
  it("omits reset text when resetsAt is null", () => {
    const svg = decode(renderUsage(snap({ fiveHourResetsAt: null, sevenDayResetsAt: null }), 20, NOW));
    expect(svg).not.toContain("in ");
  });
});

describe("renderUsageStale", () => {
  it("dims content and shows API marker while keeping percentages", () => {
    const svg = decode(renderUsageStale(snap(), 20, NOW, "API!"));
    expect(svg).toContain("opacity=\"0.45\"");
    expect(svg).toContain("API!");
    expect(svg).toContain("72%");
    expect(svg).toContain("45%");
  });
  it("shows the LIMIT marker when rate-limited", () => {
    const svg = decode(renderUsageStale(snap(), 20, NOW, "LIMIT"));
    expect(svg).toContain("LIMIT");
  });
  it("still applies warning color below threshold", () => {
    const svg = decode(renderUsageStale(snap({ fiveHourRemaining: 10 }), 20, NOW, "API!"));
    expect(svg).toContain("#e05555");
    expect(svg).toContain("#4caf7d");
  });
});

describe("renderError", () => {
  it("shows error label", () => {
    const svg = decode(renderError("no-file"));
    expect(svg).toContain("ERR");
    expect(svg).toContain("NO FILE");
  });
  it("shows LIMIT label for rate-limited", () => {
    const svg = decode(renderError("rate-limited"));
    expect(svg).toContain("LIMIT");
  });
});
