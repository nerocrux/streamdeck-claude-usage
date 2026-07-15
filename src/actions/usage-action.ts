import {
  action,
  KeyDownEvent,
  SingletonAction,
  WillAppearEvent,
  WillDisappearEvent,
  DidReceiveSettingsEvent
} from "@elgato/streamdeck";
import { fetchUsage, UsageClientError, type UsageSnapshot } from "../usage-client";
import { renderUsage, renderUsageStale, renderError } from "../render";
import { nextDelayMs } from "../backoff";
import { Generations } from "../refresh-gate";

type Settings = {
  credentialsPath?: string;
  intervalSeconds?: number;
  warnThreshold?: number;
};

const DEFAULT_PATH = "\\\\wsl$\\Ubuntu\\home\\nerocrux\\.claude\\.credentials.json";
const MIN_INTERVAL = 60;
const DEFAULT_INTERVAL = 180;

@action({ UUID: "com.nerocrux.claude-usage.usage" })
export class UsageAction extends SingletonAction<Settings> {
  private timers = new Map<string, NodeJS.Timeout>();
  // Cache of the last successfully fetched snapshot per action id, so that on a
  // transient "api" or "rate-limited" error we can keep showing (dimmed) real
  // data instead of a full-screen ERR.
  private lastGood = new Map<string, UsageSnapshot>();
  private consecutiveFailures = new Map<string, number>();
  // Invalidates in-flight refreshes: restart/onKeyDown/onWillDisappear bump the
  // generation, and a refresh that finds itself stale after an await aborts
  // without rendering, touching maps, or scheduling — preventing duplicate
  // timer chains and post-disappear resurrection. Logic tested in
  // tests/refresh-gate.test.ts; this SDK-coupled layer has no direct harness.
  private generations = new Generations();

  override async onWillAppear(ev: WillAppearEvent<Settings>): Promise<void> {
    await this.restart(ev.action.id, ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
    this.generations.drop(ev.action.id);
    this.clearTimer(ev.action.id);
    this.lastGood.delete(ev.action.id);
    this.consecutiveFailures.delete(ev.action.id);
  }

  override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): Promise<void> {
    await this.restart(ev.action.id, ev.action, ev.payload.settings);
  }

  override async onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
    // Manual "try now": invalidate any in-flight refresh and pending timer,
    // and reset the backoff so the next failure starts from the base interval.
    const gen = this.generations.bump(ev.action.id);
    this.clearTimer(ev.action.id);
    this.consecutiveFailures.delete(ev.action.id);
    await this.refresh(ev.action.id, gen, ev.action, ev.payload.settings);
  }

  private async restart(id: string, actionRef: { setImage(img: string): Promise<void> }, settings: Settings): Promise<void> {
    const gen = this.generations.bump(id);
    this.clearTimer(id);
    this.consecutiveFailures.delete(id);
    await this.refresh(id, gen, actionRef, settings);
  }

  private clearTimer(id: string): void {
    const t = this.timers.get(id);
    if (t) clearTimeout(t);
    this.timers.delete(id);
  }

  private getIntervalMs(settings: Settings): number {
    return Math.max(MIN_INTERVAL, settings.intervalSeconds ?? DEFAULT_INTERVAL) * 1000;
  }

  private scheduleNext(id: string, gen: number, actionRef: { setImage(img: string): Promise<void> }, settings: Settings, delayMs: number): void {
    this.clearTimer(id); // defensive: never leave two pending timers for one id
    const t = setTimeout(() => void this.refresh(id, gen, actionRef, settings), delayMs);
    this.timers.set(id, t);
  }

  private async refresh(id: string, gen: number, actionRef: { setImage(img: string): Promise<void> }, settings: Settings): Promise<void> {
    if (!this.generations.isCurrent(id, gen)) return;
    const path = settings.credentialsPath?.trim() || DEFAULT_PATH;
    const warn = settings.warnThreshold ?? 20;
    const intervalMs = this.getIntervalMs(settings);
    try {
      const usage = await fetchUsage(path);
      if (!this.generations.isCurrent(id, gen)) return;
      this.lastGood.set(id, usage);
      this.consecutiveFailures.delete(id);
      await actionRef.setImage(renderUsage(usage, warn, Date.now()));
      if (!this.generations.isCurrent(id, gen)) return;
      this.scheduleNext(id, gen, actionRef, settings, intervalMs);
    } catch (e) {
      if (!this.generations.isCurrent(id, gen)) return;
      const kind = e instanceof UsageClientError ? e.kind : "api";
      const retryAfterSeconds = e instanceof UsageClientError ? e.retryAfterSeconds : undefined;
      const cached = this.lastGood.get(id);
      try {
        if (kind === "rate-limited" && cached) {
          await actionRef.setImage(renderUsageStale(cached, warn, Date.now(), "LIMIT"));
        } else if (kind === "api" && cached) {
          await actionRef.setImage(renderUsageStale(cached, warn, Date.now(), "API!"));
        } else {
          await actionRef.setImage(renderError(kind));
        }
      } catch {
        // fire-and-forget timer callback: never let a rejected setImage escape unhandled
      }
      if (!this.generations.isCurrent(id, gen)) return;

      let delayMs = intervalMs;
      if (kind === "api" || kind === "rate-limited") {
        const failures = (this.consecutiveFailures.get(id) ?? 0) + 1;
        this.consecutiveFailures.set(id, failures);
        delayMs = nextDelayMs(failures, intervalMs, retryAfterSeconds !== undefined ? retryAfterSeconds * 1000 : undefined);
      } else {
        this.consecutiveFailures.delete(id);
      }
      this.scheduleNext(id, gen, actionRef, settings, delayMs);
    }
  }
}
