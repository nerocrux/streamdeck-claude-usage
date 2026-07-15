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

type Settings = {
  credentialsPath?: string;
  intervalSeconds?: number;
  warnThreshold?: number;
};

const DEFAULT_PATH = "\\\\wsl$\\Ubuntu\\home\\nerocrux\\.claude\\.credentials.json";
const MIN_INTERVAL = 30;

@action({ UUID: "com.nerocrux.claude-usage.usage" })
export class UsageAction extends SingletonAction<Settings> {
  private timers = new Map<string, NodeJS.Timeout>();
  // Cache of the last successfully fetched snapshot per action id, so that on a
  // transient "api" error we can keep showing (dimmed) real data instead of a
  // full-screen ERR. No test harness exists for this SDK-coupled action layer;
  // covered indirectly via render.ts unit tests for renderUsageStale.
  private lastGood = new Map<string, UsageSnapshot>();

  override async onWillAppear(ev: WillAppearEvent<Settings>): Promise<void> {
    await this.restart(ev.action.id, ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
    const t = this.timers.get(ev.action.id);
    if (t) clearInterval(t);
    this.timers.delete(ev.action.id);
    this.lastGood.delete(ev.action.id);
  }

  override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): Promise<void> {
    await this.restart(ev.action.id, ev.action, ev.payload.settings);
  }

  override async onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
    await this.refresh(ev.action.id, ev.action, ev.payload.settings);
  }

  private async restart(id: string, actionRef: { setImage(img: string): Promise<void> }, settings: Settings): Promise<void> {
    const old = this.timers.get(id);
    if (old) clearInterval(old);
    const interval = Math.max(MIN_INTERVAL, settings.intervalSeconds ?? 60) * 1000;
    this.timers.set(id, setInterval(() => void this.refresh(id, actionRef, settings), interval));
    await this.refresh(id, actionRef, settings);
  }

  private async refresh(id: string, actionRef: { setImage(img: string): Promise<void> }, settings: Settings): Promise<void> {
    const path = settings.credentialsPath?.trim() || DEFAULT_PATH;
    const warn = settings.warnThreshold ?? 20;
    try {
      const usage = await fetchUsage(path);
      this.lastGood.set(id, usage);
      await actionRef.setImage(renderUsage(usage, warn, Date.now()));
    } catch (e) {
      const kind = e instanceof UsageClientError ? e.kind : "api";
      const cached = this.lastGood.get(id);
      try {
        if (kind === "api" && cached) {
          await actionRef.setImage(renderUsageStale(cached, warn, Date.now()));
        } else {
          await actionRef.setImage(renderError(kind));
        }
      } catch {
        // fire-and-forget interval callback: never let a rejected setImage escape unhandled
      }
    }
  }
}
