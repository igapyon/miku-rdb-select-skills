#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoName = "miku-rdb-select-skills";
const skillName = "igapyon-miku-rdb-select";
const requiredFiles = ["SKILL.md", "references/runtime-contract.md", "references/query-workflow.md", "references/result-interpretation.md", "references/examples.md", "references/progressive-exploration.md", "examples/README.md", "examples/miku-rdb-select-config-oracle-example.json", "examples/miku-rdb-select-config-h2-example.json", "examples/miku-rdb-query-20261219-00001.json", "examples/output/stdout.json", "examples/output/miku-rdb-query-20261219-00001.json", "examples/output/miku-rdb-query-20261219-00001-rows.jsonl", "examples/output/miku-rdb-query-20261219-00001-status.json", "examples/output/miku-rdb-query-20261219-00001-metadata.json", "examples/output/miku-rdb-query-20261219-00001-database-metadata.json", "examples/output/miku-rdb-query-20261219-00001-connection.json"];
requiredFiles.push("examples/h2-orders.sql");
const packageJson = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
requiredFiles.push("examples/current-run.json");

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`[verify-release-zip] ${error.message}\n`);
    process.exitCode = 1;
  }
}

function main() {
  const suppliedPath = process.argv[2];
  if (!suppliedPath || process.argv.length !== 3) {
    throw new Error("usage: node scripts/verify-release-zip.mjs <staged-release.zip>");
  }

  const zipPath = path.resolve(process.cwd(), suppliedPath);
  if (!fs.existsSync(zipPath) || !fs.statSync(zipPath).isFile() || fs.statSync(zipPath).size === 0) {
    throw new Error(`release ZIP is missing, not a file, or empty: ${zipPath}`);
  }

  const artifacts = validateArtifactDeclarations();
  try {
    execFileSync("unzip", ["-tqq", zipPath], { cwd: repoRoot, encoding: "utf8" });
  } catch (error) {
    throw new Error(`invalid release ZIP: ${zipPath}`, { cause: error });
  }

  const entries = listEntries(zipPath);
  validateEntries(entries, artifacts);

  const extractionRoot = fs.mkdtempSync(path.join(os.tmpdir(), `${repoName}-release-smoke-`));
  try {
    execFileSync("unzip", ["-q", zipPath, "-d", extractionRoot], {
      cwd: extractionRoot,
      encoding: "utf8"
    });

    const skillRoot = path.join(extractionRoot, "skills", skillName);
    for (const required of requiredFiles) {
      const requiredPath = path.join(skillRoot, required);
      if (!fs.existsSync(requiredPath) || !fs.statSync(requiredPath).isFile()) {
        throw new Error(`required file was not extracted from release ZIP: skills/${skillName}/${required}`);
      }
    }
    const declaredRuntimeVersions = Object.fromEntries(artifacts
      .filter((relative) => relative.endsWith(".jar"))
      .map((relative) => [relative, path.basename(relative).replace(/^miku-rdb-select-/, "").replace(/\.jar$/, "")]));
    validateCurrentExample(skillRoot, Object.values(declaredRuntimeVersions)[0]);

    for (const relative of artifacts) {
      const artifact = path.join(skillRoot, relative);
      if (!fs.existsSync(artifact) || !fs.statSync(artifact).isFile() || fs.statSync(artifact).size === 0) {
        throw new Error(`required CLI artifact is missing or empty in extracted release ZIP: ${relative}`);
      }
      const isJar = relative.endsWith(".jar");
      const command = isJar ? "java" : process.execPath;
      const args = isJar ? ["-jar", artifact, "--version"] : [artifact, "--version"];
      try {
        const versionOutput = execFileSync(command, args, {
          cwd: extractionRoot,
          encoding: "utf8",
          timeout: 30000
        });
        if (isJar && versionOutput.trim() !== path.basename(relative, ".jar").replace("miku-rdb-select-", "")) {
          throw new Error(`--version returned ${JSON.stringify(versionOutput.trim())}; expected the version declared by ${relative}`);
        }
      } catch (error) {
        throw new Error(`required CLI failed its --version check from the staged ZIP: ${relative}`, { cause: error });
      }
      if (isJar) {
        try {
          const helpOutput = execFileSync(command, ["-jar", artifact, "--help"], {
            cwd: extractionRoot, encoding: "utf8", timeout: 30000
          });
          for (const term of ["query", "--project-root", "--config", "--input", "--version"]) {
            if (!helpOutput.includes(term)) throw new Error(`--help is missing ${term}`);
          }
        } catch (error) {
          throw new Error(`required CLI failed its --help contract from the staged ZIP: ${relative}`, { cause: error });
        }
      }
    }
  } finally {
    fs.rmSync(extractionRoot, { recursive: true, force: true });
  }

  process.stdout.write(`[verify-release-zip] verified ${path.basename(zipPath)} with Node.js ${process.versions.node}\n`);
}

export function validateCurrentExample(skillRoot, expectedRuntimeVersion) {
  const examplesRoot = path.join(skillRoot, "examples");
  const definition = JSON.parse(fs.readFileSync(path.join(examplesRoot, "current-run.json"), "utf8"));
  if (definition.runtimeVersion !== expectedRuntimeVersion) throw new Error("current example runtime version does not match the declared runtime artifact");
  if (typeof definition.request !== "string" || path.basename(definition.request) !== definition.request || !definition.request.endsWith(".json")) {
    throw new Error("current example request must be a JSON filename");
  }
  if (typeof definition.stdout !== "string" || !definition.stdout.startsWith("output/") || definition.stdout.includes("..")) {
    throw new Error("current example stdout must be under examples/output");
  }
  const stdoutFile = path.join(examplesRoot, definition.stdout);
  const stdout = JSON.parse(fs.readFileSync(stdoutFile, "utf8"));
  const keys = ["input", "status", "rows", "metadata", "databaseMetadata", "connection"];
  if (Object.keys(stdout).sort().join(",") !== [...keys].sort().join(",")) throw new Error("current example stdout has an unexpected artifact set");
  const inputId = path.basename(stdout.input, ".json");
  if (definition.request !== `${inputId}.json` || !/^miku-rdb-query-\d{8}-\d{5}$/.test(inputId)) throw new Error("current example request and stdout run ID do not match");
  const outputRoot = path.join(examplesRoot, "output");
  const artifacts = Object.fromEntries(keys.map((key) => {
    const value = stdout[key];
    if (typeof value !== "string") throw new Error(`current example stdout path is missing: ${key}`);
    const suffixes = { input: ".json", status: "-status.json", rows: "-rows.jsonl", metadata: "-metadata.json", databaseMetadata: "-database-metadata.json", connection: "-connection.json" };
    const filename = `${inputId}${suffixes[key]}`;
    const date = inputId.slice(15, 23);
    if (value !== `/path/to/project/workplace/${date}/miku-rdb-query/${filename}`) throw new Error(`invalid current example stdout path: ${key}`);
    const file = path.join(outputRoot, filename);
    if (!fs.existsSync(file)) throw new Error(`current example artifact is missing: ${filename}`);
    return [key, file];
  }));
  const savedRequest = JSON.parse(fs.readFileSync(path.join(examplesRoot, definition.request), "utf8"));
  const requestArtifact = JSON.parse(fs.readFileSync(artifacts.input, "utf8"));
  if (JSON.stringify(savedRequest) !== JSON.stringify(requestArtifact)) throw new Error("current example saved request differs from declared request");
  const status = JSON.parse(fs.readFileSync(artifacts.status, "utf8"));
  const metadata = JSON.parse(fs.readFileSync(artifacts.metadata, "utf8"));
  const databaseMetadata = JSON.parse(fs.readFileSync(artifacts.databaseMetadata, "utf8"));
  const connection = JSON.parse(fs.readFileSync(artifacts.connection, "utf8"));
  const rows = fs.readFileSync(artifacts.rows, "utf8").trimEnd().split(/\r?\n/).filter(Boolean);
  rows.forEach((row) => JSON.parse(row));
  for (const item of [status, metadata, databaseMetadata]) if (item.queryId !== inputId) throw new Error("current example artifacts have inconsistent query IDs");
  if (status.schemaVersion !== 1 || status.phase !== "complete" || status.status !== "success" || status.resultComplete !== true || status.rowsEmitted !== rows.length) throw new Error("current example status does not describe complete rows");
  if (status.bytesEmitted !== fs.statSync(artifacts.rows).size || metadata.schemaVersion !== 2 || databaseMetadata.schemaVersion !== 1 || !Array.isArray(metadata.columns) || !Array.isArray(databaseMetadata.columns) || !connection.id) throw new Error("current example metadata or row byte count is inconsistent");
  if (JSON.stringify(metadata.columns.map((column) => column.index)) !== JSON.stringify(databaseMetadata.columns.map((column) => column.resultColumnIndex))) throw new Error("current example metadata columns do not match");
}

function validateArtifactDeclarations() {
  if (!Array.isArray(packageJson.skillRuntimeArtifacts)) {
    throw new Error("package.json skillRuntimeArtifacts must be an array");
  }

  for (const relative of packageJson.skillRuntimeArtifacts) {
    if (typeof relative !== "string" || !relative.startsWith("runtime/") ||
        relative.includes("\\") || relative.split("/").some((part) => !part || part === "." || part === "..") ||
        !/\.(?:mjs|jar)$/.test(relative)) {
      throw new Error(`invalid required CLI artifact path in package.json: ${relative}`);
    }
  }
  return packageJson.skillRuntimeArtifacts;
}

function listEntries(zipPath) {
  const output = execFileSync("unzip", ["-Z1", zipPath], { cwd: repoRoot, encoding: "utf8" });
  return output.split(/\r?\n/).filter(Boolean);
}

function validateEntries(entries, artifacts) {
  const required = [
    ...requiredFiles.map((relative) => `skills/${skillName}/${relative}`),
    ...artifacts.map((relative) => `skills/${skillName}/${relative}`)
  ];
  for (const entry of required) {
    if (!entries.includes(entry)) throw new Error(`missing zip entry: ${entry}`);
  }

  for (const entry of entries) {
    const pathParts = entry.replace(/\/$/, "").split("/");
    if (entry.includes("\\") || path.posix.isAbsolute(entry) || /^[A-Za-z]:/.test(pathParts[0]) ||
        pathParts.some((part) => !part || part === "." || part === "..")) {
      throw new Error(`unsafe path in release ZIP: ${entry}`);
    }
    if (pathParts.includes(".DS_Store") || pathParts.includes("node_modules") ||
        ["tests", "docs", "bundle", "workplace"].includes(pathParts[0])) {
      throw new Error(`forbidden entry in release ZIP: ${entry}`);
    }
  }
}
