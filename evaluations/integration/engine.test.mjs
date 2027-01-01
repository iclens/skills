import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { versions } from '../lib/catalog.mjs';
import { cli, digest, json, run, scratch, snapshot, write } from '../lib/project.mjs';
import { stores } from '../contracts/store.mjs';

test('reviewed engine builds preserve both SDK probes, interfaces and ordinary artifacts', () => scratch(null, dir => {
  const { ICLENS_SDK, PATH, HOME } = process.env;
  assert(ICLENS_SDK);
  assert.equal(run(ICLENS_SDK, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.sdk);
  const probes = join(ICLENS_SDK, 'tools/engine');
  copyFileSync(join(probes, 'iclens.yaml'), join(dir, 'iclens.yaml'));
  const projects = [
    ['rustprobe', 'Cargo.toml', 'lib.rs', 'resolved.Cargo.lock'],
    ['motoprobe', 'mops.toml', 'main.mo', 'canister.most'],
  ];
  for (const [name, manifest, file] of projects) {
    mkdirSync(join(dir, name, 'src'), { recursive: true });
    copyFileSync(join(probes, name, manifest), join(dir, name, manifest));
    copyFileSync(join(probes, 'transform', file), join(dir, name, 'src', file));
  }
  const sources = snapshot(dir);
  const placement = {
    schema: 1, network: 'pocketic', environment: 'local', observed: {}, read_timeout_seconds: 3,
    subnets: { [stores.logs]: 'Application', [stores.metrics]: 'CloudEngine' },
    targets: {
      rustprobe: { subnet: stores.logs, peers: { peer: 'motoprobe' } },
      motoprobe: { subnet: stores.logs, peers: { peer: 'rustprobe' } },
    },
  };
  const path = join(dir, 'placement.json');
  function engine(code, ...args) {
    const r = run(dir, cli, ['engine', ...args, '--json', '--network', 'pocketic', '--environment', 'local',
      '--placement', 'placement.json'], { timeout: 240_000, env: { PATH, HOME, CARGO_NET_OFFLINE: 'true', ICP_TELEMETRY_DISABLED: '1' } });
    assert.equal(r.status, code, r.stderr + r.stdout);
    return JSON.parse(r.stdout);
  }
  function build(name, plan) {
    const result = engine(0, 'build', name, '--expect-digest', plan.digest);
    const file = resolve(dir, result.manifest);
    const manifest = json(file);
    const folder = dirname(file);
    assert.equal(manifest.target, name);
    assert.equal(manifest.input_digest, plan.digest);
    assert.equal(manifest.network, placement.network);
    assert.equal(manifest.environment, placement.environment);
    assert.equal(resolve(dir, result.deployable), join(folder, manifest.deployable));
    for (const [file, hash] of Object.entries(manifest.artifacts)) assert.equal(digest(readFileSync(join(folder, file))), hash);
    assert.equal(result.sha256, manifest.artifacts[manifest.deployable]);
    const wasm = new WebAssembly.Module(readFileSync(join(folder, 'canister.wasm')));
    const exports = WebAssembly.Module.exports(wasm);
    assert(!exports.some(e => e.name === 'canister_query __iclens_destinations'));
    return { manifest, wasm, exports };
  }
  write(path, placement);
  const ordinary = engine(0, 'plan');
  const baseline = projects.map(([name]) => build(name, ordinary));
  placement.targets.motoprobe.subnet = stores.metrics;
  write(path, placement);
  const draft = engine(2, 'plan');
  // Simulate the review of only these two known, side-effect-free echo methods.
  assert.deepEqual(draft.targets.map(t => t.name).sort(), projects.map(([name]) => name).sort());
  placement.reviewed_reads = draft.targets.map(t => {
    assert.equal(t.findings.length, 1);
    const [f] = t.findings;
    assert.equal(f.code, 'review_read');
    assert.equal(f.call.method, 'ping');
    assert.equal(f.transformation.timeout_seconds, 3);
    return f.transformation.read_id;
  });
  write(path, placement);
  const reviewed = engine(0, 'plan');
  assert.equal(reviewed.digest, draft.digest);
  for (const [i, [name, , , signature]] of projects.entries()) {
    const before = baseline[i];
    assert.equal(before.manifest.changes, 0);
    const after = build(name, reviewed);
    assert.equal(after.manifest.changes, 1);
    assert.deepEqual(after.manifest.calls, reviewed.targets.find(t => t.name === name).findings);
    assert.notEqual(after.manifest.artifacts['canister.wasm'], before.manifest.artifacts['canister.wasm']);
    assert.equal(after.manifest.baseline_sha256, before.manifest.artifacts['canister.wasm']);
    for (const file of ['canister.did', signature]) {
      assert(before.manifest.artifacts[file]);
      assert.equal(after.manifest.artifacts[file], before.manifest.artifacts[file]);
    }
    assert.deepEqual(after.exports, before.exports);
    assert(WebAssembly.Module.imports(after.wasm).some(e => e.name === 'call_with_best_effort_response'));
  }
  for (const [file, hash] of Object.entries(sources)) assert.equal(digest(readFileSync(join(dir, file))), hash);
  assert.deepEqual(json(path), placement);
}));
