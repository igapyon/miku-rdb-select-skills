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

## 6. Java CLI v0.3.0 の取り込み（2026-12-19）

- [x] [Java CLI v0.3.0 Release](https://github.com/igapyon/miku-rdb-select-java/releases/tag/v0.3.0) の実行用 JAR を取得し、SHA-256 `af390e9f2f3e63fa5fdfb31abac595c5254615abcaa1eaf5d14ac2e0652083d6` を GitHub Release の asset digest と照合する。
- [x] Java 17 で `--version` が `0.3.0` を返し、拡張された `--help` を表示することを確認する。v0.3.0 のソース差分では query request/result contract に変更がない。
- [x] `package.json`、実行例、runtime contract、integration test の JAR path を v0.3.0 に合わせ、配布用 runtime から v0.2.3 JAR を外す。
- [ ] H2 integration test は v0.3.0 では未実施。既存の H2 検証は v0.2.3 に対する結果として扱う。

## 7. Java CLI v0.3.1 と Skill 0.3.1 の取り込み（2026-12-19）

- [x] Java CLI v0.3.1 Release JAR の SHA-256 `0f303f0f00b8f6786488c2c5db68070a8777ae5a323152bcec5dcb663e579c02` を asset digest と照合し、Java 17 で `--version` と `--help` を確認する。
- [x] 任意の `id`、`displayName`、`description` と、設定時の `-connection.json` / stdout `connection` path を skill の手順・解釈に反映する。ファイルに URL や認証情報が含まれないことを上流仕様と照合する。
- [x] package.json と README の Skill version を 0.3.1 にし、runtime JAR、runtime references、integration test path を CLI v0.3.1 に合わせる。
- [x] H2 / Oracle 接続例に optional metadata を追加し、v0.3.1 で架空データの H2 出力例を再生成する。stdout の connection path と -connection.json を含める。
- [ ] v0.3.1 の H2 integration test は未実施。

## 8. Java CLI と Skill package を v0.4.2 に更新（2026-12-19）

- [x] Java CLI v0.4.2 Release JAR の SHA-256 `2105afe8b95496c46a44b1886c4cd263644ee8acba8019860478ed059c1c9ef8` を asset digest と照合し、Java 17 で `--version` と `--help` を確認する。
- [x] Skill package、runtime path、request/status/database metadata の契約、出力解釈と examples を v0.4.2 に合わせる。
- [x] H2 2.2.220 の統合テスト suite を実行し、架空データの focused example query で出力例を生成する。自己レビュー改善の実施記録は第9節を参照。

## 9. v0.4.2 自己レビュー改善計画（担当 Luna）

目的は、同梱 CLI v0.4.2 の新機能をエージェントが正しく使い、実行結果の根拠を誤解しない状態にすることです。互換性基準は [上流 v0.4.2 README](https://github.com/igapyon/miku-rdb-select-java/blob/v0.4.2/README.md)。既存の未コミット変更を引き継ぎ、package と JAR の版は 0.4.2 とします。以下のパスは project root または `skills/igapyon-miku-rdb-select/` からの相対パスです。

### R01. 出力例の整合（優先度 高）

- [x] `examples/miku-rdb-query-20261219-00001.json` と保存済み入力 JSON の不一致を解消する。架空 H2 DB に `orders(order_id INTEGER, status VARCHAR(20), customer_id INTEGER)` と三件の架空注文を作成し、H2 2.2.220 と同梱 JAR で入力例を実行する。
- [x] stdout が返す全ファイルを同じ実行から取得し、入力、status、rows、result metadata、database metadata、connection、stdout の例を更新する。公開用の project root と queryId を全ファイルで統一し、実在接続情報を含めない。`examples/README.md` に opt-in と置換内容を説明する。
- 完了条件: 入力例と保存済み入力の JSON が同値、stdout の各パスの basename とファイルが一致、queryId 一致、2行、status success / resultComplete true / phase complete、bytesEmitted が JSONL の実バイト数と一致、result metadata schemaVersion 2、database metadata schemaVersion 1 で両列 matched。connection の値は架空の表示情報のみ。上記の検査を `tests/query-integration.test.mjs` で実装し、4件すべて成功。

### R02. status 診断の活用（優先度 中）

- [x] `references/result-interpretation.md` に phase、diagnosticCode、sqlState、vendorCode の読み方と MKR01–03 の意味を記載する。ドライバー固有値の意味は推測しない。
- [x] phase complete でも row_limit / byte_limit なら部分結果であることを明記する。status と終了コードを優先し、診断からサーバー側の停止を断定しない。`references/examples.md` に架空の metadata 段階エラーと fetch timeout の解釈例を追加する。
- 完了条件: エラー箇所、確認済み行数、結果の完全性、診断コードを必要に応じて説明でき、診断を根拠とする自動再試行や権限拡張につながらない。

### R03. metadata の判断手順（優先度 中）

- [x] `references/result-interpretation.md` に result metadata schemaVersion 2 と database metadata schemaVersion 1 の対応を記載する。sourceStatus の各意味、未取得値 null と結果行の SQL NULL の違い、matched 以外から物理カラムを推測しないことを記載する。
- [x] `references/query-workflow.md` と `references/progressive-exploration.md` に、必要な場合だけ metadata.database を有効化する判断手順を追加する。Oracle の remarksReporting の時間影響と、metadata を untrusted data として扱うことも記載する。
- 完了条件: metadata の有無や sourceStatus から検索完了を判定せず、必要な場合だけ取得・参照する。発見したテーブル名をそのまま追加 SQL や権限変更の根拠にしない。

### R04. 契約の一貫性（優先度 低）

- [x] `references/runtime-contract.md` の stdout 一覧に databaseMetadata と connection、status 一覧に phase / diagnosticCode / sqlState / vendorCode を追記する。任意項目の出現条件と失敗時の扱いを上流 v0.4.2 に合わせ、README と examples の説明も照合する。
- 完了条件: 上流 README と同梱資料の間に入出力契約の矛盾がなく、古い版番号の記載は履歴として識別できる。

### R05. 統合確認と引き継ぎ（R01–R04 の後）

- [x] `tests/query-integration.test.mjs` で通常検索と0件、metadata opt-in / opt-out、connection sidecar、status phase、metadata schemaVersion と列対応、保存入力一致、SQL エラー診断、出力例の整合を確認する。
- [x] `MIKU_TEST_H2_JAR=/Users/igapyon/.m2/repository/com/h2database/h2/2.2.220/h2-2.2.220.jar npm test` を実行し、4件成功、失敗・skip なし。`npm run build:bundle:zip`、release ZIP verifier、`git diff --check` が成功し、ZIP に examples、references、v0.4.2 JAR が含まれることを確認する。
- [x] Java 17.0.21、Node.js 26.12.1、H2 2.2.220 で検証。Oracle 実機と Oracle 固有の metadata 速度は未検証。README と第8節の H2 検証表記を実績に合わせる。変更は未 commit・未 push。

## 10. Java CLI と Skill package を v0.4.3 に更新（2026-12-20）

互換性基準は [Java CLI v0.4.3 Release](https://github.com/igapyon/miku-rdb-select-java/releases/tag/v0.4.3) と [v0.4.3 README](https://github.com/igapyon/miku-rdb-select-java/blob/v0.4.3/README.md) です。v0.4.2 からの上流差分は、JDBC transaction/query 制御の追加と Java ソースの責務分離です。

- [x] 公開済み executable JAR を取得し、asset digest `49b8e61cfeab569df6dfe729d43d88b18f633a8a9ba37272fde4902aac77feb9` と SHA-256 を照合する。Java 17 で `--version` と `--help` を確認する。
- [x] package version、runtime artifact declaration、同梱 JAR、README と skill runtime references を v0.4.3 に合わせる。v0.4.2 の挙動は変更履歴に残し、現行 runtime の記述と区別する。
- [x] `READ_COMMITTED`、auto-commit 無効化後の rollback、fetch size 100、query execution に限られる180秒 timeout、上限時の best-effort cancel、running status checkpoint の契約を記載する。
- [x] H2 2.2.220 integration suite を v0.4.3 で実行する。
- [x] 三件の架空注文を使った example query を v0.4.3 と H2 2.2.220 で実行し、request、status、rows、両 metadata、connection snapshot、stdout を新しい run として保存する。以前の v0.4.2 run は regression reference として保持する。
- [x] `node scripts/build-skill-bundle-zip.mjs` で versioned release ZIP を生成する。
- [x] release ZIP verifier を実行し、ZIP に v0.4.3 JAR と必要な skill files が含まれることを確認する。旧 JAR は ZIP 内容一覧で確認済み。
- [x] `git diff --check` を実行する。
- [x] Java 17.0.21.0.2、Node.js 26.12.1、H2 2.2.220 で JAR と example query を確認。Oracle 実機・Oracle driver 固有の挙動は未検証。2026-12-20 に H2 統合を含む全4テスト成功。初回 commit 後に欠落した保存済み request を補った。

## CLI JAR 更新時のサンプル再生成

新しい Java CLI JAR を取り込むたびに、[H2 架空データと再生成手順](skills/igapyon-miku-rdb-select/examples/README.md#regenerate-the-h2-output) を使い、新規の H2 database でサンプル query を実行する。status、行、metadata、connection、stdout の同一 run と整合性を確認して配布例を更新し、ZIP に必要なファイルが含まれることも確認する。Oracle 実機の検証とは区別する。

## 11. v0.4.3 自己レビュー改善計画（2026-12-20）

目的は、JAR 更新時に版数の不一致、CLI 契約の変化、サンプルの更新漏れを CI と配布検証で検出できるようにすることです。現行 v0.4.3 と H2 2.2.220 を基準とし、既存の未コミット文書差分も引き継ぎます。

### R06. 同梱 JAR の版数と help の検証（優先度 高）

- [x] `scripts/verify-release-zip.mjs` で展開済み JAR の `--version` の出力を `package.json` の期待版数と照合する。runtime 宣言のファイル名との整合も確認する。Release tag の既存 dot suffix 方式では package version を JAR の比較基準とする。
- [x] 同じ JAR の `--help` を実行し、終了コードと query、--project-root、--config、--input の主要契約を確認する。
- [x] CLI の起動結果を差し替える fixture を追加し、旧版数と help 契約不足が配布検証で拒否されることを確認する。
- 完了条件: 現行 ZIP が成功し、版数または help の不一致で検証が失敗する。CI と Release の既存検証経路で実施される。

### R07. 現行サンプルの参照一元化（優先度 中）

- [x] examples に現行サンプルの版数、request path、stdout path を示す小さな JSON 定義を設ける。実行 ID と残りの成果物名は stdout のパスから導出する。
- [x] release verifier と既存の出力例整合テストでこの定義を共用し、日付付きファイル名の重複指定を解消する。公開 Markdown は定義ファイルを現行例の索引とする。歴史資料は既存パスを維持する。
- 完了条件: 新しいサンプルへの切替時に定義の更新で検証対象が切り替わり、欠落、異なる run、古い版数の例を検出できる。

### R08. H2 サンプルの再現確認（優先度 中、R07 の後）

- [x] `tests/query-integration.test.mjs` の既存 H2 検証に、展開済み配布物の `examples/h2-orders.sql` と現行 request、接続設定テンプレートを使う再現確認を追加する。毎回新しい一時 Git repository と H2 DB `example-db` を用意する。
- [x] 新規 run の query ID と一時パスを比較時に正規化し、request、rows、status、両 metadata、connection、stdout の整合を現行保存例と比較する。行数、byte 数、sourceStatus、終了コードも確認する。
- [x] H2 が指定された CI と Release の既存実行経路で検証し、既存の通常検索、0件、SQL エラーの確認も維持する。
- 完了条件: fixture、request、保存済み出力の不整合がテスト失敗になる。テストが公開例を上書きせず、H2 指定環境で実行される。

### R09. 実行中 status の説明（優先度 低）

- [x] `SKILL.md` の結果解釈に `running` は完了不明であり、最終 status を確認するまで完全な結果と判断しない旨を追記する。README と detailed references の説明も照合する。
- 完了条件: 中断や実行中の checkpoint を成功と誤認しない説明になっている。

### R10. 統合確認と更新手順の整備（R06〜R09 の後）

- [x] examples の README と CLI JAR 更新時の手順を現行サンプル定義、再生成手順、自動検証に合わせる。
- [x] `MIKU_TEST_H2_JAR` を指定した npm test、bundle ZIP の再生成、最終 ZIP verifier、git diff --check を実施する。必要な例、初期化 SQL、定義、現行 JAR が ZIP に含まれることを確認する。
- [x] 検証結果、対象環境、Oracle 実機での残課題を README と TODO に記録する。
- 完了条件: R06〜R09 が完了し、H2 を含むテストと最終 ZIP の検証がすべて成功する。

実施結果: 2026-12-20 に Java 17.0.21.0.2、Node.js 26.12.1、H2 2.2.220 で `npm test` を実行し、7件成功・失敗なし・skip なし。版数不一致と help 不足の fixture は verifier に拒否された。`npm run build:bundle:zip`、生成 ZIP の単独 verifier、`git diff --check` も成功。Oracle 実機と Oracle driver 固有の metadata は未検証。変更は未 commit・未 push。

## 12. 自己レビュー再改善計画（2026-12-20）

第11節の実施結果を保持し、R06〜R08 の検出漏れを補う。以下を追加の完了条件とする。

### R11. 配布 ZIP 内のサンプル整合性（優先度 高）

- [x] verifier は展開済み ZIP 内の current-run.json と stdout を読み、package version、request、必須の6種類の出力パス、同一 queryId、出力名と対応するファイルの存在を検証する。パスは想定するディレクトリと命名形式に限定する。
- [x] 保存済み request、status、rows、両 metadata、connection の整合を検証する処理を既存のサンプルテストと共用する。
- [x] 一時 ZIP 内だけで定義の版数、stdout の項目、run ID、成果物を改変・欠落させ、各不整合が verifier に拒否されるテストを追加する。
- 完了条件: 正常 ZIP は成功し、ソース側が正常でも配布 ZIP 内の不整合を検出できる。

### R12. H2 再現比較の厳密化（優先度 中、R11 の後）

- [x] 展開済み current-run.json から再現対象を求め、生成された保存 request と元 request の JSON を比較する。
- [x] 実行結果の全成果物の queryId と stdout のパス構造を検証してから、日付、run ID、一時 project root のみを正規化する。status 全体、rows、両 metadata、connection、stdout を保存例と比較する。
- [x] 異なる queryId、誤った出力パス、status の schemaVersion や保存 request の差異を検出できることを確認する。
- 完了条件: H2 実行結果と保存例の契約差異が失敗となり、既存の検索、0件、SQL エラーの検証も成功する。

### R13. Markdown の現行例参照（優先度 中）

- [x] query-workflow.md を含む公開 Markdown を確認し、現行サンプルへの固定リンクを current-run.json の索引に揃える。説明用の架空の日付と歴史資料へのリンクは維持する。
- 完了条件: current-run.json の更新だけで現行サンプルの参照先が切り替わる。README と参照文書のリンクが有効である。

### R14. 実 JAR による異常系検証（優先度 低）

- [x] 一時 ZIP に現行名で異なる版数を返す実行可能 JAR を配置し、実際の Java 起動で拒否されることを確認する。旧公式 JAR が利用できる場合はそれを使い、利用できない場合は Java 17 の一時 fixture JAR を使用する。
- [x] help の必須項目不足を返す実行可能 fixture JAR でも拒否を確認する。テスト単独実行時に対象 ZIP を用意する。fixture は一時領域で生成し、配布物には含めない。
- 完了条件: 実際の JAR 起動を通じて版数・help の不一致を個別に検出し、正常 ZIP は成功する。

### R15. 統合確認（R11〜R14 の後）

- [x] H2 2.2.220 を指定した npm test、ZIP 再生成、単独 verifier、git diff --check を実施する。CI と Release の既存実行経路で追加テストが動くことを確認する。
- [x] 検証環境、成功件数、残課題を TODO と必要な README に記録する。Oracle 実機検証は引き続き別の残課題とする。

実施結果: Java 17.0.21.0.2、Node.js 26.12.1、H2 2.2.220 で全8テストが成功し、失敗・skip はありません。ZIP 内の版数、stdout、run ID、欠落、status、request の改変と、実行可能 fixture JAR の版数・help 不足を検出しました。配布 ZIP の再生成、単独 verifier、git diff --check は成功しました。CI と Release の設定では H2 付き npm build がテストを実行し、Release は staged ZIP も検証します。Oracle 実機と Oracle driver 固有の metadata は未検証です。

R11〜R15 は実施済みです。変更は未 commit・未 push です。
