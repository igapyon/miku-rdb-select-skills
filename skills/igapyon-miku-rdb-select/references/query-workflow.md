# Query workflow

Use an independently supplied JDBC driver and a local JSON configuration file. The upstream v0.2.3 configuration requires `url`, `driverClass` and `driverJar`, and permits `user` and `passwordEnv`. The latter is the name of an environment variable, not a password. Protect the configuration, environment and results. Relative config and driver paths resolve from the process current directory.

Confirm the target project's `workplace/YYYYMMDD/miku-rdb-query/` output paths are ignored and untracked by Git. The CLI checks this too. Use an already resolved work project root when available, otherwise the current Git repository root. Prepare input as UTF-8 JSON on standard input or an ignored file. SQL and typed ordered parameters share one object. Supported types are INTEGER, BIGINT, DECIMAL, VARCHAR, DATE and TIMESTAMP. DECIMAL values are strings, dates use YYYY-MM-DD and timestamps use local ISO date-time. Use a typed null for SQL NULL.

Pass `query --project-root DIR --config FILE --input FILE|-` to the installed JAR. See the runtime contract for its exact location. Record the exit code and the absolute paths in stdout. If no parseable path is returned, report the failure without selecting an unrelated run. Before reusing any path, establish that it belongs to the same queryId.

Choose the smallest meaningful query using available schema information. The CLI has no table listing, schema discovery or explain command in this version. Obtain needed schema details from the user or other authorized sources. Read-only account permissions are the access control boundary. Avoid running queries concurrently or automatically retrying a timeout.
