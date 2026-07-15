import { describe, it, expect } from "vitest";
import { Generations } from "../src/refresh-gate";

describe("Generations", () => {
  it("bump returns a token that is current until the next bump", () => {
    const g = new Generations();
    const gen = g.bump("a");
    expect(g.isCurrent("a", gen)).toBe(true);
    g.bump("a");
    expect(g.isCurrent("a", gen)).toBe(false);
  });

  it("tracks ids independently", () => {
    const g = new Generations();
    const genA = g.bump("a");
    const genB = g.bump("b");
    g.bump("a");
    expect(g.isCurrent("a", genA)).toBe(false);
    expect(g.isCurrent("b", genB)).toBe(true);
  });

  it("drop invalidates outstanding tokens", () => {
    const g = new Generations();
    const gen = g.bump("a");
    g.drop("a");
    expect(g.isCurrent("a", gen)).toBe(false);
  });

  it("a token from before drop stays stale even after a later bump", () => {
    const g = new Generations();
    const gen = g.bump("a");
    g.drop("a");
    g.bump("a");
    expect(g.isCurrent("a", gen)).toBe(false);
  });
});
