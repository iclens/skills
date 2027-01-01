import assert from 'node:assert/strict';
import { cpSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fixtures, invoke, json, offlineCargo, packages, read, root, scratch, snapshot, write } from '../lib/project.mjs';
import { ids, stores } from './store.mjs';
import { capture, preview, previews, seeds } from './capture.mjs';
import { queryStates } from './claims.mjs';

test('every capture belongs to exactly one scenario', () => {
  const expected = [...seeds.map(s => s.file), ...previews.map(s => s + '/preview.json')];
  const files = readdirSync(fixtures, { recursive: true }).filter(f => f.endsWith('.json') && json(join(fixtures, f)).cli);
  assert.deepEqual(files.sort(), expected.sort());
});

for (const name of previews) test('offline preview · ' + name, () => {
  const out = scratch(name, preview);
  assert.deepEqual(out, json(join(fixtures, name, 'preview.json')));
  assert.equal(out.cli, packages['@iclens/cli']);
  assert(out.ok);
  assert.equal(out.schema, 1);
  assert.equal(out.network, 'mainnet');
  const paths = out.files.map(f => f.path);
  assert(paths.includes('icp.yaml'));
  if (name === 'workspace-and-vite') {
    assert(paths.includes('site/public/iclens.json'));
    assert(paths.includes('site/src/main.ts'));
    assert.deepEqual(out.visitors, [stores.logs, 4]);
  } else {
    assert(paths.includes('orders/src/admin.rs'));
    assert(paths.includes('notify/main.mo'));
    assert.deepEqual(out.targets, idsForPreview());
  }
});

function idsForPreview() {
  return json(join(fixtures, 'two-canisters-preview/.icp/data/mappings/production.ids.json'));
}

test('a website that also serves updates keeps both backend and visitor coverage', () => {
  const mapping = idsForPreview();
  const mixed = scratch('two-canisters-preview', dir => preview(dir, { frontend: mapping.notify }));
  assert(mixed.ok);
  assert.deepEqual(mixed.targets, mapping);
  assert(mixed.files.some(file => file.path === 'notify/main.mo'));

  scratch('workspace-and-vite', dir => {
    const { orders } = json(join(dir, '.icp/data/mappings/production.ids.json'));
    const website = preview(dir, { canisters: [orders], frontend: orders });
    assert(website.ok);
    assert.deepEqual(website.targets, { orders });
    assert.deepEqual(website.visitors, [stores.logs, 4]);
    assert(website.files.some(file => file.path === 'site/src/main.ts'));
  });
});

test('a nested update losing coverage blocks checks until repaired', () => scratch('two-canisters-preview', dir => {
  const plan = preview(dir);
  assert(plan.ok);
  const data = { network: plan.network, canisters: Object.values(plan.targets).sort(), hosts: plan.hosts };
  const input = 'ic1_' + Buffer.from(JSON.stringify(data)).toString('hex');
  const paths = plan.files.map(f => join(dir, f.path));
  const before = paths.map(read);
  const call = (...args) => invoke(dir, args, { env: { ...offlineCargo, HOME: dir, TMPDIR: dir } });
  assert(call('setup', input, '--yes').ok);
  assert(call('check').ok);
  const module = join(dir, 'orders/src/admin.rs');
  const measured = read(module);
  assert.match(measured, /iclens_report::update/);
  const changed = measured.replace('iclens_report::update', 'ic_cdk::update');
  writeFileSync(module, changed);
  const gap = call('check');
  assert.equal(gap.ok, false);
  assert.match(gap.reasons[0].message, /unmeasured update orders\.import_catalog/);
  // Reverting just the wrapper restores this file's exact original contents.
  assert(call('remove', '--preview').ok);
  const edited = changed.replace('rows.len()', 'rows.len().min(20)');
  writeFileSync(module, edited);
  assert.equal(call('remove', '--yes').ok, false);
  assert.equal(read(module), edited);
  writeFileSync(module, measured);
  assert(call('check').ok);
  assert(call('remove', '--yes').ok);
  assert.deepEqual(paths.map(read), before);
}));

test('interrupted removal recovers a moved project without discarding later edits', () => scratch(null, parent => {
  const dir = join(parent, 'original');
  const moved = join(parent, 'renamed app');
  cpSync(join(fixtures, 'workspace-and-vite'), dir, { recursive: true });
  const plan = preview(dir);
  assert(plan.ok);
  const { site } = json(join(dir, '.icp/data/mappings/production.ids.json'));
  const [visitors, siteId] = plan.visitors;
  const setup = { network: plan.network, canisters: [...Object.values(plan.targets), site],
    hosts: { ...plan.hosts, visitors }, frontend: site, site: siteId };
  const code = 'ic1_' + Buffer.from(JSON.stringify(setup)).toString('hex');
  const call = (cwd, ...args) => invoke(cwd, args, { env: { ...offlineCargo, TMPDIR: cwd } });
  const before = snapshot(dir);
  const manifest = read(join(dir, 'site/package.json'));
  assert(call(dir, 'setup', code, '--yes').ok);
  renameSync(dir, moved);
  assert(call(moved, 'check').ok);

  // The manifest is already restored and generated discovery is absent.
  writeFileSync(join(moved, 'site/package.json'), manifest);
  unlinkSync(join(moved, 'site/public/iclens.json'));
  const module = join(moved, 'backend/orders/src/lib.rs');
  const measured = read(module);
  writeFileSync(module, measured + '\n// Later application work\n');
  const conflict = snapshot(moved);
  const refusal = call(moved, 'remove', '--yes');
  assert.equal(refusal.ok, false);
  assert.match(refusal.reasons[0].message, /backend\/orders\/src\/lib\.rs changed/);
  assert.deepEqual(snapshot(moved), conflict);

  writeFileSync(module, measured);
  const pending = snapshot(moved);
  assert.equal(call(moved, 'setup', code, '--yes').ok, false);
  assert(call(moved, 'remove', '--preview').ok);
  assert.match(call(moved, 'remove').reasons[0].message, /--preview or --yes/);
  assert.deepEqual(snapshot(moved), pending);
  assert(call(moved, 'remove', '--yes').ok);
  assert.deepEqual(snapshot(moved), before);
}));

test('missing or ambiguous deployment mappings and unsupported codes leave project files alone', () => scratch('two-canisters-preview', dir => {
  const mapping = idsForPreview();
  const file = join(dir, '.icp/data/mappings/production.ids.json');
  write(file, { orders: mapping.orders });
  const missing = preview(dir, { canisters: Object.values(mapping) });
  assert.equal(missing.ok, false);
  assert.match(missing.reasons[0].message, /no local mapping/);
  write(file, { ...mapping, duplicate: mapping.orders });
  const ambiguous = preview(dir, { canisters: Object.values(mapping) });
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.reasons[0].code, 'ambiguous_match');
  const before = snapshot(dir);
  for (const [code, reason] of [['ic1_00', 'setup_code_invalid'], ['ic2_00', 'setup_code_newer']]) {
    const failure = invoke(dir, ['setup', code, '--yes']);
    assert.equal(failure.ok, false);
    assert.equal(failure.reasons[0].code, reason);
  }
  assert.deepEqual(snapshot(dir), before);
}));

test('website setup remembers the selected module and detects a changed entry', () => scratch('workspace-and-vite', dir => {
  const { site } = json(join(dir, '.icp/data/mappings/production.ids.json'));
  const setup = { network: 'mainnet', canisters: [site], frontend: site, hosts: { visitors: stores.logs }, site: 4 };
  const code = 'ic1_' + Buffer.from(JSON.stringify(setup)).toString('hex');
  const html = join(dir, 'site/index.html');
  const original = read(html);
  const several = original + '\n<script type="module" src="/src/other.ts"></script>';
  writeFileSync(join(dir, 'site/src/other.ts'), 'export {};\n');
  writeFileSync(html, several);
  const before = snapshot(dir);
  const call = (...args) => invoke(dir, args, { env: { ...offlineCargo, HOME: dir, TMPDIR: dir } });
  const ambiguous = call('setup', code, '--preview');
  assert.equal(ambiguous.ok, false);
  assert.match(ambiguous.reasons[0].message, /--site-entry/);
  assert.deepEqual(snapshot(dir), before);

  const entry = 'site/src/main.ts';
  assert(call('setup', code, '--yes', '--site-entry', entry).ok);
  const journal = json(join(dir, '.iclens-source.json'));
  assert.equal(journal.site_entry, entry);
  assert.equal(journal.direct_module, true);
  assert(call('check').ok);

  writeFileSync(html, '<script type="module">import("/src/main.ts")</script>');
  const changed = snapshot(dir);
  const gap = call('check');
  assert.equal(gap.ok, false);
  assert.match(gap.reasons[0].message, /no longer loads/);
  assert.deepEqual(snapshot(dir), changed);
  writeFileSync(html, several);
  assert(call('check').ok);
  assert(call('remove', '--yes').ok);
  assert.deepEqual(snapshot(dir), before);
}));

test('source setup preserves missing or incompatible website dependencies on refusal', () => scratch('workspace-and-vite', dir => {
  writeFileSync(join(dir, 'site/public.txt'), 'unrelated');
  const file = join(dir, 'site/package.json');
  const manifest = json(file);
  write(file, { ...manifest, dependencies: {} });
  const missing = preview(dir);
  assert.equal(missing.ok, false);
  assert.match(missing.reasons[0].message, /@icp-sdk\/core/);
  manifest.dependencies['@iclens/rum'] = '^0.3.1';
  write(file, manifest);
  const out = preview(dir);
  assert.equal(out.ok, false);
  assert.match(out.reasons[0].message, /@iclens\/rum@0\.3\.1/);
  assert.deepEqual(json(file), manifest);
}));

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

test('both standalone skills ship the same receipt guide', () => {
  const guide = name => read(join(root, 'skills', name, 'references/verify.md'));
  assert.equal(guide('connect-iclens-application'), guide('check-telemetry-sender'));
});

test('a new acceptance for every sender is required even with strict reads', () => {
  const seed = { since: '2026-03-10T14:00:00Z', file: 'synthetic', producers: [
    { name: 'shop', canister: ids.shop, accepted: '2026-03-10T14:02:00Z' },
    { name: 'stock', canister: ids.stock, accepted: '2026-03-10T13:59:00Z' },
  ] };
  for (const embedded of [false, true]) {
    for (const strict of [false, true]) {
      const out = capture(seed, { strict, embedded });
      assert(!out.ok);
      assert.match(out.reasons[0].message, /stock\/logs, stock\/metrics/);
      assert.doesNotMatch(out.reasons[0].message, /shop/);
    }
  }
  const stock = seed.producers[1];
  stock.accepted = '2026-03-10T14:01:00Z';
  assert.equal(capture(seed).ok, true);
  stock.refused = '2026-03-10T14:02:00Z';
  assert.equal(capture(seed).ok, false);
  stock.accepted = '2026-03-10T14:03:00Z';
  assert.equal(capture(seed).ok, true);
  delete stock.accepted;
  assert.equal(capture(seed).ok, false);
});

test('a website receipt can stand alone but cannot cover a missing backend receipt', () => {
  const seed = structuredClone(seeds.find(s => s.file === 'mixed-role/verify.json'));
  const backend = seed.producers.shift();
  const [site] = seed.producers;
  site.accepted = backend.accepted;
  assert(capture(seed).ok);
  site.refused = new Date(Date.parse(site.accepted) + 60_000).toISOString();
  assert.match(capture(seed).reasons[0].message, /no confirmed new receipts for visitors\/4\./);
  delete site.refused;
  seed.producers.push(backend);
  assert(capture(seed).ok);
  delete backend.accepted;
  assert.match(capture(seed).reasons[0].message, /no confirmed new receipts for web\/logs, web\/metrics\./);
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
  const observed = new Set([capture(logs).sources[0].state]);
  for (const [refusal, state] of Object.entries({ pending: 'pending', expired: 'expired', denied: 'no_access', unavailable: 'unavailable' })) {
    const out = capture({ ...logs, refusal });
    assert.equal(out.ok, false);
    assert.equal(out.sources[0].state, state);
    observed.add(out.sources[0].state);
  }
  const partial = capture({ ...seeds.find(s => s.signal === 'metrics'), partial: true });
  assert.equal(partial.sources[0].state, 'partial');
  assert(partial.rows.length > 0);
  observed.add(partial.sources[0].state);
  assert.deepEqual([...observed].sort(), queryStates);
});
