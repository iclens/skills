import assert from 'node:assert/strict';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixtures, invoke, json, offlineCargo, root, scratch, snapshot, write } from '../lib/project.mjs';
import { ids, stores, replies } from './store.mjs';

export const seeds = json(join(import.meta.dirname, 'observations.json'));
export const previews = ['two-canisters-preview', 'workspace-and-vite'];

export function preview(dir, extra = {}, flags = []) {
  const mapping = json(join(dir, '.icp/data/mappings/production.ids.json'));
  const setup = { network: 'mainnet', canisters: Object.values(mapping).sort(),
    hosts: mapping.site ? { logs: ids.shop, metrics: stores.metrics, visitors: stores.logs }
      : { logs: stores.metrics, metrics: stores.metrics, traces: stores.metrics },
    ...(mapping.site && { frontend: mapping.site, site: 4 }), ...extra };
  const input = 'ic1_' + Buffer.from(JSON.stringify(setup)).toString('hex') + '\n';
  // Supply the packaged SDK at the same project-local path npm installs.
  const sdk = join(dir, 'node_modules/@iclens/cli/sdk');
  cpSync(join(root, 'node_modules/@iclens/cli/sdk'), sdk, { recursive: true });
  const before = snapshot(dir);
  const output = invoke(dir, ['setup', input.trim(), '--preview', ...flags], {
    env: { ...offlineCargo, ICLENS_ICP: join(dir, 'no-network') },
  });
  assert.deepEqual(snapshot(dir), before, 'Preview modified project files');
  return output;
}

// PATH contains no ICP client. Only the local reply table can service a request.
const transport = `#!${process.execPath}
const [group, verb, id, method, arg, ...options] = process.argv.slice(2);
const strict = process.env.ICLENS_STRICT_READS === 'true';
const replies = JSON.parse(require('node:fs').readFileSync('responses.json'));
if (group !== 'canister' || verb !== 'call') process.exit(1);
if (options.includes('--query') === strict) process.exit(1);
const key = method === 'get_producer_owner'
  ? 'owner' + Buffer.from(arg, 'hex').readUInt32LE(arg.length / 2 - 4) : method;
if (typeof replies[key] !== 'string') process.exit(1);
process.stdout.write(replies[key]);
`;

export function capture(seed, { strict = true, embedded = false } = {}) {
  return scratch(null, dir => {
    const producers = seed.producers ?? [{ name: 'shop', canister: ids.shop }];
    const frontend = producers.find(p => p.site);
    const targets = Object.fromEntries(producers.filter(p => !p.site).map(p => [p.name, p.canister]));
    const hosts = seed.signal ? { [seed.signal]: stores[seed.signal] }
      : Object.keys(targets).length ? { logs: stores.metrics, metrics: stores.metrics } : {};
    mkdirSync(join(dir, '.icp/data/mappings'), { recursive: true });
    write(join(dir, '.icp/data/mappings/production.ids.json'),
      targets);
    write(join(dir, '.iclens-source.json'), { schema: 1, code_digest: '0'.repeat(64),
      network: 'mainnet', environment: 'production', targets, hosts, files: [],
      site_entry: frontend ? 'site/src/main.ts' : null, direct_module: Boolean(frontend), sdk_root: null,
      visitors: frontend ? [stores.logs, frontend.site] : null });
    const icp = join(dir, 'icp');
    writeFileSync(icp, transport, { mode: 0o700 });
    // Place recorded acceptances and refusals on either side of the
    // verifier's real start time. Only their ordering matters to this fixture.
    const shifted = structuredClone(seed);
    for (const p of shifted.producers ?? []) {
      for (const field of ['accepted', 'refused']) {
        if (p[field]) p[field] = new Date(Date.now() + (Date.parse(p[field]) - Date.parse(seed.since))).toISOString();
      }
    }
    write(join(dir, 'responses.json'), replies(shifted));
    const args = seed.signal ? ['query', seed.signal] : ['verify', '--timeout', '0'];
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
    assert(seed.signal ? out.sources?.[0]?.state === (seed.refusal ?? (seed.partial ? 'partial' : 'answered')) : out.ok || out.reasons[0].message.startsWith('no confirmed new receipts for '), JSON.stringify(out));
    write(join(fixtures, seed.file), out);
  }
}
