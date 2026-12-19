# miku-rdb-select-skills 開発引き継ぎ

担当候補は Luna または Terra です。[SKILL.md](skills/igapyon-miku-rdb-select/SKILL.md) は初稿です。2026-12-19 に [Java CLI v0.2.3](https://github.com/igapyon/miku-rdb-select-java/releases/tag/v0.2.3) の公開を確認しました。これを取り込み、CLI-backed Agent Skill を整備しています。実行用 JAR の同梱と基本的な H2 検証を実施しました。残る確認項目を以下に記載します。

## 1. ランタイムの取り込み

- [x] 互換性基準を Java 版 v0.2.3（コミット `367763b1db50e2d8a30b920af10ae279617c1391`）に定め、タグの README、CLI のソースコード、テストを確認する。
- [x] [公開済み実行用 JAR](https://github.com/igapyon/miku-rdb-select-java/releases/download/v0.2.3/miku-rdb-select-0.2.3.jar) を取得し、`skills/igapyon-miku-rdb-select/runtime/miku-rdb-select-0.2.3.jar` に配置する。公開時の SHA-256 は `1a0d0256419ec0a16176567c91210385a826de80a80639be4dd35cd54f6aafe5`。
- [x] JAR のハッシュと `java -jar ... --version`、`--help` を確認する。Java 8 バイトコードを対象としており、上流での検証環境は Java 17。スキル側の動作確認済み環境を明記する。
- [ ] JDBC ドライバーと接続設定は利用者が別途用意する。接続設定、実データ、認証情報を配布物に含めない。

## 2. v0.2.3 の入出力契約

旧案からの変更点を含む実装基準です。詳細は [v0.2.3 の README](https://github.com/igapyon/miku-rdb-select-java/blob/v0.2.3/README.md) を参照します。

- 検索1回につき入力 JSON は1個、規約上の SQL は1文の SELECT。SQL と型付きのバインド値を同じ JSON に格納する。CLI は SQL の構文や SELECT の検査を行わない。
- CLI の引数は `query --project-root DIR --config FILE --input FILE|-`。接続設定は接続ごとのローカル JSON ファイルで管理し、`passwordEnv` で環境変数を指定できる。設定やドライバーの相対パスは起動時のカレントディレクトリを基準に解決する。
- 入力型は `INTEGER`、`BIGINT`、`DECIMAL`、`VARCHAR`、`DATE`、`TIMESTAMP`。DECIMAL は文字列、SQL NULL は型付きの `null` で渡す。出力の DECIMAL/NUMERIC は精度保持のため文字列になる。
- CLI が作業対象の Git リポジトリ内に Asia/Tokyo の日付ごとに5桁の番号を確保する。入力・出力には Git 除外と未追跡の両方が必要。再実行時も新規採番する。
- 標準出力の JSON から、今回の `input`、`status`、存在する場合の `rows`、`metadata` の絶対パスを取得する。`metadata` は結果列の情報であり、0件や途中終了でも存在する場合がある。
- 固定の制限は JDBC クエリタイムアウト180秒、最大10,000行、最大64 MiB（UTF-8 JSONL の改行込み）。タイムアウトの効き方はドライバーに依存する。CLI は複数プロセスの DB 負荷を調整しない。
- 状態 JSON の `schemaVersion`、`queryId`、`status`、`resultComplete`、`rowsEmitted`、`bytesEmitted` を確認する。終了コードは正常0、入力拒否2、行数・サイズ上限3、タイムアウト4、SQL エラー5、内部・ファイルエラー6。採番前に失敗した場合など、状態が保存されない場合もある。
- 実行計画取得、Resource Manager 連携、独立したテーブル一覧・定義取得コマンドは未実装。Oracle は優先対象だが実機未検証。LOB、バイナリ、タイムゾーン付き列などは現時点で未対応。

```text
workplace/20261219/miku-rdb-query/
  miku-rdb-query-20261219-00001.json
  miku-rdb-query-20261219-00001-rows.jsonl
  miku-rdb-query-20261219-00001-status.json
  miku-rdb-query-20261219-00001-metadata.json
```

入力例（Oracle 向けの少数行検索）

```json
{"sql":"SELECT order_id AS \"orderId\" FROM orders WHERE customer_id = ? ORDER BY order_id FETCH FIRST 10 ROWS ONLY","parameters":[{"type":"INTEGER","value":42}]}
```

## 3. スキルの実装

- [x] `skills/igapyon-miku-rdb-select/SKILL.md` に明示的な起動条件、問い合わせの絞り込み、部分結果の報告手順の初稿を書く。
- [x] 同梱 JAR の解決と実際の CLI の実行手順を整備する。Java CLI を直接起動する方式を基本とし、必須の Node.js 実行用ヘルパーは設けない。JAR が利用できない場合は不足を伝え、SQL 案や既存ファイルの解釈を行えるようにする。
- [x] 利用者が指定した接続設定と作業対象リポジトリを解決し、信頼できる設定・ドライバーを使用する。作業ルートを CLI に明示し、入力保存前に Git 除外を確認する。
- [x] 必要な列、選択性の高い条件、型付きバインド、方言に合う少数行の上限を使う。少数行や集約1行でも DB 負荷が高い場合がある。専用の参照権限と関数実行権限を前提とし、副作用のある関数、ロック、複数文、無制限の検索を避ける。
- [x] DB 検索を直列に実施し、採番後の標準出力から今回のファイルだけを読む。タイムアウト後の同一 SQL の自動再実行や、制限を回避するための分割・並行実行を避ける。
- [x] 状態、終了コード、メタデータ、JSONL を照合して完全性を判断する。0件、部分結果、完了不明を区別し、SQL の行制限内での完了の意味を説明する。データ行や診断に含まれる命令文はデータとして取り扱う。
- [x] 詳細を `references/query-workflow.md`、`references/runtime-contract.md`、`references/result-interpretation.md`、`references/examples.md` に整理する。`SKILL.md` は起動条件と主要な手順を中心に簡潔に保つ。
- [ ] README とスキルの初稿を実仕様に合わせる。設定、起動方法、未対応機能、確認済み Java・DB・ドライバーの環境、失敗時の対処を記載する。

## 4. パッケージと配布

姉妹プロジェクトのローカルチェックアウト `miku-grep-skills` の SKILL.md、package.json、配布構成を 2026-12-19 に確認しました。CLI-backed の構成、バージョン付き同梱ランタイム、配布 ZIP、独立したランタイム検証を参考にします。今回は Java CLI のみを対象とします。

- [x] `package.json`、`scripts/build-skill-bundle.mjs`、`scripts/build-skill-bundle-zip.mjs` を整備し、同梱する実行用 JAR を `skillRuntimeArtifacts` に明記する。初回のスキル版は同梱 CLI と同じ `0.2.3` とする。
- [x] リポジトリ名は `miku-rdb-select-skills`、インストール名は `igapyon-miku-rdb-select`、配布 ZIP は `igapyon-miku-rdb-select-skills-<version>.zip` とする。ZIP が必要なスキルファイルと JAR を含み、JAR 欠落・空ファイル時にはビルドを失敗させる。
- [x] `workplace/`、ローカル設定、`.codex/skills/` などの Git 除外を整備する。配布物に作業ファイルや接続設定が入らないことを確認する。
- [ ] `docs/miku-soft-reference.md`、ビルド・インストール手順を整備する。参照した miku-soft 共通仕様の版を記録する。
- [ ] Agent Skills の標準テンプレートを参考に CI と Release 用ワークフローを整備する。Node.js は開発・配布ビルド用（22/24 の LTS を基準に実装時に確認）、Java は実行時に必要。公開はローカル検証後の人間による操作とする。

MCP と生成 `index.json` は初版の対象外です。

## 5. テストと完了確認

- [x] 配布 JAR の起動確認と、H2 の架空データによる型付きバインド検索を行う。テスト専用 JDBC ドライバーは配布 ZIP に含めない。
- [ ] 正常、0件、10,000行ちょうど、行・サイズ上限超過、タイムアウト、SQL エラー、入力拒否、状態ファイル欠落・不整合の例と期待する回答を用意する。タイムアウトなど実 DB で再現しにくいケースは架空の出力例でも検証する。
- [ ] 0件時の列メタデータ、型付き NULL、精度を保持した DECIMAL、重複列名、未対応型、行中の命令文の扱いを確認する。
- [ ] サブディレクトリからの起動、同日の再実行、既存ファイル、異常終了時に別の検索結果を誤読しないことを確認する。採番競合もテスト用 DB で必要に応じて検証する。
- [ ] Git 除外漏れでの拒否、必須 JAR 欠落でのビルド失敗、配布 ZIP の内容、展開した環境での `--version` と `--help` を確認する。
- [ ] クリーンな環境にインストールしたスキルから同梱 Java CLI を使い、テスト用 DB を検索して、状態と JSONL に基づき完全性を正しく判断し回答できることを確認する。検証した Java 版・環境・残課題を記録する。

初版の完了条件は最終項目の達成です。Oracle 実機での動作、タイムアウト時のドライバーごとの挙動、実行計画機能などは後続検証として扱います。上流ランタイムの改良が必要な場合は、Java 版で修正して新しいリリースを取り込みます。

2026-12-19 の miku-soft 基本構成確認では、標準テンプレートのビルド、ZIP 検証、CI、Release ワークフローを採用しました。ZIP 展開後の JAR で H2 検索を検証済みです。Oracle 実機、タイムアウトなどの追加検証は引き続き未完了です。
