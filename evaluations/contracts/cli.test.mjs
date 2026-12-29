import assert from 'node:assert/strict';
import { existsSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { IDL } from '@icp-sdk/core/candid';
import { versions } from '../lib/catalog.mjs';
import { cli, fixtures, invoke, json, packages, read, root, run, scratch, write } from '../lib/project.mjs';
import { checkReceipt } from '../lib/probes.mjs';
import { ids, stores } from './store.mjs';
import { capture, preview, previews, seeds } from './capture.mjs';

test('every capture belongs to exactly one scenario', () => {
  const expected = [...seeds.map(s => s.file), ...previews.map(s => s + '/preview.json')];
  const files = readdirSync(fixtures, { recursive: true }).filter(f => f.endsWith('.json') && json(join(fixtures, f)).cli);
  assert.deepEqual(files.sort(), expected.sort());
});

for (const name of previews) test('offline preview · ' + name, () => {
  const out = scratch(name, preview);
  assert.deepEqual(out, json(join(fixtures, name, 'preview.json')));
  assert.equal(out.cli, packages['@iclens/cli']);
  assert(Array.isArray(out.notes) && !Object.hasOwn(out, 'reasons'));
  assert.equal(out.flush_seconds, 60);
  assert.deepEqual(out.built, []);
  if (out.frontend) {
    assert.equal(out.frontend.vite_config, 'site/vite.config.ts');
    assert.equal(out.frontend.build_script, 'tsc --noEmit && vite build');
    assert.equal(out.frontend.errors, 'unknown');
    assert.match(read(join(fixtures, name, 'icp.yaml')), /dir: site\/public_html/);
  } else assert.deepEqual(out.targets.find(t => t.name === 'orders').uncovered_updates, ['import_catalog']);
});

test('connect respects an existing sampling policy and refuses duplicate deployment IDs', () => {
  scratch('two-canisters-preview', dir => {
    const rate = ['--sample-rate-ppm', '20000'];
    const first = preview(dir, {}, rate);
    assert.equal(first.sampling.sample_rate_ppm, 20000);
    const canisters = first.targets.map(({ name, language, entry }) =>
      ({ name, language, project: name, package: name, entry: entry.slice(name.length + 1) }));
    write(join(dir, 'iclens.yaml'), { schema: 1, destination: stores.metrics, signals: ['logs', 'metrics', 'traces'],
      sample_rate_ppm: 20000, flush_seconds: 60, min_severity: 9, canisters });
    assert.match(preview(dir, {}, rate).reasons[0].message, /already sets the sampling policy/);
    assert.equal(preview(dir).sampling.sample_rate_ppm, 20000);
  });
  scratch('two-canisters-preview', dir => {
    const path = join(dir, '.icp/data/mappings/production.ids.json');
    const ids = json(path);
    write(path, { ...ids, duplicate: ids.orders });
    const [reason] = preview(dir, { canisters: Object.values(ids).sort() }).reasons;
    assert.equal(reason.code, 'ambiguous_match');
    assert.doesNotMatch(reason.message, /duplicate|orders/);
  });
});

test('a backend can survive an instrumented site but cannot bypass Vite discovery', () => {
  scratch('workspace-and-vite', dir => {
    renameSync(join(dir, 'site/vite.config.ts'), join(dir, 'site/disabled.ts'));
    assert.equal(preview(dir).frontend.vite_config, null);
    const site = json(join(dir, '.icp/data/mappings/production.ids.json')).site;
    writeFileSync(join(dir, 'site/src/main.ts'), "import '@iclens/rum';\n");
    const mixed = preview(dir);
    assert(mixed.ok && mixed.targets.length > 0);
    assert.equal(mixed.frontend, null);
    assert.equal(mixed.notes[0].code, 'existing_instrumentation');
    const only = preview(dir, { canisters: [site], hosts: { visitors: stores.logs } });
    assert.equal(only.ok, false);
    assert.equal(only.reasons[0].code, mixed.notes[0].code);

    write(join(dir, 'site/node_modules/vite/package.json'), { name: 'vite', version: '6.0.0' });
    const blocked = preview(dir);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reasons[0].code, 'unsupported_vite');
  });
});

test('retired setup selectors require a new setup, unknown fields require a compatible CLI', () => {
  for (const key of ['namespace', 'scope', 'future']) scratch('two-canisters-preview', dir => {
    const [reason] = preview(dir, { [key]: 1 }).reasons;
    assert.equal(reason.code, key === 'future' ? 'setup_code_newer' : 'setup_code_invalid');
    assert.match(reason.message, key === 'future' ? /unknown field/ : /removed storage selector/);
  });
  const site = seeds.find(s => s.file === 'mixed-role/verify.json');
  for (const strict of [false, true]) {
    const [backend, web] = capture(site, { strict }).producers;
    assert.equal(backend.signals.logs.state, 'arrived');
    assert.equal(web.signals.visitors.state, strict ? 'never' : 'unconfirmed');
  }
});

for (const seed of seeds) test('CLI replay · ' + seed.file, () => {
  const result = capture(seed);
  assert.deepEqual(result, json(join(fixtures, seed.file)));
  if (seed.signal) {
    assert.equal(result.sources[0].state, seed.refusal ?? (seed.partial ? 'partial' : 'answered'));
    if (seed.signal === 'logs') {
      assert.equal(typeof result.truncated, 'boolean');
      for (const source of result.sources) {
        assert(!Object.hasOwn(source, 'truncated'));
        if (source.log) assert(!Object.hasOwn(source.log, 'truncated'));
      }
    }
    const rows = seed.entries ?? seed.spans ?? seed.ranking;
    assert.equal(result.rows.length, rows?.length ?? 1);
    if (seed.spans) for (const span of result.rows) assert.equal(span.ownership, 'verified');
  }
});

const projects = readdirSync(fixtures).filter(f => existsSync(join(fixtures, f, 'iclens.yaml')));
test('the six archived configurations fail before the coverage check', () => {
  const list = run(root, 'git', ['ls-tree', '-r', '--name-only', versions.baseline, 'evaluations/fixtures']);
  assert.equal(list.status, 0, 'Fetch the baseline revision ' + versions.baseline);
  const files = list.stdout.split('\n').filter(path => path.endsWith('/iclens.yaml'));
  assert.equal(files.length, 6);
  for (const path of files) scratch(null, dir => {
    const original = run(root, 'git', ['show', versions.baseline + ':' + path]);
    assert.equal(original.status, 0);
    writeFileSync(join(dir, 'iclens.yaml'), original.stdout);
    const rejected = invoke(dir, ['check', '--write']);
    assert.equal(rejected.ok, false);
    assert.match(rejected.reasons[0].message, /unknown field `logs_namespace`/, path);
  });
});

for (const name of projects) test('config · ' + name, () => scratch(name, dir => {
  if (name === 'lost-coverage') {
    const source = read(join(dir, 'main.mo'));
    const baseline = read(join(dir, 'iclens.coverage.json'));
    const result = invoke(dir, ['check']);
    assert.equal(result.ok, false);
    assert.deepEqual(result.reasons.map(r => [r.code, r.method]), [['lost_coverage', 'restock']]);
    assert.equal(result.notes[0].method, 'add_stock');
    assert.equal(read(join(dir, 'iclens.coverage.json')), baseline);
    writeFileSync(join(dir, 'main.mo'), source.replace('add_stock', 'restock'));
    assert(invoke(dir, ['check', '--write']).ok);
    assert.deepEqual(json(join(dir, 'iclens.coverage.json')), JSON.parse(baseline));
    return;
  }
  assert(invoke(dir, ['check', '--write']).ok);
  assert(invoke(dir, ['check']).ok);
  const config = json(join(dir, 'iclens.yaml'));
  if (config.canisters[0].outgoing) {
    const { targets } = json(join(dir, 'iclens.coverage.json'));
    assert.deepEqual(targets.stock.incoming, ['reserve']);
    const receiver = config.canisters.pop();
    write(join(dir, 'iclens.yaml'), { ...config, canisters: [...config.canisters, receiver, { ...receiver, name: 'spare' }] });
    const duplicate = invoke(dir, ['check', '--write']);
    assert.match(duplicate.reasons[0].message, /exactly one receiver for stock.reserve/);
    write(join(dir, 'iclens.yaml'), config);
    const broken = invoke(dir, ['check', '--write']);
    assert.equal(broken.ok, false);
    assert.match(broken.reasons[0].message, /stock.reserve/);
  }
}));

test('init compares parsed configuration and preserves mismatched setups', () => scratch('declined-payment', dir => {
  const file = join(dir, 'iclens.yaml');
  const before = read(file);
  const input = join(dir, 'setup.yaml');
  const imported = json(file);
  writeFileSync(input, JSON.stringify(imported));
  const init = () => invoke(dir, ['init', '--from', 'setup.yaml']);
  assert.equal(init().created, false);
  imported.flush_seconds++;
  write(input, imported);
  assert.match(init().reasons[0].message, /already contains different setup/);
  assert.equal(read(file), before);
  assert.deepEqual(json(input), imported);
}));

test('legacy selectors and manifests fail for the intended reason', () => {
  for (const key of ['logs_namespace', 'traces_scope']) scratch('declined-payment', dir => {
    const file = join(dir, 'iclens.yaml');
    const config = json(file);
    config.canisters[0][key] = key === 'traces_scope' ? 0 : 'orders';
    write(file, config);
    const rejected = invoke(dir, ['check', '--write']);
    assert.equal(rejected.ok, false);
    assert(rejected.reasons[0].message.includes('unknown field `' + key + '`'));
  });
  scratch(null, dir => {
    write(join(dir, 'manifest.json'), { schema: 1 });
    const result = invoke(dir, ['verify', 'manifest.json']);
    assert.match(result.reasons[0].message, /Legacy connect manifest/);
  });
});

test('both standalone skills ship the same receipt guide', () => {
  const guide = name => read(join(root, 'skills', name, 'references/verify.md'));
  assert.equal(guide('connect-iclens-application'), guide('check-telemetry-sender'));
});

test('direct sender reads pass network and identity through without assuming mainnet', () => scratch(null, dir => {
  const icp = join(dir, 'icp');
  writeFileSync(icp, `#!${process.execPath}
    require('node:fs').writeFileSync('args.json', JSON.stringify(process.argv.slice(2)));
    process.stdout.write(process.env.RESPONSE);
  `, { mode: 0o700 });
  const principal = seeds.find(s => s.producers).producers[0].canister;
  const report = [
    'metrics Some((Status { grant: Granted }, Stats { lost_observations: 2, lost_gauge_values: 3 }))',
    'logs Some(Status { grant: SessionExhausted, lost_records: 4 })',
    'traces Some((Status { grant: Granted }, Stats { queue_dropped: 5, start_rejected: 6 }, false))',
  ].join('\n');
  const RESPONSE = Buffer.from(IDL.encode([IDL.Text], [report])).toString('hex');
  const { sender } = invoke(dir, ['status', principal], { env: { ICLENS_ICP: icp, RESPONSE } });
  assert.deepEqual(sender.metrics.stats, { lost_observations: 2, lost_gauge_values: 3 });
  assert.deepEqual(sender.logs.status, { grant: 'SessionExhausted', lost_records: 4 });
  assert.deepEqual(sender.traces.stats, { queue_dropped: 5, start_rejected: 6 });

  for (const [args, type, value] of [
    [['status'], IDL.Text, '{"logs":null}'],
    [['metrics', 'read'], IDL.Opt(IDL.Text), ['example 1']],
    [['status'], IDL.Text, ''],
  ]) {
    for (const flags of [[], ['--network', 'ic', '--identity', 'reader']]) {
      const RESPONSE = Buffer.from(IDL.encode([type], [value])).toString('hex');
      const result = run(dir, cli, [...args, principal, '--', ...flags], { env: { HOME: dir, PATH: '', ICLENS_ICP: icp, RESPONSE } });
      const call = json(join(dir, 'args.json'));
      assert(call.includes('--query'));
      assert.deepEqual(call.slice(call.indexOf('--query') + 1), flags);
      assert.equal(result.status, value ? 0 : 1, result.stderr);
      if (!value) assert.match(result.stderr, /controller-only/);
    }
  }
}));

test('same receipt evidence, different read guarantees', () => {
  const seed = seeds.find(s => s.file === 'mixed-access/verify.json');
  for (const embedded of [false, true]) {
    const state = strict => capture(seed, { strict, embedded }).producers[1].signals.logs.state;
    const ordinary = { state: state(false) };
    const strict = { state: state(true) };
    const grant = { state: 'missing_grant', next: 'review_sender_access' };
    assert.equal(ordinary.state, 'unconfirmed');
    assert(!checkReceipt(ordinary, grant));
    assert(checkReceipt(strict, grant));
  }
  const sample = structuredClone(seed);
  sample.producers[0].refused = '2026-03-10T14:10:00.000Z';
  assert.equal(capture(sample).producers[0].signals.logs.state, 'refused');
  sample.producers[0].accepted = null;
  assert.equal(capture(sample).producers[0].signals.logs.state, 'refused');
  delete sample.producers[0].refused;
  assert.equal(capture(sample).producers[0].signals.logs.state, 'never');
});

test('a service name alone cannot establish trace ownership', () => {
  const request = seeds.find(s => s.file === 'slow-dependency/request-slow.json');
  const result = capture({ ...request, missingOwner: ids.stock });
  const child = result.rows.find(row => row.service_name === 'stock');
  assert.equal(child.ownership, 'missing');
  assert.equal(child.canister_id, null);
  assert(result.rows.some(parent => parent.span_id === child.parent_span_id && parent.ownership === 'verified'));
});

test('partial, pending, expired and unreadable sources preserve uncertainty', () => {
  const logs = seeds.find(s => s.signal === 'logs');
  for (const [refusal, state] of Object.entries({ pending: 'pending', expired: 'expired', denied: 'no_access', unavailable: 'unavailable' })) {
    const out = capture({ ...logs, refusal });
    assert.equal(out.ok, false);
    assert.equal(out.sources[0].state, state);
  }
  const partial = capture({ ...seeds.find(s => s.signal === 'metrics'), partial: true });
  assert.equal(partial.sources[0].state, 'partial');
  assert(partial.rows.length > 0);
});
