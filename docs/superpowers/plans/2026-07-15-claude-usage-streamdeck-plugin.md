# Claude Usage Stream Deck Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stream Deck のキー 1 個に Claude Code の 5h / 7d レートリミット残量（%）をバー付きで表示するプラグインを作る。

**Architecture:** 公式 `@elgato/streamdeck` SDK（Node.js 20）の単一アクションプラグイン。タイマーで WSL 内の `~/.claude/.credentials.json` を読み、Anthropic OAuth usage API を叩き、SVG を生成して `setImage` する。データ層（usage-client）と描画層（render）は SDK 非依存の純関数にして vitest でテストする。

**Tech Stack:** TypeScript, @elgato/streamdeck v1, @elgato/cli (ビルド/リンク), rollup（cli 既定）, vitest

## Global Constraints

- プラグイン UUID: `com.nerocrux.claude-usage`
- Node.js 20 ランタイム（manifest の `Nodejs.Version: "20"`）
- 描画はネイティブ依存なし（canvas 系ライブラリ禁止、SVG 文字列のみ）
- OAuth トークンのリフレッシュは実装しない（ファイル再読込のみ）
- 既定値: credentials パス `\\wsl$\Ubuntu\home\nerocrux\.claude\.credentials.json`、更新間隔 60 秒（最小 30）、警告閾値 20%
- 開発は WSL 内で行い、実機テストのみ Windows 側で行う（コミットは WSL）

---

### Task 1: プロジェクト scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `rollup.config.mjs`, `.gitignore`
- Create: `com.nerocrux.claude-usage.sdPlugin/manifest.json`
- Create: `src/plugin.ts`（空に近いエントリ）

**Interfaces:**
- Produces: ビルドコマンド `npm run build` → `com.nerocrux.claude-usage.sdPlugin/bin/plugin.js`

- [ ] **Step 1: npm 初期化と依存導入**

```bash
npm init -y
npm i @elgato/streamdeck
npm i -D typescript rollup @rollup/plugin-typescript @rollup/plugin-node-resolve @rollup/plugin-commonjs tslib vitest
```

- [ ] **Step 2: 設定ファイル作成**

`tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler",
    "strict": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["src"]
}
```

`rollup.config.mjs`:
```js
import typescript from "@rollup/plugin-typescript";
import nodeResolve from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";

export default {
  input: "src/plugin.ts",
  output: {
    file: "com.nerocrux.claude-usage.sdPlugin/bin/plugin.js",
    format: "es",
    sourcemap: false
  },
  plugins: [typescript(), nodeResolve({ preferBuiltins: true }), commonjs()],
  external: ["ws"]
};
```

注: `@elgato/streamdeck` は `ws` に依存する。external にした場合は `ws` を sdPlugin 側に同梱できないため、external を外してバンドルに含めること（`external: []` にする）。まず `external: []` で試す。

`package.json` の scripts:
```json
{
  "scripts": {
    "build": "rollup -c",
    "test": "vitest run"
  },
  "type": "module"
}
```

`.gitignore`:
```
node_modules/
com.nerocrux.claude-usage.sdPlugin/bin/
```

- [ ] **Step 3: manifest.json 作成**

`com.nerocrux.claude-usage.sdPlugin/manifest.json`:
```json
{
  "$schema": "https://schemas.elgato.com/streamdeck/plugins/manifest.json",
  "UUID": "com.nerocrux.claude-usage",
  "Name": "Claude Usage",
  "Version": "0.1.0.0",
  "Author": "nerocrux",
  "Description": "Shows remaining Claude Code 5h/7d rate limit percentage",
  "Icon": "imgs/plugin-icon",
  "SDKVersion": 2,
  "Software": { "MinimumVersion": "6.5" },
  "OS": [{ "Platform": "windows", "MinimumVersion": "10" }],
  "Nodejs": { "Version": "20", "Debug": "disabled" },
  "CodePath": "bin/plugin.js",
  "Actions": [
    {
      "UUID": "com.nerocrux.claude-usage.usage",
      "Name": "Claude Usage",
      "Icon": "imgs/action-icon",
      "Tooltip": "Remaining 5h/7d Claude rate limit",
      "PropertyInspectorPath": "ui/property-inspector.html",
      "Controllers": ["Keypad"],
      "States": [{ "Image": "imgs/action-icon" }]
    }
  ]
}
```

アイコン: `com.nerocrux.claude-usage.sdPlugin/imgs/` に `plugin-icon.svg` と `action-icon.svg` を作る（単純な "C%" テキストの 72x72 SVG でよい）。

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72"><rect width="72" height="72" rx="12" fill="#1a1a2e"/><text x="36" y="46" font-family="sans-serif" font-size="28" fill="#e8945a" text-anchor="middle">C%</text></svg>
```

- [ ] **Step 4: 仮エントリ `src/plugin.ts`**

```ts
import streamDeck from "@elgato/streamdeck";
streamDeck.connect();
```

- [ ] **Step 5: ビルド確認**

Run: `npm run build`
Expected: `com.nerocrux.claude-usage.sdPlugin/bin/plugin.js` が生成される

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "chore: scaffold Stream Deck plugin project"
```

---

### Task 2: usage-client（credentials 読込 + usage API）

**Files:**
- Create: `src/usage-client.ts`
- Test: `tests/usage-client.test.ts`

**Interfaces:**
- Produces:
  - `type UsageSnapshot = { fiveHourRemaining: number; sevenDayRemaining: number; fiveHourResetsAt: string | null; sevenDayResetsAt: string | null }`（% は 0–100 の整数、resetsAt は API の `resets_at` ISO 文字列そのまま・欠落時 null）
  - `type UsageError = { kind: "no-file" | "token" | "api" }`
  - `parseCredentials(json: string): string`（accessToken を返す。欠落時 throw `TokenError`）
  - `parseUsageResponse(body: unknown): UsageSnapshot`（不正形状で throw）
  - `fetchUsage(credentialsPath: string): Promise<UsageSnapshot>`（失敗は `UsageClientError`（`kind` プロパティ付き Error）を throw）

- [ ] **Step 1: 失敗するテストを書く** — `tests/usage-client.test.ts`

```ts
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
```

- [ ] **Step 2: テストが失敗することを確認**

Run: `npx vitest run tests/usage-client.test.ts`
Expected: FAIL（モジュール未実装）

- [ ] **Step 3: 実装** — `src/usage-client.ts`

```ts
import { readFile } from "node:fs/promises";

export type UsageSnapshot = { fiveHourRemaining: number; sevenDayRemaining: number };
export type UsageErrorKind = "no-file" | "token" | "api";

export class UsageClientError extends Error {
  constructor(public kind: UsageErrorKind, message: string) {
    super(message);
  }
}

export function parseCredentials(json: string): string {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new UsageClientError("token", "credentials is not valid JSON (token)");
  }
  const token = (data as any)?.claudeAiOauth?.accessToken;
  if (typeof token !== "string" || token.length === 0) {
    throw new UsageClientError("token", "accessToken not found (token)");
  }
  return token;
}

function toRemaining(utilization: unknown): number {
  if (typeof utilization !== "number" || Number.isNaN(utilization)) {
    throw new UsageClientError("api", "utilization missing in usage response");
  }
  return Math.round(Math.min(100, Math.max(0, 100 - utilization)));
}

export function parseUsageResponse(body: unknown): UsageSnapshot {
  const b = body as any;
  return {
    fiveHourRemaining: toRemaining(b?.five_hour?.utilization),
    sevenDayRemaining: toRemaining(b?.seven_day?.utilization)
  };
}

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";

export async function fetchUsage(credentialsPath: string): Promise<UsageSnapshot> {
  let json: string;
  try {
    json = await readFile(credentialsPath, "utf8");
  } catch (e) {
    throw new UsageClientError("no-file", `cannot read ${credentialsPath}: ${e}`);
  }
  const token = parseCredentials(json);
  let res: Response;
  try {
    res = await fetch(USAGE_URL, {
      headers: {
        Authorization: `Bearer ${token}`,
        "anthropic-beta": "oauth-2025-04-20"
      }
    });
  } catch (e) {
    throw new UsageClientError("api", `network error: ${e}`);
  }
  if (res.status === 401 || res.status === 403) {
    throw new UsageClientError("token", `auth failed: ${res.status}`);
  }
  if (!res.ok) {
    throw new UsageClientError("api", `usage API returned ${res.status}`);
  }
  return parseUsageResponse(await res.json());
}
```

- [ ] **Step 4: テストが通ることを確認**

Run: `npx vitest run tests/usage-client.test.ts`
Expected: PASS（5 tests）

- [ ] **Step 5: 実データで形状確認（WSL 内で 1 回だけ手動実行）**

```bash
node -e '
const fs = require("fs");
const t = JSON.parse(fs.readFileSync(process.env.HOME + "/.claude/.credentials.json", "utf8")).claudeAiOauth.accessToken;
fetch("https://api.anthropic.com/api/oauth/usage", { headers: { Authorization: "Bearer " + t, "anthropic-beta": "oauth-2025-04-20" } }).then(r => r.json()).then(b => console.log(JSON.stringify(b, null, 2)));
'
```

Expected: `five_hour.utilization` / `seven_day.utilization` を含む JSON。
**フィールド名が違う場合**（例: `resets_at` のネストや `utilization` が 0–1 の小数）は、実レスポンスに合わせて `parseUsageResponse` とテストのフィクスチャを修正してからコミットする。0–1 小数だった場合は `100 - utilization * 100` に変える。

- [ ] **Step 6: Commit**

```bash
git add src/usage-client.ts tests/usage-client.test.ts
git commit -m "feat: add usage client for Claude OAuth usage API"
```

---

### Task 3: render（SVG 描画）

**Files:**
- Create: `src/render.ts`
- Test: `tests/render.test.ts`

**Interfaces:**
- Consumes: `UsageSnapshot`（`fiveHourResetsAt` / `sevenDayResetsAt`: ISO 文字列 | null を含む）、`UsageErrorKind`（Task 2）
- Produces:
  - `formatResetIn(resetsAt: string | null, nowMs: number): string` — `"in 35m"` / `"in 2h"` / `"in 3d"` / `"now"` / `""`（null 時）
  - `renderUsage(u: UsageSnapshot, warnThreshold: number, nowMs: number): string` — `data:image/svg+xml;base64,...` を返す
  - `renderError(kind: UsageErrorKind): string` — 同上

- [ ] **Step 1: 失敗するテストを書く** — `tests/render.test.ts`

```ts
import { describe, it, expect } from "vitest";
import { renderUsage, renderError, formatResetIn } from "../src/render";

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
  it("formats hours under 48h", () => {
    expect(formatResetIn("2026-07-15T02:00:00Z", NOW)).toBe("in 2h");
  });
  it("formats days at 48h and beyond", () => {
    expect(formatResetIn("2026-07-18T00:00:00Z", NOW)).toBe("in 3d");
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

describe("renderError", () => {
  it("shows error label", () => {
    const svg = decode(renderError("no-file"));
    expect(svg).toContain("ERR");
    expect(svg).toContain("NO FILE");
  });
});
```

- [ ] **Step 2: テストが失敗することを確認**

Run: `npx vitest run tests/render.test.ts`
Expected: FAIL

- [ ] **Step 3: 実装** — `src/render.ts`

```ts
import type { UsageSnapshot, UsageErrorKind } from "./usage-client";

const W = 144;
const GREEN = "#4caf7d";
const RED = "#e05555";
const BG = "#1a1a2e";
const FG = "#eeeeee";
const DIM = "#9999aa";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function formatResetIn(resetsAt: string | null, nowMs: number): string {
  if (!resetsAt) return "";
  const diff = Date.parse(resetsAt) - nowMs;
  if (Number.isNaN(diff)) return "";
  if (diff <= 0) return "now";
  if (diff < HOUR) return `in ${Math.ceil(diff / MIN)}m`;
  if (diff < 48 * HOUR) return `in ${Math.ceil(diff / HOUR)}h`;
  return `in ${Math.ceil(diff / DAY)}d`;
}

function bar(y: number, remaining: number, warnThreshold: number): string {
  const color = remaining < warnThreshold ? RED : GREEN;
  const width = Math.round((W - 24) * remaining / 100);
  return (
    `<rect x="12" y="${y}" width="${W - 24}" height="12" rx="4" fill="#333350"/>` +
    `<rect x="12" y="${y}" width="${width}" height="12" rx="4" fill="${color}"/>`
  );
}

function toDataUrl(inner: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}">` +
    `<rect width="${W}" height="${W}" fill="${BG}"/>` + inner + `</svg>`;
  return "data:image/svg+xml;base64," + Buffer.from(svg, "utf8").toString("base64");
}

const FONT = `font-family="sans-serif" font-weight="bold"`;

function row(labelY: number, barY: number, resetY: number, label: string, remaining: number, resetsAt: string | null, warnThreshold: number, nowMs: number): string {
  const reset = formatResetIn(resetsAt, nowMs);
  return (
    `<text x="12" y="${labelY}" ${FONT} font-size="20" fill="${FG}">${label}</text>` +
    `<text x="${W - 12}" y="${labelY}" ${FONT} font-size="20" fill="${FG}" text-anchor="end">${remaining}%</text>` +
    bar(barY, remaining, warnThreshold) +
    (reset ? `<text x="${W - 12}" y="${resetY}" font-family="sans-serif" font-size="13" fill="${DIM}" text-anchor="end">${reset}</text>` : "")
  );
}

export function renderUsage(u: UsageSnapshot, warnThreshold: number, nowMs: number): string {
  return toDataUrl(
    row(26, 34, 62, "5h", u.fiveHourRemaining, u.fiveHourResetsAt, warnThreshold, nowMs) +
    row(96, 104, 132, "7d", u.sevenDayRemaining, u.sevenDayResetsAt, warnThreshold, nowMs)
  );
}

const ERROR_LABELS: Record<UsageErrorKind, string> = {
  "no-file": "NO FILE",
  token: "TOKEN",
  api: "API"
};

export function renderError(kind: UsageErrorKind): string {
  return toDataUrl(
    `<text x="${W / 2}" y="64" ${FONT} font-size="34" fill="${RED}" text-anchor="middle">ERR</text>` +
    `<text x="${W / 2}" y="98" ${FONT} font-size="20" fill="${FG}" text-anchor="middle">${ERROR_LABELS[kind]}</text>`
  );
}
```

- [ ] **Step 4: テストが通ることを確認**

Run: `npx vitest run tests/render.test.ts`
Expected: PASS（3 tests）

- [ ] **Step 5: Commit**

```bash
git add src/render.ts tests/render.test.ts
git commit -m "feat: add SVG renderer for usage display"
```

---

### Task 4: アクション本体とエントリポイント

**Files:**
- Create: `src/actions/usage-action.ts`
- Modify: `src/plugin.ts`

**Interfaces:**
- Consumes: `fetchUsage`, `UsageClientError`（Task 2）、`renderUsage`, `renderError`（Task 3）
- Produces: settings 型 `{ credentialsPath?: string; intervalSeconds?: number; warnThreshold?: number }`（Property Inspector が同じキー名を使う）

- [ ] **Step 1: 実装** — `src/actions/usage-action.ts`

```ts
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
```

- [ ] **Step 2: エントリポイント更新** — `src/plugin.ts`

```ts
import streamDeck from "@elgato/streamdeck";
import { UsageAction } from "./actions/usage-action";

streamDeck.actions.registerAction(new UsageAction());
streamDeck.connect();
```

- [ ] **Step 3: ビルドとテスト全体を確認**

Run: `npm run build && npm test`
Expected: ビルド成功、全テスト PASS
注: デコレータでビルドが失敗する場合は `tsconfig.json` に `"experimentalDecorators": true` を追加する。

- [ ] **Step 4: Commit**

```bash
git add src/ && git commit -m "feat: add usage action with polling and key-press refresh"
```

---

### Task 5: Property Inspector

**Files:**
- Create: `com.nerocrux.claude-usage.sdPlugin/ui/property-inspector.html`

**Interfaces:**
- Consumes: Settings のキー名 `credentialsPath` / `intervalSeconds` / `warnThreshold`（Task 4）

- [ ] **Step 1: 実装** — `ui/property-inspector.html`

Elgato 提供の `sdpi-components` を使う。CDN 直接参照はしない（SRI なしの外部スクリプトは CDN 侵害リスクがあるため）。まずファイルをローカルに同梱する:

```bash
curl -fsSL https://sdpi-components.dev/releases/v4/sdpi-components.js \
  -o com.nerocrux.claude-usage.sdPlugin/ui/sdpi-components.js
```

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <script src="sdpi-components.js"></script>
</head>
<body>
  <sdpi-item label="Credentials Path">
    <sdpi-textfield setting="credentialsPath"
      placeholder="\\wsl$\Ubuntu\home\nerocrux\.claude\.credentials.json"></sdpi-textfield>
  </sdpi-item>
  <sdpi-item label="Interval (sec)">
    <sdpi-range setting="intervalSeconds" min="30" max="600" step="30" default="60" showvalue></sdpi-range>
  </sdpi-item>
  <sdpi-item label="Warn Threshold (%)">
    <sdpi-range setting="warnThreshold" min="5" max="50" step="5" default="20" showvalue></sdpi-range>
  </sdpi-item>
</body>
</html>
```

- [ ] **Step 2: Commit**

```bash
git add com.nerocrux.claude-usage.sdPlugin/ui/
git commit -m "feat: add property inspector for settings"
```

---

### Task 6: 実機インストールと手動確認（Windows 側）

**Files:** なし（手動手順）

- [ ] **Step 1: Windows 側から plugin をリンク**

Windows の PowerShell で（Stream Deck アプリと Node.js 20+ が必要）:

```powershell
npm i -g @elgato/cli
streamdeck link \\wsl$\Ubuntu\home\nerocrux\Work\playground\streamdeck-claude-usage\com.nerocrux.claude-usage.sdPlugin
streamdeck restart com.nerocrux.claude-usage
```

注: WSL パス直リンクで問題が出る場合は、`streamdeck pack` で `.streamDeckPlugin` を作って Windows 側にコピーしダブルクリックでインストールする。

- [ ] **Step 2: 手動確認チェックリスト**

- キーに 5h / 7d の残り % とバーが表示される
- キー押下で即時更新される
- Property Inspector で間隔・閾値・パスを変更すると反映される
- WSL を `wsl --shutdown` した状態で `ERR NO FILE` になり、WSL 再起動後に自動復帰する

- [ ] **Step 3: README 追記とコミット**

`README.md` にインストール手順（上記 PowerShell コマンド）と設定項目を記載。

```bash
git add README.md && git commit -m "docs: add install and usage instructions"
```
