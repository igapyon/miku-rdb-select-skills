# Example artifacts

All connections and rows here are fictional. Both connection files are templates; the H2 file illustrates the local test configuration and optional metadata. Replace placeholder paths and connection details in a separate Git-ignored local configuration before use. The H2 database must already contain the example orders table. The optional `queryTimeoutSeconds` setting is shown as 180 seconds; omitting it also defaults to 180 seconds. Optional id, displayName and description values and effective timeout values are copied to a per-query -connection.json file; JDBC URLs, usernames and credentials are not.

- [Oracle connection](miku-rdb-select-config-oracle-example.json)
- [H2 connection](miku-rdb-select-config-h2-example.json)
- [H2 schema and fictional data](h2-orders.sql) creates the orders used by the current example.
- [Current sample definition](current-run.json) is the single source for runtime version, request path and stdout path. It selects the current run; run ID and artifact paths are derived from stdout by the consistency checks.
- The current request selects two columns for customer 42, ordered by ID, with a SQL limit of ten rows. It opts in to source-column metadata for this example.
- Current stdout shows all paths returned by the same CLI invocation, including database and connection metadata, with the project root replaced by a placeholder. The connection snapshot contains optional display metadata and effective timeout values; database metadata shows physical source columns.
- The run named by `current-run.json` uses H2 2.2.220 and three fictional orders; the query matches two orders. The `20261219` files remain as a v0.4.2 regression reference. Result metadata reflects H2; Oracle may report different JDBC types.

The current input, saved request, status, rows, result metadata, database metadata, connection snapshot and stdout share the run ID derived from the input path in `current-run.json`. Paths use `/path/to/project` in place of the temporary project root. The request's database metadata option is enabled because this example illustrates physical source columns. Ordinary result queries should leave it unset unless that mapping is useful.

Read stdout and status first, then only the needed metadata, connection context and rows, verifying the run identity. The connection sidecar and metadata files do not establish query completion. See [query workflow](../references/query-workflow.md) and [progressive exploration](../references/progressive-exploration.md).

## Regenerate the H2 output

Use Java 17, Git and H2 2.2.220. Run the following from the project root, with an absolute `H2_JAR` path and a fresh disposable directory outside Git. The SQL creates a table and inserts rows, so use a new example database only. The database filename `example-db` preserves the H2 catalog name in the metadata. `current-run.json` identifies the request and saved stdout used by the automatic reproduction test.

```sh
H2_JAR=/absolute/path/to/h2-2.2.220.jar
EXAMPLE_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/miku-rdb-example.XXXXXX")
git -C "$EXAMPLE_ROOT" init -q
printf 'workplace/\n' > "$EXAMPLE_ROOT/.gitignore"
java -cp "$H2_JAR" org.h2.tools.RunScript \
  -url "jdbc:h2:file:$EXAMPLE_ROOT/example-db" -user sa -password '' \
  -script skills/igapyon-miku-rdb-select/examples/h2-orders.sql
```

Copy the [H2 connection template](miku-rdb-select-config-h2-example.json) to a local JSON file, set `url` to `jdbc:h2:file:<EXAMPLE_ROOT>/example-db` and `driverJar` to the absolute H2 JAR path, and keep its fictional display metadata. Supply its absolute path below as `CONFIG`. Use the JAR path declared in `package.json` and pass the request path from `current-run.json`:

```sh
CONFIG=/absolute/path/to/local-h2-config.json
RUNTIME_JAR=$(node -p 'JSON.parse(require("node:fs").readFileSync("package.json")).skillRuntimeArtifacts[0]')
REQUEST=$(node -p 'JSON.parse(require("node:fs").readFileSync("skills/igapyon-miku-rdb-select/examples/current-run.json")).request')
java -jar "skills/igapyon-miku-rdb-select/$RUNTIME_JAR" query \
  --project-root "$EXAMPLE_ROOT" --config "$CONFIG" \
  --input "skills/igapyon-miku-rdb-select/examples/$REQUEST"
```

Use the returned paths, not a guessed run number. Confirm exit 0, `status: success`, `resultComplete: true`, two rows, the byte count, matching query IDs, both metadata outputs and the fictional connection metadata. Compare the rows and source columns with the saved example. The H2 integration test performs this reproduction against the extracted release ZIP and checks the saved artifacts without overwriting them. To publish a new example, copy the request and all returned artifacts from the same run into `examples/`, use their actual run date and ID consistently, replace only the temporary project-root prefix in stdout with `/path/to/project`, and update `current-run.json`. Preserve any older examples deliberately retained as history. The ZIP verifier checks the declared JAR name, exact `--version` output and required `--help` options.
