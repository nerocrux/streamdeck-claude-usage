# Claude Usage Stream Deck プラグイン 設計書

日付: 2026-07-15

## 目的

RunCatNeo (macOS) と同様に、Claude Code のレートリミット残量を常時可視化する。
Stream Deck のキー 1 個に 5h ウィンドウと 7d ウィンドウの残トークン量（%）を表示する。

## 実行環境

- Stream Deck アプリは Windows ホストで動作。プラグインは同アプリの Node.js 20 ランタイムで動く。
- Claude Code は WSL (Ubuntu) 内で使用。credentials は WSL 側の
  `~/.claude/.credentials.json` にあり、Windows からは
  `\\wsl$\<distro>\home\nerocrux\.claude\.credentials.json` で読める。
- WSL 停止中はファイルが読めない → エラー表示にフォールバック。

## アーキテクチャ

構成: 公式 SDK (`@elgato/streamdeck`) + TypeScript の単一プラグイン
`com.nerocrux.claude-usage.sdPlugin`。常駐サービスなどは追加しない。

データフロー:

1. タイマー（既定 60 秒、設定可）またはキー押下で更新開始
2. credentials ファイルを読み `claudeAiOauth.accessToken` を取得
3. `GET https://api.anthropic.com/api/oauth/usage`
   （`Authorization: Bearer <token>`, `anthropic-beta: oauth-2025-04-20`）
4. レスポンスの `five_hour.utilization` / `seven_day.utilization` を取得
5. 残り % = 100 − utilization を canvas (144x144) に描画し `setImage`

トークンのリフレッシュは行わない（Claude Code 本体が更新するため、毎回ファイルを再読込するだけ）。

## 表示レイアウト

```
┌──────────┐
│ 5h   72% │
│ █████░░░ │
│    in 2h │
│ 7d   45% │
│ ███░░░░░ │
│    in 3d │
└──────────┘
```

- 残り % が閾値（既定 20%）未満のバーは赤、それ以外は緑系。
- 各バーの下に、リセットまでの残り時間を小さく表示（`resets_at` から算出。
  1時間未満は `in Xm`、48時間未満は `in Xh`、それ以上は `in Xd`、経過済みは `now`。
  `resets_at` が無い場合は非表示）。
- エラー時は「ERR」と短い理由（`NO FILE` / `TOKEN` / `API`）を表示。

## コンポーネント

- `src/plugin.ts` — エントリポイント、アクション登録
- `src/actions/usage-action.ts` — アクション本体（タイマー管理、settings 反映、押下で即更新）
- `src/usage-client.ts` — credentials 読込 + usage API 呼び出し（純粋なデータ層、テスト対象）
- `src/render.ts` — usage / エラー → PNG data URL 描画（テスト対象）
- `ui/property-inspector.html` — 設定画面

## 設定 (Property Inspector)

- credentials パス（既定: `\\wsl$\Ubuntu\home\nerocrux\.claude\.credentials.json`。
  初回は `wsl.exe -l -q` 相当の推測はせず、既定値をプレースホルダ表示するのみ）
- 更新間隔（秒、既定 60、最小 30）
- 警告閾値（%、既定 20）

## エラー処理

| 状況 | 表示 |
|---|---|
| credentials ファイル読込失敗（WSL 停止含む） | `ERR NO FILE` |
| accessToken 欠落 / API 401 | `ERR TOKEN` |
| API その他エラー / ネットワーク断 | `ERR API`（直前の値があれば薄色で保持） |

エラー時もタイマーは継続し、次回成功で自動復帰する。

## テスト

- `usage-client` のレスポンスパースと `render` のロジック（%計算・閾値色・エラー表示分岐）を vitest でユニットテスト。
- 実機確認は Windows 側で `streamdeck link` / `streamdeck restart` して手動で行う。

## スコープ外

- OAuth トークンのリフレッシュ
- コスト（$）集計、モデル別内訳
- macOS / Linux 版 Stream Deck 対応（パス既定値が違うだけなので設定で対応可能）
