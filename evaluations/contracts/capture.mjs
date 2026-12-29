import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixtures, invoke, json, packages, root, scratch, snapshot, write } from '../lib/project.mjs';
import { ids, stores, replies } from './store.mjs';

export const seeds = json(join(import.meta.dirname, 'observations.json'));
export const previews = ['two-canisters-preview', 'workspace-and-vite'];

export function preview(dir, extra = {}) {
  const mapping = json(join(dir, '.icp/data/mappings/production.ids.json'));
  const setup = { network: 'mainnet', canisters: Object.values(mapping).sort(),
    hosts: mapping.site ? { logs: ids.shop, metrics: stores.metrics, visitors: stores.logs }
      : { logs: stores.metrics, metrics: stores.metrics, traces: stores.metrics },
    ...(mapping.site && { frontend: mapping.site, site: 4 }), ...extra };
  const input = 'ic1_' + Buffer.from(JSON.stringify(setup)).toString('hex') + '\n';
  // The preview reads the installed Vite version without running the build.
  if (mapping.site) {
    const vite = join(dir, 'site/node_modules/vite');
    mkdirSync(vite, { recursive: true });
    copyFileSync(join(root, 'node_modules/vite/package.json'), join(vite, 'package.json'));
  }
  const before = snapshot(dir);
  const output = invoke(dir, ['connect', '-', '--preview'], { input, env: {
    PATH: process.env.PATH, CARGO_NET_OFFLINE: 'true', RUSTUP_HOME: process.env.RUSTUP_HOME ?? process.env.HOME + '/.rustup',
    ICLENS_ICP: join(dir, 'no-network'),
  } });
  assert.deepEqual(snapshot(dir), before, 'Preview modified project files');
  return output;
}

// PATH contains no ICP client. Only the local reply table can service a request.
const transport = `#!${process.execPath}
const [group, verb, id, method, arg, ...options] = process.argv.slice(2);
const strict = process.env.ICLENS_STRICT_READS === 'true';
const replies = JSON.parse(require('node:fs').readFileSync('responses.json'));
if (group !== 'canister' || !['call', 'status'].includes(verb)) process.exit(1);
if (verb === 'call' && options.includes('--query') === strict) process.exit(1);
const key = verb === 'status' ? id : method === 'get_producer_owner'
  ? 'owner' + Buffer.from(arg, 'hex').readUInt32LE(arg.length / 2 - 4) : method;
if (typeof replies[key] !== 'string') process.exit(1);
process.stdout.write(replies[key]);
`;

export function capture(seed, { strict = true, embedded = false } = {}) {
  return scratch(null, dir => {
    const path = '.iclens/connect-1/manifest.json';
    const producers = seed.producers ?? [{ name: 'shop', canister: ids.shop, expected: '0'.repeat(64) }];
    const frontend = producers.find(p => p.site);
    const targets = producers.filter(p => !p.site).map(p => ({
      name: p.name, canister: p.canister, language: 'motoko', deployable: 'shop.wasm', sha256: p.expected,
      signals: seed.signal ? [seed.signal] : ['logs', 'metrics'],
      destinations: seed.signal ? { [seed.signal]: stores[seed.signal] } : { logs: stores.metrics, metrics: stores.metrics },
      flush_seconds: 60, min_severity: 9, coverage: {},
    }));
    mkdirSync(join(dir, '.iclens/connect-1'), { recursive: true });
    write(join(dir, path), { schema: 2, cli: packages['@iclens/cli'], sdk: 'fixture', built_at: 0,
      network: 'mainnet', targets, frontend: frontend && { ...frontend, collector: stores.logs, path: 'site' } });
    const icp = join(dir, 'icp');
    writeFileSync(icp, transport, { mode: 0o700 });
    write(join(dir, 'responses.json'), replies(seed));
    const args = seed.signal ? ['query', seed.signal] : ['verify', '--since', seed.since];
    if (seed.window) args.push('--since', seed.window.since, '--until', seed.window.until);
    if (seed.signal === 'metrics') args.push('--step', String(seed.window.step_seconds), '--promql', seed.labels.__name__ ?? 'up');
    if (seed.trace) args.push('--trace', seed.trace);
    if (seed.file.endsWith('/failed.json')) args.push('--failed');
    return invoke(dir, args, { env: { ICLENS_ICP: icp, ICLENS_STRICT_READS: String(strict),
      ...(!embedded && { ICLENS_STANDALONE_STORES: Object.values(stores).join(',') }) } });
  });
}

if (import.meta.main) {
  assert.equal(process.argv[2], '--write', 'Use --write to refresh synthetic responses');
  for (const name of previews) {
    const out = scratch(name, preview);
    assert(out.ok, JSON.stringify(out.reasons));
    write(join(fixtures, name, 'preview.json'), out);
  }
  for (const seed of seeds) {
    const out = capture(seed);
    assert(seed.signal ? out.sources?.[0]?.state === (seed.refusal ?? (seed.partial ? 'partial' : 'answered')) : out.producers?.length &&
      out.producers.every(p => Object.values(p.signals).every(s => s.state !== 'unavailable')), JSON.stringify(out));
    write(join(fixtures, seed.file), out);
  }
}
