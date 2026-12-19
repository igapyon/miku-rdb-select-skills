# Example artifacts

All connections and rows here are fictional. Both connection files are templates; the H2 file illustrates the local test configuration and optional metadata. Replace placeholder paths and connection details in a separate Git-ignored local configuration before use. The H2 database must already contain the example orders table. Optional id, displayName and description values are copied to a per-query -connection.json file; JDBC URLs, usernames and credentials are not.

- [Oracle connection](miku-rdb-select-config-oracle-example.json)
- [H2 connection](miku-rdb-select-config-h2-example.json)
- [Query request](miku-rdb-query-20261219-00001.json) selects two columns for customer 42, ordered by ID, with a SQL limit of ten rows. It opts in to source-column metadata for this example.
- [CLI stdout](output/stdout.json) shows all paths returned by the same invocation, including database and connection metadata, with the project root replaced by a placeholder.
- [Connection metadata](output/miku-rdb-query-20261219-00001-connection.json) contains only the optional id, displayName and description from the H2 configuration.
- [Database metadata](output/miku-rdb-query-20261219-00001-database-metadata.json) shows physical source columns for the two returned result columns.
- The other files in [output/](output/) are a v0.4.2 run using a local H2 database with three fictional orders. The query matches two orders. Result metadata reflects H2; Oracle may report different JDBC types.

The input, saved request, status, rows, result metadata, database metadata, connection snapshot and stdout all use queryId `miku-rdb-query-20261219-00001`. Paths use `/path/to/project` in place of the temporary project root. The request's database metadata option is enabled because this example illustrates physical source columns. Ordinary result queries should leave it unset unless that mapping is useful.

Read stdout and status first, then only the needed metadata, connection context and rows, verifying the run identity. The connection sidecar and metadata files do not establish query completion. See [query workflow](../references/query-workflow.md) and [progressive exploration](../references/progressive-exploration.md).
