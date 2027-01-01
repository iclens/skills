import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const root = resolve(import.meta.dirname, '../..');
export const evaluations = join(root, 'evaluations');
export const fixtures = join(evaluations, 'fixtures');
export const read = path => readFileSync(path, 'utf8');
export const json = path => JSON.parse(read(path));
export const write = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
export const digest = data => createHash('sha256').update(data).digest('hex');
export const packages = json(join(root, 'package.json')).devDependencies;
// Hash and run the binary selected by the package launcher for this host.
const bin = join(root, 'node_modules/@iclens/cli/bin');
const platformBinary = join(bin, process.platform + '-' + process.arch, 'iclens');
export const cli = existsSync(platformBinary) ? platformBinary : join(bin, 'iclens');

// Rustup needs its installed toolchains even when a fixture has a disposable HOME.
export const offlineCargo = {
  PATH: process.env.PATH, CARGO_NET_OFFLINE: 'true',
  RUSTUP_HOME: process.env.RUSTUP_HOME ?? join(homedir(), '.rustup'),
};

export function snapshot(dir) {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true });
  const result = {};
  for (const file of files) {
    const path = join(file.parentPath, file.name);
    assert(!file.isSymbolicLink(), 'Unexpected symlink in ' + path);
    if (file.isFile()) result[path.slice(dir.length + 1)] = digest(readFileSync(path));
  }
  return Object.fromEntries(Object.keys(result).sort().map(key => [key, result[key]]));
}

export function scratch(name, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'iclens-eval-'));
  try {
    if (name) cpSync(join(fixtures, name), dir, { recursive: true });
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function run(cwd, bin, args, options = {}) {
  const result = spawnSync(bin, args, { cwd, encoding: 'utf8', timeout: 120_000, ...options });
  if (result.error) throw result.error;
  assert.equal(result.signal, null, result.stderr);
  return result;
}

// Never inherit identity, network or tool overrides from a developer's shell.
export function invoke(cwd, args, { input, env = {} } = {}) {
  const result = run(cwd, cli, [...args, '--json'], {
    input, env: { HOME: cwd, PATH: '', ICP_TELEMETRY_DISABLED: '1', ...env },
  });
  assert(result.stdout, result.stderr);
  const out = JSON.parse(result.stdout);
  assert.equal(out.cli, packages['@iclens/cli']);
  assert.equal(out.schema, 1);
  assert.equal(result.status, out.ok ? 0 : 1, result.stderr);
  return out;
}
