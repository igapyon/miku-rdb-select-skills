import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { version, skillRuntimeArtifacts } = JSON.parse(readFileSync('package.json', 'utf8'));
const verifier = path.resolve('scripts/verify-release-zip.mjs');

for (const scenario of [
  { name: 'rejects a JAR with a different version', version: '0.4.2', help: 'query --project-root --config --input --version', expected: /--version check/ },
  { name: 'rejects a JAR with incomplete help', version: '0.4.3', help: 'query --project-root --config', expected: /--help contract/ }
]) {
  test(scenario.name, (t) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'miku-rdb-cli-contract-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    execFileSync('npm', ['run', 'build:bundle:zip']);
    const zip = path.resolve(`bundle/igapyon-miku-rdb-select-skills-${version}.zip`);
    execFileSync('unzip', ['-q', zip, '-d', dir]);
    const source = `public class Fixture { public static void main(String[] args) { System.out.println(args[0].equals("--version") ? "${scenario.version}" : "${scenario.help}"); } }`;
    writeFileSync(path.join(dir, 'Fixture.java'), source);
    execFileSync('javac', ['Fixture.java'], { cwd: dir });
    const jar = path.join(dir, 'skills/igapyon-miku-rdb-select', skillRuntimeArtifacts[0]);
    rmSync(jar);
    execFileSync('jar', ['cfe', jar, 'Fixture', 'Fixture.class'], { cwd: dir });
    const modified = path.join(os.tmpdir(), `miku-contract-${path.basename(dir)}.zip`);
    t.after(() => rmSync(modified, { force: true }));
    execFileSync('zip', ['-qr', modified, 'skills'], { cwd: dir });
    const result = spawnSync(process.execPath, [verifier, modified], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, scenario.expected);
  });
}
