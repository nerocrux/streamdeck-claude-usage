# Claude Usage Stream Deck プラグイン

Claude Code の 5時間/7日間のレート制限の残り時間をリアルタイムで Stream Deck キーに表示するプラグインです。

## 機能

- **リアルタイム表示**: Claude Code の 5h/7d レート制限の残り % をプログレスバー付きで表示
- **自動更新**: 設定した間隔（デフォルト 60 秒）で自動的に使用状況を更新
- **手動更新**: キー押下で即座に最新の使用状況を取得
- **警告閾値**: 残り % が設定値（デフォルト 20%）以下になるとハイライト
- **リセットカウントダウン**: 次のリセットまでの時間（例：「in 5h」）を表示
- **エラーハンドリング**: WSL 未起動やクレデンシャルエラー時に状態を表示

## 動作仕様

本プラグインは以下の流れで動作します：

1. **WSL クレデンシャル読み込み**: WSL ファイルシステム上の Claude CLI クレデンシャルファイルを読み込み
2. **Anthropic API 呼び出し**: OAuth アクセストークンを使用して使用状況 API を呼び出し
3. **使用状況計算**: 5h/7d レート制限の残り時間と % を計算
4. **表示**: プログレスバーと残り時間をキーに表示

### 重要
- トークンの自動更新はしません。Claude CLI が管理するトークンをそのまま使用します
- WSL ファイルシステムへのアクセスが必須です

## インストール

### 前提条件

- Windows 10 以上
- Stream Deck アプリケーション (6.5 以上)
- Node.js 20 以上
- WSL 2 がインストール済みで Ubuntu が稼働

### インストール手順

Windows の PowerShell で以下のコマンドを実行します：

```powershell
npm i -g @elgato/cli
streamdeck link \\wsl$\Ubuntu\home\nerocrux\Work\playground\streamdeck-claude-usage\com.nerocrux.claude-usage.sdPlugin
streamdeck restart com.nerocrux.claude-usage
```

#### WSL パス直リンクが失敗する場合の代替手順

```powershell
# プラグインパッケージを作成
streamdeck pack -i \\wsl$\Ubuntu\home\nerocrux\Work\playground\streamdeck-claude-usage\com.nerocrux.claude-usage.sdPlugin

# 生成された .streamDeckPlugin ファイルを Windows にコピーしてダブルクリックでインストール
```

## ビルド

ローカルでビルドする場合：

```bash
npm install
npm run build
```

ビルド結果は `com.nerocrux.claude-usage.sdPlugin/bin/plugin.js` に出力されます。

## テスト

```bash
npm test
```

## 設定

Stream Deck の Property Inspector（キーの設定パネル）で以下を調整できます：

| 項目 | 初期値 | 範囲 | 説明 |
|------|--------|------|------|
| **Credentials Path** | `\\wsl$\Ubuntu\home\nerocrux\.claude\.credentials.json` | - | WSL 上の Claude CLI クレデンシャルファイルパス。デフォルトは WSL Ubuntu ホームディレクトリの `.claude/.credentials.json` |
| **Update Interval (s)** | 60 | 30-600 | 使用状況を自動更新する間隔（秒）。キー押下時は即座に更新 |
| **Warn Threshold (%)** | 20 | 5-50 | 警告を表示する残り % の閾値。この値以下になるとキーがハイライト |

## トラブルシューティング

### `ERR NO FILE` と表示される

**原因**: WSL がシャットダウンされているか、クレデンシャルファイルが見つからない状態です。

**解決**:
1. WSL を起動：
   ```powershell
   wsl
   ```
2. クレデンシャルファイルが存在するか確認：
   ```bash
   ls -la ~/.claude/credentials.json
   ```
3. Property Inspector でクレデンシャルパスが正しいか確認
4. WSL 再起動後、プラグインは自動的に復帰します

### `ERR TOKEN` と表示される

**原因**: クレデンシャルファイルは存在するが、トークン情報が無効または期限切れです。

**解決**:
1. WSL で Claude CLI を再認証：
   ```bash
   claude login
   ```
2. Stream Deck キーを長押しするか、**Update Interval** に設定した時間後に自動更新されます

### `ERR API` と表示される

**原因**: Anthropic API の呼び出しに失敗しました。ネットワークエラーまたは API エラーの可能性があります。

**解決**:
1. ネットワーク接続を確認
2. WSL で API 呼び出しをテスト：
   ```bash
   # Claude CLI の使用状況コマンド（実装環境依存）
   ```
3. しばらく待ってから手動更新を試す（キー押下）

### キー押下で即座に更新されない

**原因**: 更新処理が実行中か、API 呼び出しが遅延しています。

**解決**:
- **Update Interval** を短くする（例：30 秒）
- ネットワーク接続を確認
- API レート制限に達していないか確認

## 開発

### プロジェクト構成

```
com.nerocrux.claude-usage.sdPlugin/
├── bin/
│   └── plugin.js              # コンパイル済みプラグインエントリーポイント
├── ui/
│   └── property-inspector.html # 設定UI
├── imgs/
│   └── [plugin & action icons]
└── manifest.json              # プラグインメタデータ

src/
├── plugin.ts                  # プラグインメインロジック
├── api.ts                     # Anthropic API 統合
└── ...

tests/
└── [test files]
```

### コンパイル

TypeScript は Rollup で JavaScript に変換され、`com.nerocrux.claude-usage.sdPlugin/bin/plugin.js` に出力されます。

```bash
npm run build
```

### ホットリロード（開発時）

プラグインをリンク状態でインストール後、ビルドしたファイルの変更は Stream Deck アプリで自動検出されます。必要に応じて再起動：

```powershell
streamdeck restart com.nerocrux.claude-usage
```

## ライセンス

ISC

## 参考

- [Elgato Stream Deck SDK](https://docs.elgato.com/docs/streaming-devices/stream-deck-sdk)
- [Anthropic API Documentation](https://docs.anthropic.com/)
