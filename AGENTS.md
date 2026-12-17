# AGENTS.md

このリポジトリで作業するコーディングエージェント向けの指示。全体像は [README.md](README.md)、設計判断の経緯は [docs/adr](docs/adr/README.md) を先に読むこと。PR のレビューで見る観点は [REVIEW.md](REVIEW.md) にまとめている。

ここにはリポジトリ全体に共通する約束を書く。ディレクトリごとの構成・コマンド・前提は、そのディレクトリの AGENTS.md にある。**そのディレクトリで作業するとき（サブエージェントに任せるときも含む）は、ここと合わせて必ず読むこと。**

| ディレクトリ | 内容 | 指示 |
|---|---|---|
| `server/` | TypeScript / Hono のサーバー。日次データの受信・保存（CouchDB）、Google Takeout の取り込み、Obsidian ノートの生成と obsidian-sync-mcp 経由の書き込み、暗号化したバックアップの提供と復元 | [server/AGENTS.md](server/AGENTS.md) |
| `android/` | Kotlin / Jetpack Compose のアプリ。Health Connect から日次サマリーを作り `POST /api/ingest` へ送る | [android/AGENTS.md](android/AGENTS.md) |
| `gas/` | Google Apps Script。サーバーのバックアップを Google Drive に保存する。寝室の温湿度計の値をサーバーへ送る | [gas/AGENTS.md](gas/AGENTS.md) |
| `docs/` | 手順書（[デプロイ](docs/deploy.md)、[バックアップ](docs/backup.md)、[寝室の温湿度](docs/room-climate.md)、[秘密情報が漏れたとき](docs/rotate-secrets.md)）、設計判断の記録（`docs/adr/`）、レビューの材料（[UI・UX 観点](docs/review/ux.md)） | - |

## 変更するときの約束

- 変更したら、該当するテストを追加・更新し、そのディレクトリの AGENTS.md にあるチェックが通ることを確認してから完了とする
- **個人の情報をリポジトリに入れない**: 実在の健康データの値、本番のホスト名・アプリ名、メールアドレス、トークンやパスワード。テストのデータは架空の値で作る
- **特定の端末やメーカーに依存した処理を書かない**（例: 睡眠の元データは、パッケージ名ではなく「睡眠ステージを持つ記録を優先し、合計時間が長いもの」で選ぶ）。サーバーの Takeout 取り込みと Android アプリで、同じ規則を保つ
- 設計に関わる判断をしたら `docs/adr/` に ADR を追加する。過去の判断を覆すときは元の ADR を書き換えず、新しい ADR を作って元のステータスを「置き換え済み」にする
- ルールを変えたら、AGENTS.md（ルートとディレクトリごとのもの）と REVIEW.md の両方を見直し、食い違いを残さない。ルールと理由は AGENTS.md、確認することは REVIEW.md に書く。全体に関わるものはルートに、1 つのディレクトリだけに関わるものはそのディレクトリの AGENTS.md に書く
- 変数は基本 `const`（Kotlin は `val`）で宣言し、再代入しない。値を書き換えて積み上げるより、`map` / `filter` / `reduce` で新しい値を作るか、小さな関数に切り出して返す。例外は Compose の状態（`var x by remember`）、状態機械（CSV の解析など）、ループやリトライの制御そのもので、例外にする箇所には理由をコメントで残す
- 識別子（関数名・変数名・クラス名など）は ASCII の英語で書く。テストの関数名も英語の camelCase にする。日本語の説明はコメントや文字列に書く
- 依存は一方向に保つ。内側（ドメインや純粋な処理）は外側（保存先・Vault・HTTP・設定・CLI）を知らず、同じ層どうしで横断しない。外側の実装はインターフェース越しに使い、組み立ては外側で行う。サーバーの層と依存の向きは [server/AGENTS.md](server/AGENTS.md#構成) の一覧に従い、新しい層を作るときは一覧に書き足す
- 複数の層（Android では複数の機能）から使わざるを得ないもののうち、健康データを知らない汎用のもの（純粋関数のユーティリティ、汎用の基底クラスなど）は `shared` に置く。健康データの型や規則など、このアプリの知識を含むものは `domain` に置く。`shared` は他の層に依存しない。1 つの層でしか使わないものは、その層の中に置いたままにする（先回りして `shared` に移さない）。理由は [ADR 0016](docs/adr/0016-shared-for-cross-layer-utilities.md)
  - `shared` のファイルは中身を表す名前にする（例: `shared/concurrency.ts` に `mapLimit`）。`utils` / `helpers` / `common` / `misc` / `lib` のような名前は使わない。名詞 1 つで名前を付けられないものは、`shared` に向いていない
  - 1 ファイル 1 テーマにし、テーマが違うものは別のファイルにする。`shared/index.ts` のような再エクスポートだけのファイル（バレル）は作らない
  - 使う層が 1 つに減ったら、その層へ戻す
  - `shared` を初めて作るときに、禁止した名前のファイルが無いことと、`shared` から他の層を import していないことを確かめるテストも足す（新しい依存は入れない）
- 設計の原則（DRY・KISS・YAGNI・単一責任・マジックナンバーの定数化）は、次の線の引き方で使う。原則どうしがぶつかったときに迷わないためで、理由は [ADR 0017](docs/adr/0017-design-principles.md)
  - **DRY**: 規則・定数・形式など「同じ知識」の重複は、2 か所目でまとめる。処理の形が似ているだけの重複は、3 か所目でまとめるのを基本にする。見た目が似ていても変わる理由が違うコードは重複とみなさない
  - **KISS**: DRY とぶつかったら読みやすさを優先する。まとめた結果、呼び出し側で分岐や引数が増えるならまとめない。抽象化（インターフェース、基底クラス、ラッパー）は、実装が 2 つ以上あるか、テストで差し替えるなどの理由があるときだけ作る
  - **YAGNI**: 今の要件に無い機能・引数・設定項目・拡張点を「将来使うかも」で足さない
  - サーバー（TypeScript）と Android（Kotlin）にまたがる同じ規則は 1 か所にまとめられない。同じ規則であることをコメントで示し、同じ入力に対するテストを両方に置く
  - **単一責任**: 1 つの関数・クラスに、変わる理由の違う複数のことをさせない（例: 計算と I/O を混ぜない）
  - **マジックナンバーを定数にする**: 意味のある数値（日数、リトライの間隔や回数、上限など）は、名前を付けた定数にする
- コードのコメントは日本語で、必要な箇所にだけ書く
- コミットメッセージは Conventional Commits の形式で、接頭辞（`feat:` など）以外は日本語で書く

## 壊しやすい前提

サーバーと Android にまたがるもの。1 つのディレクトリだけに関わる前提は、そのディレクトリの AGENTS.md にある。

- 日付は Asia/Tokyo の暦日（`YYYY-MM-DD`）。睡眠は起床した日に属する
- `POST /api/ingest` はセクションごとにマージする。**項目を省略すると既存の値が残り、`null` を送ると値を消す**。データが無い項目は `null` ではなく省略して送る
- 送信の失敗の記録（`POST /api/sync-failures`）の上限は、1 回 50 件・1 件の文 500 文字（UTF-16 の文字数）。サーバーの `routes/sync-failures.ts`・`domain/sync-failure.ts` と Android の `SyncFailureLog.kt` の定数をそろえる。記録に健康データの値やトークンを入れない（[ADR 0035](docs/adr/0035-record-sync-failures-in-obsidian.md)）
- トークン類は、サーバーは起動時に、Android は保存前に制御文字を検査している（端末への貼り付けで ESC が混入した実例がある）。検査を緩めない

## セキュリティ

扱うのは個人の健康データで、サーバーはインターネットに公開している。レビューで確認することは REVIEW.md の「セキュリティ（脆弱性）」にある。

- 経路は認証の掛かったグループに置く。`/api/*` は `API_TOKEN`、`/backup/*` は `BACKUP_TOKEN`、`/room/*` は `ROOM_TOKEN` で、互いの経路を使えないよう分けている（バックアップ用のトークンが漏れても書き込めず、書き込み用のトークンでは全データを取れず、温湿度用のトークンでは健康データに触れないようにするため。[ADR 0033](docs/adr/0033-room-climate-readings.md)）。認証なしの経路はデータや設定を返さない
- 設定が足りないときは、認証を外して動かさず、経路を作らないか起動を止める
- 外から来る値（リクエスト、Takeout、復元するバックアップ、Vault から読んだノート、外部サービスの応答）は zod などで検証してから使う。件数・サイズ・期間には上限を設ける
  - オブジェクトは `z.strictObject` で余分な項目を弾く。例外は Google が形を決める外部ファイル（Takeout）で、余分な項目を許す `z.object` にし、使う項目だけを検証する（Google が項目を足しても取り込みを止めないため）
- ノートやクエリに埋め込む値はエスケープする。YAML は `notes/yaml.ts` を使い、Vault のパスは `assertVaultPath` を通す
- トークンを送る先は `https:` に限る（試験用の `http://localhost` を除く）。CouchDB だけは、fly.io のプライベートネットワーク（`.internal` / `.flycast`）への `http:` も許す（[ADR 0019](docs/adr/0019-restrict-couchdb-url-to-https.md)）。この例外をほかの送り先に広げない。外部への通信にはタイムアウトを付ける
- 応答にスタックトレースや内部のエラー文を含めない。ログに健康データの中身を出さない
- バックアップの秘密鍵はサーバーに置かない。暗号化前のデータをディスクに残さない

## CI・Docker・依存の固定

CI（`.github/`）とビルド（`server/Dockerfile`）に入るものを、レビューした版に限るための約束。タグは上流で付け替えられるので、乗っ取られるとこちらが何も変えなくても別のコードが入る。Dockerfile だけに関わる約束は [server/AGENTS.md](server/AGENTS.md#docker) にある。レビューで確認することは REVIEW.md の「GAS・CI・Docker」と「依存の更新」にある。

- アクションは 40 文字のコミット SHA で固定し、行末に `# vX.Y.Z` を書く。`actions/checkout` は `persist-credentials: false` にする（[ADR 0010](docs/adr/0010-pin-dependencies-and-dependabot.md)）
- Docker イメージは、Dockerfile の `FROM` もワークフローの `services` も、マルチアーキテクチャのインデックスの digest（`<名前>:<タグ>@sha256:…`）で固定する（[ADR 0010](docs/adr/0010-pin-dependencies-and-dependabot.md)）。Dependabot が更新するのは `server/Dockerfile` だけで、ワークフローの `services` のイメージは更新しない。そのため、Dependabot の docker の PR を取り込むときに、あわせて Docker Hub の `services` のイメージ（`couchdb:3`）の digest を確かめ、変わっていれば書き換える。手で更新するものには、その旨をコメントで書く（[ADR 0031](docs/adr/0031-pin-ci-service-images.md)）
- 更新は Dependabot が提案する。Docker のベースイメージは毎日、ほかは月に一度（[ADR 0023](docs/adr/0023-dependabot-docker-daily.md)）
- corepack は Node の同梱版を使わず `npm install -g corepack@<版>` で入れる。版は Dependabot で上がらないので、`server/Dockerfile` の `ARG COREPACK_VERSION`、`.github/workflows/ci.yml`・`audit.yml` の「pnpm を有効化」の 3 か所を手でそろえる（[ADR 0014](docs/adr/0014-node-24-and-corepack-from-npm.md)）
- `.github/workflows/deploy.yml` の flyctl も Dependabot で上がらない。版を上げるときは公開から 3 日以上たった版にし、`FLYCTL_SHA256` をリリースの checksums.txt の値に書き換える（[ADR 0029](docs/adr/0029-deploy-from-actions-on-demand.md)）
- ワークフローの `permissions` は必要な分だけにする（既定は `contents: read`）。`pull_request_target` は使わず、PR のタイトルやブランチ名など外から来る値は `run:` に `${{ }}` で直接埋め込まず `env:` を通して渡す。公開リポジトリなので、fork からの PR に書き込みの権限や secrets を渡したり、シェルにコードを差し込まれたりしないようにするため

## 秘密情報の扱い

- 秘密情報（`API_TOKEN`、`COUCHDB_*`、`OBSIDIAN_MCP_*`、`BACKUP_TOKEN`、`ROOM_TOKEN`、SwitchBot のトークンなど）は fly.io の secrets や GAS のスクリプト プロパティに登録し、リポジトリやログに出さない
- 利用者に登録の手順を案内するときは [docs/deploy.md](docs/deploy.md#秘密情報を登録する) の書き方に合わせる。シェルの履歴に残らない `fly secrets import -a <アプリ名>` に標準入力から渡す方法を基本にする。案内には次のことを書く
  - `KEY=` と打ってから値だけを貼る形で、1 行ずつ入力する
  - 最後に Enter で空の行に移ってから Ctrl-D で終える（終わらなければもう一度）
  - 置き換える値は `<…>` で書き、`<` `>` も含めて置き換えると添える
  - `fly secrets set` を使う場合は、値が履歴に残ることを添える
- エージェントが秘密情報の値を扱う必要がある手順は、利用者自身に実行してもらう
