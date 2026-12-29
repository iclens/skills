import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { createRum, defaultConfig } from '@iclens/rum';
import { versions } from '../lib/catalog.mjs';
import { digest, fixtures, json, root, run, scratch } from '../lib/project.mjs';
import { withPocketIc } from './local-canister.mjs';

const app = resolve(process.env.ICLENS_CONSOLE ?? join(root, '../iclens'));
const collector = resolve(process.env.ICLENS_RUVITRA ?? join(app, '../ruvitra'));
const load = path => import(pathToFileURL(join(collector, path)));
const goal = json(join(fixtures, 'website-checkout/goals.json'));
function ok(result) {
  assert('ok' in result, JSON.stringify(result.err, (_, v) => typeof v === 'bigint' ? String(v) : v));
  return result.ok;
}

test('Goals distinguishes conversion, volume, small samples and absent denominators', async () => {
  const { goalMove, goalShare, tooFew } = await import(pathToFileURL(join(app, 'src/places/telemetry/frontends/site/goalWords.ts')));
  const before = { steps: goal.before };
  assert.equal(goalShare(before), 80);
  assert.equal(goalMove({ before, now: { steps: goal.after } }), -20);
  assert.equal(goalMove({ before, now: { steps: goal.lowerTraffic } }), 0);
  assert.equal(goalShare({ steps: [0, 0, 0] }), undefined);
  assert(tooFew({ steps: [9, 8, 8] }));
  assert(!tooFew({ steps: [10, 8, 8] }));
});

test('approved handled errors reach the matching release without raw exception text', async t => {
  const { defaultEventConfig, decodeEventRequest } = await load('packages/contracts/src/events.ts');
  const { defaultErrorPolicy } = await load('packages/contracts/src/error-policy.ts');
  const config = { ...defaultConfig(1), enabled: true, denominator: 1 };
  const errors = { ...defaultErrorPolicy(), enabled: true, denominator: 1, origins: ['handled'] };
  const build = 'checkout-42';
  const events = { ...defaultEventConfig(1), enabled: true, revision: 1, releaseCode: 1, build: [build], errors: [errors] };
  const now = Date.now();
  const policy = { config, minimumRevision: 1, generation: 1, updatedAt: 0n, names: [],
    verifiedAt: now, serverTime: now, validUntil: now + 60000,
    instrumentation: { routes: [], campaigns: [], referrers: [], webVitals: true, errors: true, exemplars: false },
    events: { enabled: true, policy: { config: events, generation: 1, updatedAt: 0n } } };
  const sent = [];
  const rum = await createRum({ build, events: { codes: [], errors: { origins: ['handled'] } },
    consent: 'granted', policyApproved: true, transport: {
      configuration: async () => config, policy: () => policy,
      submit: async () => ({ ok: { accepted: 1n, duplicate: false } }),
      submitEvents: async payload => {
        sent.push(structuredClone(payload));
        return { ok: { accepted: 1n, duplicate: false, revision: 1, generation: 1, records: 1 } };
      },
    } });
  t.after(() => rum.dispose());
  assert(rum.captureError(new Error('synthetic private detail')));
  assert(await rum.flush());
  assert.equal(sent.length, 1);
  const payload = JSON.stringify(decodeEventRequest(sent[0]), (_, v) => typeof v === 'bigint' ? String(v) : v);
  assert.match(payload, /checkout-42/);
  assert.doesNotMatch(payload, /synthetic private detail/);
});

async function buildCollector() {
  const { MOC, MOPS_PACKAGES } = process.env;
  const { pinned } = await load('scripts/paths.mjs');
  const packages = ['core@2.6.2', 'sha2@0.2.5'].flatMap(p => ['--package', p.split('@')[0], join(MOPS_PACKAGES, p, 'src')]);
  for (const [name, commit] of Object.entries(pinned)) {
    const dir = join(collector, '.cache/dependencies', name);
    assert.equal(run(dir, 'git', ['rev-parse', 'HEAD']).stdout.trim(), commit);
    packages.push('--package', name, name === 'iclens-core' ? join(dir, 'src') : join(dir, 'packages', name, 'src'));
    if (name === 'lumera') packages.push('--package', 'lumera-client', join(dir, 'packages/lumera-client/src'));
  }
  return scratch(null, tmp => {
    const out = join(tmp, 'collector.wasm');
    const build = run(collector, MOC, ['--release', '--max-stable-pages', '4194320', ...packages,
      'collector/main.mo', '-o', out], { timeout: 240_000 });
    assert.equal(build.status, 0, build.stderr.slice(-1400));
    return readFileSync(out);
  });
}

test('the local collector counts ordered visits and separates incomplete and unlinked events', async () => {
  assert.equal(run(collector, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.ruvitra);
  const wasm = await buildCollector();
  await withPocketIc(pic => verifyVisits(pic, wasm));
});

async function verifyVisits(pic, wasm) {
  const { setupCollector } = await load('scripts/explorer-reads-acceptance.mjs');
  const { defaultConfig } = await load('packages/contracts/src/index.ts');
  const { defaultAccountingSettings } = await load('packages/contracts/src/accounting.ts');
  const { defaultEventConfig } = await load('packages/contracts/src/events.ts');
  const { event, envelope } = await load('tests/fixtures/diagnostic-wire.mjs');
  await pic.setTime(Date.UTC(2026, 2, 10, 10));
  const { actor, intake } = await setupCollector(pic, wasm, 33);
  const config = { ...defaultConfig(1), enabled: true, denominator: 1,
    accounting: { ...defaultAccountingSettings(), visitors: true, sessions: true, pageViews: true } };
  const instrumentation = { routes: [], campaigns: [], referrers: [], webVitals: false, errors: false, exemplars: false };
  ok(await actor.apply_configuration(0, { config, instrumentation, names: [], revokePrevious: false }));
  ok(await actor.configure_diagnostic_collection({ events: null }, 0n, true));
  const definitions = goal.steps.map((name, code) => ({ name, code, body: '', attributes: [] }));
  ok(await actor.configure_events(0, { ...defaultEventConfig(1), enabled: true, revision: 1, denominator: 1, definitions }));
  const start = BigInt(await pic.getTime()) * 1_000_000n;
  const rows = [];
  // A short synthetic clock lets the collector resolve every boundary exactly.
  async function visit(ordinal, hits) {
    const id = Buffer.alloc(16, ordinal);
    const key = digest(Buffer.concat([Buffer.from('iclens.rum.session.events.v1\0'), id])).slice(0, 32);
    ok(await intake.ingest_accounting({ app: 1, revision: 1,
      subject: { id: Buffer.alloc(32, ordinal), createdAt: start, expiresAt: start + 90n * 86400_000_000_000n },
      visitor: true, session: [{ id, startedAt: start }], documentId: id, sequence: 1,
      context: [], activeAt: start, pages: 1, actions: 0, errors: 0, issues: [] }));
    for (const [step, time] of hits) rows.push({ ...event(), name: goal.steps[step], session: [key], timeNs: start + BigInt(time) });
  }
  await visit(1, [[2, 10], [0, 0], [1, 5]]); // reverse delivery, exactly at the limit
  await visit(2, [[0, 0], [1, 5], [2, 11]]);
  await visit(3, [[0, 0]]);
  await visit(4, [[1, 2], [2, 3]]); // another visit cannot finish visit 3
  await visit(5, [[0, 98]]);
  rows.push({ ...event(), name: goal.steps[0], timeNs: start + 4n });
  const result = ok(await intake.ingest_events({ ...envelope('events', rows), epoch: start / 600_000_000_000n }));
  assert.equal(result.records, rows.length);
  const request = { app: 1, start, end: start + 100n, page: [], release: [], filter: [],
    report: { funnel: { steps: goal.steps, window: 10n } } };
  const { counts, next } = ok(await actor.product_report(request, []));
  assert.deepEqual(next, []);
  assert.deepEqual(counts.steps, [3n, 2n, 1n]);
  assert.equal(counts.incomplete, 1n);
  assert.equal(counts.unlinked, 1n);
  assert('err' in await intake.product_report(request, []));
}
