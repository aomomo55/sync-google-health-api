# Architecture Decision Records

このプロジェクトの設計上の判断と、その経緯を記録する。

| No. | タイトル | ステータス |
|---|---|---|
| [0001](0001-health-connect-as-data-source.md) | 健康データの取得元を Health Connect + 自作 Android アプリにする | 採用 |
| [0002](0002-deploy-to-flyio.md) | サーバーのデプロイ先を Vercel から fly.io に変更する | 採用（LiveSync CLI と永続ボリュームを使う点を 0007 で更新） |
| [0003](0003-livesync-cli-for-obsidian-writes.md) | Obsidian への書き込みに公式 Self-hosted LiveSync CLI を使う | 置き換え済み（0007） |
| [0004](0004-remote-mcp-with-oauth.md) | Claude との接続をリモート MCP サーバー + OAuth にする | 置き換え済み（0007） |
| [0005](0005-store-health-data-in-couchdb.md) | 健康データを既存 CouchDB の別データベースに保存する | 採用 |
| [0006](0006-server-rendered-notes-from-notion-layout.md) | ノートはサーバーが生成し、Notion のダッシュボード構成を移植する | 採用 |
| [0007](0007-write-via-obsidian-sync-mcp.md) | Vault への書き込みと Claude との接続を obsidian-sync-mcp に任せる | 採用 |
| [0008](0008-android-app-health-connect-mapping.md) | Android アプリの送信方式と Health Connect の項目の対応 | 採用（送信の間隔を 0021 で更新） |
| [0009](0009-protect-daily-note-memo.md) | 日次ノートのメモ欄を消さないよう、不在の判定とマーカーの無いノートの扱いを厳しくする | 採用 |
| [0010](0010-pin-dependencies-and-dependabot.md) | CI・ビルドの依存を固定し、Dependabot で月に一度更新する | 採用（一部を 0014・0023・0031 で更新） |
| [0011](0011-android-release-signing.md) | Android アプリのリリース署名は仕組みだけを用意し、鍵は利用者が管理する | 採用 |
| [0012](0012-input-validation-and-error-exposure.md) | 受信データの上限と、応答に載せるエラー文の範囲を決める | 採用 |
| [0013](0013-merge-split-sleep-sessions.md) | 間隔が 2 時間以内の睡眠セッションを一晩の睡眠に結合する | 採用 |
| [0014](0014-node-24-and-corepack-from-npm.md) | サーバーの Node を 24 にし、corepack は npm で固定版を入れる | 採用（Node の版を 0036 で更新） |
| [0015](0015-backup-health-db-to-google-drive.md) | health DB をサーバーが暗号化して返し、GAS が Google Drive に保存する | 採用 |
| [0016](0016-shared-for-cross-layer-utilities.md) | 複数の層から使う汎用の部品は shared に置く | 採用 |
| [0017](0017-design-principles.md) | 設計の原則（DRY・KISS・YAGNI など）の線の引き方を決める | 採用 |
| [0018](0018-per-directory-agents-md.md) | エージェント向けの指示をディレクトリごとの AGENTS.md に分ける | 採用 |
| [0019](0019-restrict-couchdb-url-to-https.md) | COUCHDB_URL を https に限り、http は localhost と fly.io のプライベートネットワークだけ許す | 採用 |
| [0020](0020-no-rate-limit-on-auth.md) | 認証の試行回数を制限しない | 採用 |
| [0021](0021-shorten-android-sync-interval.md) | Android アプリの自動送信の間隔を 6 時間から 1 時間に縮める | 採用 |
| [0022](0022-notify-missing-sleep.md) | 朝の自動送信で今日の睡眠が無ければ通知する | 採用（一部を 0025・0026・0027 で更新） |
| [0023](0023-dependabot-docker-daily.md) | Docker のベースイメージの更新だけ Dependabot で毎日確かめる | 採用 |
| [0024](0024-ux-review-in-docs-review.md) | UI・UX 観点のレビューの材料は docs/review/ に置き、REVIEW.md から参照する | 採用 |
| [0025](0025-permission-status-on-main-screen.md) | 画面の権限の表示を、足りないものに合わせて出し分ける | 採用 |
| [0026](0026-notify-sync-failures.md) | 自動送信の失敗が続いたら通知し、最後に成功した時刻を分けて出す | 採用（ノートの書き込みの失敗の扱いを 0030 で更新） |
| [0027](0027-recheck-missing-sleep-in-window.md) | 睡眠の未反映は時間帯の中の送信のたびに確かめ直し、「1 日 1 回」を利用者が消すまでにする | 採用 |
| [0028](0028-show-missing-sleep-and-nutrition-in-notes.md) | 日次ノートで、睡眠と食事のデータが無いことを明示する | 採用 |
| [0029](0029-deploy-from-actions-on-demand.md) | サーバーのデプロイを、手で起動する GitHub Actions でも行えるようにする | 採用 |
| [0030](0030-count-note-write-failures-as-sync-failures.md) | ノートの書き込みの失敗も送信の失敗に数え、続いたら同じ仕組みで通知する | 採用 |
| [0031](0031-pin-ci-service-images.md) | CI の services のイメージも digest で固定し、Dependabot の docker の PR を取り込むときに手で更新する | 採用 |
| [0032](0032-issue-on-audit-failure.md) | 週次の脆弱性監査が失敗したら Issue を立てる（依存グラフが pnpm 12 の lockfile を読めないため） | 採用 |
| [0034](0034-retry-ingest-within-a-sync.md) | 一時的な送信の失敗は、その場で 1 回送り直し、応答を待つ時間を延ばす | 採用 |
| [0035](0035-record-sync-failures-in-obsidian.md) | アプリの送信の失敗を、次に送れたときにサーバーへ送り、Obsidian のノートに残す | 採用 |
| [0036](0036-node-26.md) | サーバーの Node を 26 に上げる | 採用 |

## 書き方

新しい判断をしたら [template.md](template.md) をコピーして連番で追加し、上の表に1行足す。
過去の判断を覆すときは元の ADR を書き換えず、ステータスを「置き換え済み（00XX）」にして新しい ADR を作る。
