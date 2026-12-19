# Example artifacts

All connections and rows here are fictional. The Oracle connection file is a template. The H2 connection file illustrates the local test configuration. Replace placeholder paths and connection details in a separate Git-ignored local configuration before use. The H2 database must already contain the example orders table.

- [Oracle connection](miku-rdb-select-config-oracle-example.json)
- [H2 connection](miku-rdb-select-config-h2-example.json)
- [Query request](miku-rdb-query-20261219-00001.json) selects two columns for customer 42, ordered by ID, with a SQL limit of ten rows.
- [CLI stdout](output/stdout.json) shows the returned absolute paths, with the project root replaced by a placeholder.
- The other files in [output/](output/) are the saved request, JSONL rows, status and column metadata produced by v0.2.3 using a local H2 database containing three fictional orders. The query matches two orders. The metadata reflects H2, and Oracle may report different JDBC types.

Read stdout, status, metadata and rows in that order, verifying the run identity. See [query workflow](../references/query-workflow.md) and [progressive exploration](../references/progressive-exploration.md).
