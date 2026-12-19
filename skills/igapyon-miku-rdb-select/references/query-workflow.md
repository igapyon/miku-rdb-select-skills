# Query workflow

Use an independently supplied JDBC driver and a local JSON configuration file. The upstream v0.2.3 configuration requires `url`, `driverClass` and `driverJar`, and permits `user` and `passwordEnv`. The latter is the name of an environment variable, not a password. Protect the configuration, environment and results. Relative config and driver paths resolve from the process current directory.

Confirm the target project's `workplace/YYYYMMDD/miku-rdb-query/` output paths are ignored and untracked by Git. The CLI checks this too. Use an already resolved work project root when available, otherwise the current Git repository root. Prepare input as UTF-8 JSON on standard input or an ignored file. SQL and typed ordered parameters share one object. Format each parameter object on its own single line in the JSON array. Supported types are INTEGER, BIGINT, DECIMAL, VARCHAR, DATE and TIMESTAMP. DECIMAL values are strings, dates use YYYY-MM-DD and timestamps use local ISO date-time. Use a typed null for SQL NULL.

Pass `query --project-root DIR --config FILE --input FILE|-` to the installed JAR. See the runtime contract for its exact location. Record the exit code and the absolute paths in stdout. If no parseable path is returned, report the failure without selecting an unrelated run. Before reusing any path, establish that it belongs to the same queryId.

Choose the smallest meaningful query using available schema information. The CLI has no table listing, schema discovery or explain command in this version. Obtain needed schema details from the user or other authorized sources. Read-only account permissions are the access control boundary. Avoid running queries concurrently or automatically retrying a timeout.

## Select and configure the connection

1. Identify the requested database/environment and approved data scope. Reuse the configuration path the user supplied or previously selected explicitly for this investigation. If none was selected, check for known local configuration filenames in the work project (for example `miku-rdb-select-config-*.json`); ask the user to choose if ambiguous. Never select a production connection by guessing. Do not print configuration contents or credentials in the conversation.
2. If no configuration exists, show the relevant [Oracle](../examples/miku-rdb-select-config-oracle-example.json) or [H2](../examples/miku-rdb-select-config-h2-example.json) template. Have the user provide the appropriate driver, URL and read-only account. Store the adapted configuration in an ignored, untracked local file; use `passwordEnv` for credentials and let the user configure that environment variable outside the prompt. Do not copy real connection settings into the installed skill.
3. Confirm the target root, selected config and driver paths. Use absolute paths to avoid resolution differences between the project and skill directories. Check Java, Git and the bundled JAR's availability.
4. Prepare a request in the form of [miku-rdb-query-20261219-00001.json](../examples/miku-rdb-query-20261219-00001.json). Prefer stdin so the CLI allocates the canonical input name. If a handoff file is needed, use the illustrated naming convention in a separate ignored staging directory such as `workplace/YYYYMMDD/requests/`. The example date and sequence are illustrative; the CLI allocates the actual run identifier under `miku-rdb-query/`. The exact command shape is:

```sh
java -jar /path/to/installed/igapyon-miku-rdb-select/runtime/miku-rdb-select-0.2.3.jar query \
  --project-root /path/to/project \
  --config /path/to/project/miku-rdb-select-config-example.json \
  --input /path/to/project/workplace/20261219/requests/miku-rdb-query-20261219-00001.json
```

5. Read the returned paths, status and relevant rows as shown in the [example artifacts](../examples/README.md). For an authorized investigation that needs more than one query, follow [progressive database exploration](progressive-exploration.md).
