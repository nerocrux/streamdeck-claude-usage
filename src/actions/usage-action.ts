import {
  action,
  KeyDownEvent,
  SingletonAction,
  WillAppearEvent,
  WillDisappearEvent,
  DidReceiveSettingsEvent
} from "@elgato/streamdeck";
import { fetchUsage, UsageClientError } from "../usage-client";
import { renderUsage, renderError } from "../render";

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

  override async onWillAppear(ev: WillAppearEvent<Settings>): Promise<void> {
    await this.restart(ev.action.id, ev.action, ev.payload.settings);
  }

  override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
    const t = this.timers.get(ev.action.id);
    if (t) clearInterval(t);
    this.timers.delete(ev.action.id);
  }

  override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): Promise<void> {
    await this.restart(ev.action.id, ev.action, ev.payload.settings);
  }

  override async onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
    await this.refresh(ev.action, ev.payload.settings);
  }

  private async restart(id: string, actionRef: { setImage(img: string): Promise<void> }, settings: Settings): Promise<void> {
    const old = this.timers.get(id);
    if (old) clearInterval(old);
    const interval = Math.max(MIN_INTERVAL, settings.intervalSeconds ?? 60) * 1000;
    this.timers.set(id, setInterval(() => void this.refresh(actionRef, settings), interval));
    await this.refresh(actionRef, settings);
  }

  private async refresh(actionRef: { setImage(img: string): Promise<void> }, settings: Settings): Promise<void> {
    const path = settings.credentialsPath?.trim() || DEFAULT_PATH;
    const warn = settings.warnThreshold ?? 20;
    try {
      const usage = await fetchUsage(path);
      await actionRef.setImage(renderUsage(usage, warn, Date.now()));
    } catch (e) {
      const kind = e instanceof UsageClientError ? e.kind : "api";
      await actionRef.setImage(renderError(kind));
    }
  }
}
