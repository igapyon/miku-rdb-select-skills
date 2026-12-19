import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const verifier = path.resolve('scripts/verify-release-zip.mjs');
const scenarios = [
  ['version', (dir, current) => { current.runtimeVersion = '0.0.0'; save(path.join(dir, 'current-run.json'), current); }],
  ['stdout item', (dir, current, stdout) => { delete stdout.rows; save(path.join(dir, current.stdout), stdout); }],
  ['run ID', (dir, current, stdout) => { stdout.status = stdout.status.replace('-00001-', '-00002-'); save(path.join(dir, current.stdout), stdout); }],
  ['missing artifact', (dir, current, stdout) => { rmSync(path.join(dir, 'output', path.basename(stdout.rows))); }],
  ['status schema', (dir, current, stdout) => { const file = path.join(dir, 'output', path.basename(stdout.status)); const data = read(file); data.schemaVersion = 9; save(file, data); }],
  ['saved request', (dir, current, stdout) => { save(path.join(dir, 'output', path.basename(stdout.input)), { sql: 'SELECT 0' }); }]
];

function read(file) { return JSON.parse(readFileSync(file, 'utf8')); }
function save(file, data) { writeFileSync(file, JSON.stringify(data)); }

test('release verifier rejects inconsistent sample files inside the ZIP', (t) => {
  execFileSync('npm', ['run', 'build:bundle:zip']);
  const sourceZip = path.resolve(`bundle/igapyon-miku-rdb-select-skills-${version}.zip`);
  for (const [name, modify] of scenarios) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'miku-example-contract-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    execFileSync('unzip', ['-q', sourceZip, '-d', dir]);
    const examples = path.join(dir, 'skills/igapyon-miku-rdb-select/examples');
    const current = read(path.join(examples, 'current-run.json'));
    modify(examples, current, read(path.join(examples, current.stdout)));
    const modifiedZip = path.join(dir, 'modified.zip');
    execFileSync('zip', ['-qr', modifiedZip, 'skills'], { cwd: dir });
    const result = spawnSync(process.execPath, [verifier, modifiedZip], { encoding: 'utf8' });
    assert.notEqual(result.status, 0, name);
    assert.match(result.stderr, /verify-release-zip/, name);
  }
});
