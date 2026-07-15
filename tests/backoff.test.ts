import { describe, it, expect } from "vitest";
import { nextDelayMs } from "../src/backoff";

describe("nextDelayMs", () => {
  it("returns baseMs on first failure", () => {
    expect(nextDelayMs(1, 180_000)).toBe(180_000);
  });

  it("doubles per additional consecutive failure", () => {
    expect(nextDelayMs(2, 180_000)).toBe(360_000);
    expect(nextDelayMs(3, 180_000)).toBe(720_000);
  });

  it("uses retryAfterMs when it exceeds the computed backoff", () => {
    expect(nextDelayMs(1, 180_000, 600_000)).toBe(600_000);
  });

  it("ignores retryAfterMs when the computed backoff is larger", () => {
    expect(nextDelayMs(3, 180_000, 1_000)).toBe(180_000 * 2 ** 2);
  });

  it("caps the delay at 30 minutes", () => {
    expect(nextDelayMs(20, 180_000)).toBe(1_800_000);
  });

  it("caps retryAfterMs at 30 minutes too", () => {
    expect(nextDelayMs(1, 180_000, 5_000_000)).toBe(1_800_000);
  });
});
