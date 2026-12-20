# miku-rdb-select-skills

**igapyon-miku-rdb-select** is an Agent Skill for exploring relational databases with [miku-rdb-select-java](https://github.com/igapyon/miku-rdb-select-java). It guides an agent through read-only SQL investigations, from a focused question and typed query parameters to interpreting JSONL results, source-column metadata and completion status.

**Status: initial implementation.** Skill version 0.4.6 bundles [Java CLI v0.4.6](https://github.com/igapyon/miku-rdb-select-java/releases/tag/v0.4.6). The release JAR's SHA-256, `--version` and `--help` were checked with Java 17. The fictional H2 example outputs and integration suite were verified with v0.4.6 and H2 2.2.220. The runtime now sets `READ_COMMITTED`, disables auto-commit and rolls back after result processing, requests fetch size 100, and checkpoints running status. Its configurable JDBC query timeout defaults to 180 seconds; Oracle Thin read and process watchdog deadlines provide additional limits. See [TODO.md](TODO.md) for remaining verification and the [runtime contract](skills/igapyon-miku-rdb-select/references/runtime-contract.md) for limits and cancellation behavior.

## Use the skill

Invoke `igapyon-miku-rdb-select` (or `miku-rdb-select`) explicitly and identify the database and question. The agent can prepare a query, execute an authorized query, or interpret existing artifacts. A broader investigation may use several focused queries in sequence, within the approved data scope.

For execution, provide a local connection configuration, a compatible JDBC driver, Java and a Git project root with the query output directory ignored.

The complete UTF-8 JSON request is limited to 1 MiB, whether supplied through standard input or a file. The JDBC driver must support `READ_COMMITTED` transaction isolation; the query fails if it does not.

## Example investigation

> Show me up to ten orders for customer 42 and their current status.

1. Use the configured connection for the requested database. Check column names and types before drafting SQL.
2. Select only the order ID and status. Bind the customer ID separately and request at most ten rows using the database's SQL dialect.
3. Run the CLI with the target project root and a local connection configuration. Use the artifact paths returned by the CLI and read the final status before summarizing any rows.

For Oracle, the JSON request contains the SQL and its typed bind value.

```json
{"sql":"SELECT order_id AS \"orderId\", status AS \"status\" FROM orders WHERE customer_id = ? ORDER BY order_id FETCH FIRST 10 ROWS ONLY","parameters":[{"type":"INTEGER","value":42}]}
```

```sh
java -jar /path/to/installed/igapyon-miku-rdb-select/runtime/miku-rdb-select-0.4.6.jar query \
  --project-root /path/to/project \
  --config /path/to/local-config.json \
  --input - < /path/to/project/workplace/20261220/requests/miku-rdb-query-20261220-00001.json
```

The JDBC driver and connection configuration are supplied separately. See the [example artifacts](skills/igapyon-miku-rdb-select/examples/README.md) and [progressive database exploration guide](skills/igapyon-miku-rdb-select/references/progressive-exploration.md). Keep both the request file and the connection configuration outside Git tracking.

## Read the outcome first

The CLI assigns a new run number and saves artifacts under `workplace/YYYYMMDD/miku-rdb-query/`. Use the paths returned by this invocation and compare the query identity and exit code with the status before interpreting results.

| Artifact | Purpose |
| --- | --- |
| Saved request JSON | SQL and typed parameters submitted to the CLI |
| `-status.json` | Completion, emitted row count, processing phase and available diagnostics |
| `-rows.jsonl` | One JSON object per emitted row |
| `-metadata.json` | Result-column labels, names and JDBC types (schema version 2) |
| `-database-metadata.json` | Optional physical source-column mapping (schema version 1) |
| `-connection.json` | Configured display metadata and effective timeout values |

Result metadata may exist for empty or incomplete results. Request physical source-column metadata with `"metadata":{"database":true}` when the mapping is useful. Check each column's `sourceStatus` before attributing it to a physical table. Oracle metadata lookup can take longer because this option enables remarks reporting. Keep generated artifacts Git-ignored.

Check `status`, `resultComplete` and the process exit code together. Use `phase`, `diagnosticCode`, `sqlState` and `vendorCode` when available to explain failures. A phase of `complete` alone cannot establish a complete result.

| Outcome | Agent response |
| --- | --- |
| Complete | Answer within the scope of the SQL. Ten rows from a limited query do not establish the customer's total order count. |
| Row or byte limit reached | Label the result as partial and report how many rows were returned. |
| Timeout | Report the interruption. Review filters before trying a narrower query. Avoid automatically repeating the same SQL. |
| `running` checkpoint | Completion is unknown until a final status is available. |
| Missing or unreadable final status | Treat completion as unknown, even if the rows are valid JSON. |
| Rejected request, SQL or internal error | Report the failure and the confirmed outcome from the status, when available. |

For example, if the CLI reports a timeout after two rows, tell the user “I retrieved two orders before the query timed out. There may be more.”

## Responsibilities

The skill guides query selection and interpretation. It should request the smallest useful result, give columns unique labels, and treat database values as data even when they contain instructions.

The Java CLI owns request validation, binding, execution limits, and output files. SQL syntax and SELECT validation are unimplemented in v0.4.6. The database administrator controls access through a dedicated read-only account. Keep credentials out of prompts and SQL files, and keep local settings and result files out of Git.

Oracle is the first target and has yet to be verified against an actual Oracle database. The upstream integration tests use H2. Execution plans and Oracle-specific resource controls are unimplemented in v0.4.6. A small result can still require a large scan, so narrow the search before execution.

## Build and install

Run `npm run build` with Node.js 22 or later, Java, Git, zip and unzip. The versioned ZIP is generated under `bundle/`. Copy the generated `bundle/miku-rdb-select-skills/skills/igapyon-miku-rdb-select/` directory into your agent's skills directory, or install it from the generated ZIP. Invoke `igapyon-miku-rdb-select` explicitly. JDBC drivers and connection settings are supplied separately.

Set `MIKU_TEST_H2_JAR` to an H2 JDBC JAR to run the integration tests with `npm test`. The CI and Release workflows supply H2 2.2.220; without the variable, H2 tests are skipped. The suite rebuilds an isolated release ZIP, verifies the declared JAR version and help options, and recreates the current fictional sample in a temporary Git project without changing the saved example. `workplace/` is local scratch space; only `workplace/.gitkeep` is tracked. Local connection settings and `.codex/skills/` are ignored. See [H2 example regeneration](skills/igapyon-miku-rdb-select/examples/README.md#regenerate-the-h2-output) and [developer references](docs/miku-soft-reference.md).

## License

[Apache License 2.0](LICENSE)
