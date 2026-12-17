# server/AGENTS.md

サーバー（TypeScript / Hono）で作業するときの指示。リポジトリ全体の約束は [ルートの AGENTS.md](../AGENTS.md) にあり、合わせて読むこと。環境変数とエンドポイントは [README.md](README.md) にある。

## 構成

日次データと寝室の温湿度の受信・保存（CouchDB）、Google Takeout の取り込み、Obsidian ノートの生成と obsidian-sync-mcp 経由の書き込み、暗号化したバックアップの提供と復元を行う。

- `src/domain/` 日次・月次・寝室の温湿度のデータ型と集計（純粋関数）
- `src/store/` 保存先（`HealthStore`・`RoomStore`・`SyncFailureStore`。CouchDB 実装とテスト用のメモリ実装）
- `src/notes/` ノート・ダッシュボード・Bases の生成（純粋関数、出力は決定的）
- `src/sync/` どのノートを更新するかの計画と実行
- `src/vault/` obsidian-sync-mcp を MCP クライアントとして呼ぶ書き込み
- `src/routes/` HTTP の経路（`/api/*`・`/backup/*`・`/room/*`）。組み立ては `src/app.ts`
- `src/takeout/` Takeout（Google Fit 形式）の解析
- `src/backup/` バックアップの形式（JSON → gzip → age での暗号化と復号）
- `src/shared/` 複数の層から使う、健康データを知らない汎用の部品（純粋関数のユーティリティ、汎用の基底クラスなど）。必要になったときに作る
- `scripts/` `import:takeout`・`sync:notes`・`restore:backup`・`import:room-csv` の CLI。温湿度計の CSV の形式（メーカー固有）を知っているのは `scripts/room-csv.ts` だけ

依存の向き（これ以外の import はしない）:

- `shared` → なし（他の層を import しない）。どの層からも使ってよい（以下の一覧では省略する）
- `domain` → なし（外部ライブラリは zod のみ）
- `notes` / `store` / `takeout` / `backup` → `domain`
- `sync` → `domain` / `notes` と、`store` のインターフェース（`HealthStore`・`RoomStore`・`SyncFailureStore`）と、`vault` のインターフェース（`VaultWriter` と、それが投げるエラーの型。型としてだけ import する）
- `routes` → `domain` / `sync` / `backup` と、`store` のインターフェース
- `vault` → なし（設定の `Config` も知らない。必要な値は引数で受け取る）
- `index.ts` / `app.ts` / `config.ts` / `scripts/` → 何でもよい（設定を読み、実装を組み立てる場所）

## コマンド

`server/` で実行する。pnpm は `package.json` の `packageManager` にある版を使う。グローバルに無ければ `npx --yes pnpm@<版> <コマンド>` で実行する（`<版>` は `packageManager` の `pnpm@` と `+sha512` の間の値）。版はここに書かない（上げるときに `packageManager` と lockfile だけを変えればよいようにするため。[ADR 0010](../docs/adr/0010-pin-dependencies-and-dependabot.md)）。

```sh
pnpm install --frozen-lockfile
pnpm lint        # チェックのみ（Biome）
pnpm lint:fix    # 自動修正
pnpm typecheck
pnpm test        # 結合テストは環境変数が無ければスキップされる（下記）
pnpm build
```

変更したら lint / typecheck / test / build が通ることを確認する。

- CouchDB の結合テスト: `COUCHDB_TEST_URL=http://user:pass@localhost:5984` を設定する（`docker run -p 5984:5984 -e COUCHDB_USER=admin -e COUCHDB_PASSWORD=... couchdb:3` で立てられる）
- obsidian-sync-mcp の結合テスト: `OBSIDIAN_MCP_TEST_URL` と `OBSIDIAN_MCP_TEST_TOKEN` を設定する。テスト用の Vault にだけ向けること
- pnpm 12 は `pnpm run <script> -- --opt` の `--` をそのままスクリプトに渡す。スクリプト側で先頭の `--` を読み飛ばしているので、新しい CLI も同じ扱いにする

## 壊しやすい前提

サーバーと Android にまたがる前提（日付、`POST /api/ingest` のマージ、トークンの検査）はルートの AGENTS.md にある。

- `HealthStore.upsertDays` はマージ後も中身が変わらない日を書き込まない（送り直しのたびに CouchDB の版を増やさないため）。そのため文書の `updated_at` は「最後に中身が変わった時刻」になる。比較は `isSameDay` で行う
- ノートの生成は決定的でなければならない（生成日時などを入れない）。同期処理は「内容が変わらないノートは書き込まない」ことに依存している
- 日次ノートの `%% health:memo` の行より下は利用者のメモ欄。`mergeMemo` で必ず保持する。obsidian-sync-mcp の `write_note` はノート全体を置き換えるので、読んでから書く
- Vault への書き込みは `VAULT_HEALTH_PREFIX`（既定 `Health/`）配下の `.md` / `.base` に限る
- 温湿度の文書の `_id` は `room:YYYY-MM-DD`（Asia/Tokyo）で、日次の `day:` の範囲に入らない。日次の範囲の取得や `findAdjacentDate` に混ざらないよう、接頭辞を変えない
- アプリの送信の失敗の記録は 1 つの文書（`_id` は `sync-failures`）にまとめる。`day:`・`room:` の範囲に入らない `_id` のままにする（[ADR 0035](../docs/adr/0035-record-sync-failures-in-obsidian.md)）
- 夜の温湿度は、受信時ではなく日次ノートを作るときに、睡眠の就寝〜起床の時刻で保存済みの値から求める（睡眠は起床後に届くため。[ADR 0033](../docs/adr/0033-room-climate-readings.md)）
- 前後の日のリンクは、範囲で探さず `HealthStore.findAdjacentDate` で求める（データが長く途切れていても正しくつなぐため）
- obsidian-sync-mcp は LiveSync 1.0.33 以降の「ID キー」に未対応。LiveSync 側の ID キーや Obfuscate Properties の設定を変える提案をしない（[ADR 0007](../docs/adr/0007-write-via-obsidian-sync-mcp.md)）

## Docker

`Dockerfile` だけに関わる約束。イメージの digest での固定と corepack の版のそろえ方は、ルートの AGENTS.md の「CI・Docker・依存の固定」にある。

- 実行用のイメージは `USER node` で動かし、root で動かさない（乗っ取られたときの被害を抑えるため）
- 実行用のイメージには本番の依存（`pnpm install --prod`）とビルド結果だけを入れ、開発用の依存を入れない（攻撃に使える部品とイメージの大きさを減らすため）
- pnpm は `corepack enable && corepack install` で入れ、`package.json` の `packageManager` の sha512 を検査させる。`corepack prepare` は検査せずにキャッシュするので使わない（[ADR 0010](../docs/adr/0010-pin-dependencies-and-dependabot.md)）

## デプロイ

fly.io にデプロイする。手順と秘密情報の登録は [docs/deploy.md](../docs/deploy.md) にある。`fly.toml` のアプリ名はプレースホルダーなので、本番のアプリ名をリポジトリに書かない。
