import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { validateCurrentExample } from '../scripts/verify-release-zip.mjs';

const h2 = process.env.MIKU_TEST_H2_JAR;
const { version, skillRuntimeArtifacts } = JSON.parse(readFileSync('package.json', 'utf8'));
const zip = path.resolve(`bundle/igapyon-miku-rdb-select-skills-${version}.zip`);

test('bundled CLI preserves query, metadata, connection and diagnostic contracts', { skip: !h2 && 'Set MIKU_TEST_H2_JAR to the H2 JDBC JAR' }, (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'miku-rdb-skill-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync('npm', ['run', 'build:bundle:zip']);
  const installRoot = path.join(root, 'install');
  execFileSync('unzip', ['-q', zip, '-d', installRoot]);
  const jar = path.join(installRoot, 'skills/igapyon-miku-rdb-select', skillRuntimeArtifacts[0]);
  execFileSync('git', ['init', '-q', root]);
  writeFileSync(path.join(root, '.gitignore'), 'workplace/\n');
  const url = `jdbc:h2:file:${root}/db`;
  execFileSync('java', ['-cp', h2, 'org.h2.tools.Shell', '-url', url, '-user', 'sa', '-password', '', '-sql', 'CREATE TABLE orders(id INT, customer INT); INSERT INTO orders VALUES (1, 42), (2, 99)']);
  const config = path.join(root, 'config.json');
  writeFileSync(config, JSON.stringify({ id: 'test', displayName: 'Test DB', description: 'Fictional test database', url, driverClass: 'org.h2.Driver', driverJar: h2, user: 'sa' }));
  const run = (value, includeDatabaseMetadata = false) => {
    const request = { sql: 'SELECT id FROM orders WHERE customer = ?', parameters: [{ type: 'INTEGER', value }] };
    if (includeDatabaseMetadata) request.metadata = { database: true };
    const result = spawnSync('java', ['-jar', jar, 'query', '--project-root', root, '--config', config, '--input', '-'], { input: JSON.stringify(request), encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const paths = JSON.parse(result.stdout);
    const savedRequest = JSON.parse(readFileSync(paths.input, 'utf8'));
    assert.deepEqual(savedRequest, request);
    const status = JSON.parse(readFileSync(paths.status, 'utf8'));
    const metadata = JSON.parse(readFileSync(paths.metadata, 'utf8'));
    assert.equal(status.queryId, metadata.queryId);
    assert.equal(status.phase, 'complete');
    assert.equal(metadata.schemaVersion, 2);
    assert.equal(status.resultComplete, true);
    assert.ok(paths.connection);
    assert.deepEqual(JSON.parse(readFileSync(paths.connection, 'utf8')), { id: 'test', displayName: 'Test DB', description: 'Fictional test database', queryTimeoutSeconds: 180, oracleReadTimeoutSeconds: null, processTimeoutSeconds: 550 });
    if (includeDatabaseMetadata) {
      assert.ok(paths.databaseMetadata);
      const databaseMetadata = JSON.parse(readFileSync(paths.databaseMetadata, 'utf8'));
      assert.equal(databaseMetadata.schemaVersion, 1);
      assert.equal(databaseMetadata.queryId, status.queryId);
      assert.equal(databaseMetadata.columns[0].resultColumnIndex, metadata.columns[0].index);
      assert.equal(databaseMetadata.columns[0].sourceStatus, 'matched');
    } else {
      assert.equal(paths.databaseMetadata, undefined);
    }
    return { paths, status };
  };
  const first = run(42, true);
  assert.equal(first.status.rowsEmitted, 1);
  assert.equal(JSON.parse(readFileSync(first.paths.rows, 'utf8')).ID, 1);
  const second = run(-1);
  assert.equal(second.status.rowsEmitted, 0);
  assert.notEqual(first.paths.input, second.paths.input);

  const failed = spawnSync('java', ['-jar', jar, 'query', '--project-root', root, '--config', config, '--input', '-'], { input: JSON.stringify({ sql: 'SELECT missing_column FROM orders', parameters: [] }), encoding: 'utf8' });
  assert.equal(failed.status, 5, failed.stderr);
  const failedPaths = JSON.parse(failed.stdout);
  const failedStatus = JSON.parse(readFileSync(failedPaths.status, 'utf8'));
  assert.equal(failedStatus.status, 'sql_error');
  assert.equal(failedStatus.phase, 'prepare');
  assert.equal(failedStatus.diagnosticCode, 'JDBC_ERROR');
  assert.equal(typeof failedStatus.sqlState, 'string');
  assert.equal(typeof failedStatus.vendorCode, 'number');
});

test('saved example artifacts describe the same successful current run', () => {
  validateCurrentExample(path.resolve('skills/igapyon-miku-rdb-select'), '0.4.6');
  const exampleRoot = path.resolve('skills/igapyon-miku-rdb-select/examples');
  const current = JSON.parse(readFileSync(path.join(exampleRoot, 'current-run.json'), 'utf8'));
  assert.equal(current.runtimeVersion, '0.4.6');
  const requestName = current.request;
  const runId = path.basename(requestName, '.json');
  const stdoutName = current.stdout;
  const outputRoot = path.join(exampleRoot, 'output');
  const input = JSON.parse(readFileSync(path.join(exampleRoot, requestName), 'utf8'));
  const savedInput = JSON.parse(readFileSync(path.join(outputRoot, `${runId}.json`), 'utf8'));
  assert.deepEqual(savedInput, input);
  const status = JSON.parse(readFileSync(path.join(outputRoot, `${runId}-status.json`), 'utf8'));
  const resultMetadata = JSON.parse(readFileSync(path.join(outputRoot, `${runId}-metadata.json`), 'utf8'));
  const databaseMetadata = JSON.parse(readFileSync(path.join(outputRoot, `${runId}-database-metadata.json`), 'utf8'));
  const rows = readFileSync(path.join(outputRoot, `${runId}-rows.jsonl`), 'utf8');
  const stdout = JSON.parse(readFileSync(path.join(exampleRoot, stdoutName), 'utf8'));
  assert.equal(status.queryId, resultMetadata.queryId);
  assert.equal(status.queryId, databaseMetadata.queryId);
  assert.equal(status.status, 'success');
  assert.equal(status.resultComplete, true);
  assert.equal(status.phase, 'complete');
  assert.equal(status.rowsEmitted, 2);
  assert.equal(status.bytesEmitted, Buffer.byteLength(rows));
  const parsedRows = rows.trimEnd().split("\n").map(line => JSON.parse(line));
  assert.equal(parsedRows.length, status.rowsEmitted);
  assert.deepEqual(parsedRows, [{ orderId: 101, status: "OPEN" }, { orderId: 102, status: "SHIPPED" }]);
  assert.deepEqual(Object.keys(stdout).sort(), ["connection", "databaseMetadata", "input", "metadata", "rows", "status"]);
  const connection = JSON.parse(readFileSync(path.join(outputRoot, path.basename(stdout.connection)), "utf8"));
  assert.deepEqual(connection, { id: "h2-example", displayName: "Local H2 example", description: "Fictional orders used by the skill example.", queryTimeoutSeconds: 180, oracleReadTimeoutSeconds: null, processTimeoutSeconds: 550 });
  assert.equal(resultMetadata.schemaVersion, 2);
  assert.equal(databaseMetadata.schemaVersion, 1);
  assert.deepEqual(databaseMetadata.columns.map(column => column.resultColumnIndex), resultMetadata.columns.map(column => column.index));
  assert.ok(databaseMetadata.columns.every((column) => column.sourceStatus === 'matched'));
  for (const [key, outputPath] of Object.entries(stdout)) {
    const fileName = path.basename(outputPath);
    assert.ok(existsSync(path.join(outputRoot, fileName)), `${key} output is missing`);
    assert.ok(fileName.includes(status.queryId), `${key} output has a different run identity`);
  }
});

test('packaged H2 SQL and templates reproduce the saved example without modifying it', { skip: !h2 && 'Set MIKU_TEST_H2_JAR to the H2 JDBC JAR' }, (t) => {
  const exampleRoot = path.resolve('skills/igapyon-miku-rdb-select/examples');
  const root = mkdtempSync(path.join(os.tmpdir(), 'miku-rdb-example-repro-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync('npm', ['run', 'build:bundle:zip']);
  const install = path.join(root, 'install');
  execFileSync('unzip', ['-q', zip, '-d', install]);
  const packagedExamples = path.join(install, 'skills/igapyon-miku-rdb-select/examples');
  const current = JSON.parse(readFileSync(path.join(packagedExamples, 'current-run.json'), 'utf8'));
  const runId = path.basename(current.request, '.json');
  execFileSync('git', ['init', '-q', root]);
  writeFileSync(path.join(root, '.gitignore'), 'workplace/\n');
  const url = `jdbc:h2:file:${root}/example-db`;
  execFileSync('java', ['-cp', h2, 'org.h2.tools.RunScript', '-url', url, '-user', 'sa', '-password', '', '-script', path.join(packagedExamples, 'h2-orders.sql')]);
  const template = JSON.parse(readFileSync(path.join(packagedExamples, 'miku-rdb-select-config-h2-example.json'), 'utf8'));
  const config = path.join(root, 'h2-config.json');
  writeFileSync(config, JSON.stringify({ ...template, url, driverJar: h2 }));
  const jar = path.join(install, 'skills/igapyon-miku-rdb-select', skillRuntimeArtifacts[0]);
  const requestPath = path.join(packagedExamples, current.request);
  const before = readFileSync(requestPath, 'utf8');
  const result = spawnSync('java', ['-jar', jar, 'query', '--project-root', root, '--config', config, '--input', requestPath], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const actualPaths = JSON.parse(result.stdout);
  assert.deepEqual(JSON.parse(readFileSync(actualPaths.input, 'utf8')), JSON.parse(before));
  const expectedStdout = JSON.parse(readFileSync(path.join(packagedExamples, current.stdout), 'utf8'));
  const basenamePaths = Object.fromEntries(Object.entries(actualPaths).map(([key, value]) => [key, path.basename(value)]));
  assert.deepEqual(Object.keys(basenamePaths).sort(), Object.keys(expectedStdout).sort());
  const savedOutput = path.join(packagedExamples, 'output');
  const actualRows = readFileSync(actualPaths.rows, 'utf8');
  const savedRows = readFileSync(path.join(savedOutput, `${runId}-rows.jsonl`), 'utf8');
  assert.equal(actualRows, savedRows);
  const actualStatus = JSON.parse(readFileSync(actualPaths.status, 'utf8'));
  const savedStatus = JSON.parse(readFileSync(path.join(savedOutput, `${runId}-status.json`), 'utf8'));
  assert.equal(actualStatus.status, 'success');
  assert.equal(actualStatus.phase, 'complete');
  assert.equal(actualStatus.resultComplete, true);
  assert.equal(actualStatus.rowsEmitted, savedStatus.rowsEmitted);
  assert.equal(actualStatus.bytesEmitted, Buffer.byteLength(actualRows));
  assert.deepEqual({ ...actualStatus, queryId: null }, { ...savedStatus, queryId: null });
  const actualId = actualStatus.queryId;
  const date = actualId.match(/^miku-rdb-query-(\d{8})-\d{5}$/)?.[1];
  assert.ok(date);
  for (const [key, savedPath] of Object.entries(expectedStdout)) {
    const expected = savedPath.replace('/path/to/project', realpathSync(root)).replaceAll(runId, actualId).replace(`/workplace/${runId.slice(15, 23)}/`, `/workplace/${date}/`);
    assert.equal(actualPaths[key], expected);
  }
  const actualMetadata = JSON.parse(readFileSync(actualPaths.metadata, 'utf8'));
  assert.equal(actualMetadata.queryId, actualId);
  const savedMetadata = JSON.parse(readFileSync(path.join(savedOutput, `${runId}-metadata.json`), 'utf8'));
  assert.deepEqual({ ...actualMetadata, queryId: null }, { ...savedMetadata, queryId: null });
  const actualDbMetadata = JSON.parse(readFileSync(actualPaths.databaseMetadata, 'utf8'));
  assert.equal(actualDbMetadata.queryId, actualId);
  const savedDbMetadata = JSON.parse(readFileSync(path.join(savedOutput, `${runId}-database-metadata.json`), 'utf8'));
  assert.deepEqual({ ...actualDbMetadata, queryId: null }, { ...savedDbMetadata, queryId: null });
  assert.deepEqual(JSON.parse(readFileSync(actualPaths.connection, 'utf8')), JSON.parse(readFileSync(path.join(savedOutput, `${runId}-connection.json`), 'utf8')));
  assert.equal(readFileSync(requestPath, 'utf8'), before);
});
