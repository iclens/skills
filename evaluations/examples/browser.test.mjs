import assert from 'node:assert/strict';
import { existsSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createRum, defaultConfig } from '@iclens/rum';
import { createRollouts } from '@iclens/rum/rollouts';
import { approvedAttributes } from '@iclens/rum/facade';
import { json, root, run, scratch, write } from '../lib/project.mjs';
import { blocks, frontend } from '../lib/examples.mjs';

test('build the published catalog and type-check the actual browser examples', () => scratch(null, dir => {
  const modules = join(root, 'node_modules');
  symlinkSync(modules, join(dir, 'node_modules'), 'dir');
  const rum = (...args) => run(dir, process.execPath, [join(modules, '@iclens/rum/dist/cli.js'), 'catalog', ...args]);
  const catalog = JSON.parse(blocks(frontend, 'json')[0]);
  write(join(dir, 'iclens.catalog.json'), catalog);
  const build = rum('build', '--module', 'iclens.catalog.ts', '--policy', 'policy', '--app', '1', '--revision', '2');
  assert.equal(build.status, 0, build.stderr);
  for (const policy of ['collection', 'events', 'traces']) {
    const file = json(join(dir, 'policy', policy + '.json'));
    const config = file.config ?? file;
    assert.equal(config.app, 1);
    assert.equal(config.revision, 3);
  }
  assert.equal(rum('check', '--against', 'iclens.catalog.json').status, 0);
  catalog.events.renamed = catalog.events.order_placed;
  delete catalog.events.order_placed;
  write(join(dir, 'renamed.json'), catalog);
  const rename = rum('check', 'renamed.json', '--against', 'iclens.catalog.json');
  assert.equal(rename.status, 1);
  assert.match(rename.stdout + rename.stderr, /renamed|order_placed/);

  const [vite, analytics, routesOnly, router, callsOnly, agent, event] = blocks(frontend, 'ts');
  const { schema, sampling, routes, build: release } = catalog;
  write(join(dir, 'calls.json'), { schema, sampling, build: release, requests: { call: 0 } });
  const calls = rum('build', 'calls.json', '--module', 'calls/iclens.catalog.ts');
  assert.equal(calls.status, 0, calls.stderr);
  write(join(dir, 'minimal.json'), { schema, sampling, routes });
  const minimal = rum('build', 'minimal.json', '--module', 'minimal/iclens.catalog.ts');
  assert.equal(minimal.status, 0, minimal.stderr);
  write(join(dir, 'missing-fallback.json'), { schema, sampling, routes: { order: routes.order } });
  const missing = rum('build', 'missing-fallback.json', '--module', 'missing.ts');
  assert.equal(missing.status, 1);
  assert.match(missing.stdout + missing.stderr, /routes with paths need one route/);
  const consent = 'references/consent.md';
  const files = {
    'vite.ts': 'declare const process: {env: Record<string, string | undefined>};\n' + vite,
    'analytics.ts': analytics,
    'minimal/analytics.ts': routesOnly,
    'minimal/router.ts': router,
    'calls/analytics.ts': callsOnly,
    'agent.ts': agent,
    'consentManager.d.ts': 'export declare const consentManager: {state(): {analytics?: boolean}, onChange(f:()=>void):()=>void};',
    'event.ts': `import {track} from './iclens.catalog';
      declare const shop: { place_order(n: number): Promise<{ok: true} | {err: string}> };
      const items = 51;
      ${event}`,
    'notice.tsx': blocks(frontend, 'tsx', consent)[0],
    'widget.ts': blocks(frontend, 'ts', consent)[0],
    'choice.ts': `const settings = {${blocks(frontend, 'ts', consent)[1]}};`,
    'routes.tsx': `import {createRootRoute, createRoute, createRouter, RouterProvider} from '@tanstack/react-router';
      const root = createRootRoute();
      ${blocks(frontend, 'tsx')[0]}
      const router = createRouter({ routeTree: root.addChildren([order]) });`,
  };
  for (const name of ['flags-and-experiments', 'source-maps', 'surveys-and-feedback', 'replay']) {
    const snippets = blocks(frontend, 'ts', 'references/' + name + '.md');
    assert.equal(snippets.length, 1);
    files[name + '.ts'] = snippets[0];
  }
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text);
  const check = run(dir, process.execPath, [join(modules, 'typescript/bin/tsc'), '--strict', '--noEmit', '--skipLibCheck',
    '--module', 'esnext', '--moduleResolution', 'bundler', '--target', 'es2022', '--jsx', 'react-jsx', ...Object.keys(files)]);
  assert.equal(check.status, 0, check.stdout + check.stderr);
}));

// Run the actual snippets with observable application and SDK boundaries.
function example(source, modules = {}) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const api = {};
  runInNewContext(outputText, { exports: api, require: key => modules[key] }, { timeout: 1000 });
  return api;
}

test('the site uses the release build and keeps the approved events and error origins', () => {
  const rum = { start: options => { rum.options = options; } };
  const ceilings = { build: 'catalog-default', events: { codes: [3] } };
  example(blocks(frontend, 'ts')[1], {
    '@iclens/rum/facade': { rum, icpRequestOperation: () => undefined },
    '@iclens/rum/settings': { settings: { connection: { build: 'checkout-42' } } },
    './iclens.catalog': { ceilings }, './consentManager': {},
  }).startAnalytics();
  assert.equal(rum.options.policyApproved, true);
  assert.equal(rum.options.build, 'checkout-42');
  assert.deepEqual(structuredClone(rum.options.events), { codes: [3], errors: { origins: ['handled'] } });
});

test('routes alone preserve the approved connection and consent source', () => {
  const consent = { get: () => 'denied', subscribe: () => {} };
  const host = 'https://gateway.example';
  const routePaths = { '/orders/:id': 1 };
  let options;
  example(blocks(frontend, 'ts')[2], {
    '@iclens/rum/facade': { rum: { start: value => { options = value; } } },
    '@iclens/rum/settings': { settings: { connection: { host } } },
    './iclens.catalog': { routePaths },
  }).startRoutes(consent);
  assert.equal(options.policyApproved, true);
  assert.equal(options.host, host);
  assert.equal(options.consent, consent);
  assert.equal(options.instrumentation.routes, routePaths);
});

test('the site reuses a rollout unit and records exposure only on display', () => {
  const units = [], calls = [];
  const current = {
    setFeatureFlag: (...args) => calls.push(args),
    trackFlagExposure: (...args) => calls.push(args),
  };
  const { checkoutFlag } = example(blocks(frontend, 'ts', 'references/flags-and-experiments.md')[0], {
    '@iclens/rum/facade': { rum: { current } },
    '@iclens/rum/rollouts': { createRollouts: options => units.push(options.unitKey) },
  });
  for (let i = 0; i < 2; i++) {
    const flag = checkoutFlag('collector', 4, 'opaque-unit');
    assert.equal(calls.length, 2 * i);
    flag.exposed(1, 7, 3);
  }
  assert.deepEqual(units, ['opaque-unit', 'opaque-unit']);
  assert.deepEqual(calls, [[0, 1], [3, 0, 7], [0, 1], [3, 0, 7]]);
});

test('replay uses the existing metrics instance and honors withdrawal while starting', async () => {
  const { beginReplay } = example(blocks(frontend, 'ts', 'references/replay.md')[0]);
  const controller = new AbortController();
  const calls = [];
  const metrics = { replay: ({ consent }) => {
    assert.equal(consent, controller.signal);
    calls.push('start');
    return { trigger: value => calls.push(value) };
  } };
  const clip = await beginReplay(metrics, controller.signal);
  clip.failed();
  const pending = beginReplay(metrics, controller.signal);
  controller.abort();
  assert.equal(await pending, undefined);
  assert.equal(await beginReplay(metrics, controller.signal), undefined);
  assert.deepEqual(calls, ['start', 'failure', 'start']);
});

test('release maps stay outside public assets and match one exact release and script', () => scratch(null, dir => {
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  writeFileSync(join(dir, 'index.html'), '<script type="module" src="/index.js"></script>');
  writeFileSync(join(dir, 'index.js'), 'console.log(42)');
  const result = run(dir, process.execPath, ['--input-type=module', '-e', `
    import { build } from 'vite';
    import { iclensRum } from '@iclens/rum/vite';
    await build({ plugins: [iclensRum({ collector: { id: 'gu3oc-hqaaa-aaad7-qaaaq-cai', app: 1 },
      release: { name: 'checkout-42', upload: false } })] });
  `]);
  assert.equal(result.status, 0, result.stderr);
  const release = json(join(dir, 'iclens-release/release.json'));
  const [script] = release.scripts;
  const assets = readdirSync(join(dir, 'dist'), { recursive: true });
  assert(assets.includes(script.file));
  assert(!assets.some(name => /\.map(\.gz)?$/.test(name)));
  const matches = (build, file) => release.build === build && release.scripts.some(s =>
    s.file === file && existsSync(join(dir, 'iclens-release/maps', s.scriptSha256 + '.map.gz')));
  assert(matches('checkout-42', script.file));
  assert(!matches('checkout-41', script.file));
  assert(!matches('checkout-42', 'other.js'));
}));

test('a rollout with no loaded assignment preserves the application fallback', () => {
  const client = createRollouts({ collectorId: 'gu3oc-hqaaa-aaad7-qaaaq-cai', app: 1 });
  assert.equal(client.assignment(0), undefined);
  client.dispose();
  assert(client.status().disposed);
});

test('the browser enforces numeric ranges at runtime', () => {
  const { attributes } = JSON.parse(blocks(frontend, 'json')[0]).events.order_placed;
  const samples = [1, 50, 51].map(items => approvedAttributes({ items: attributes.items }, { items }));
  assert.deepEqual(samples.map(row => row.items), [1, 50, undefined]);
});

test('one approved page view reaches a local collector and withdrawal stops delivery', async () => {
  const batches = [];
  const transport = {
    configuration: async () => ({ ...defaultConfig(1), enabled: true, denominator: 1 }),
    submit: async batch => {
      batches.push(batch.observations);
      return { ok: { accepted: 1n, duplicate: false } };
    },
  };
  const stored = new Map([['analytics-consent', 'granted']]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value),
  } });
  const source = 'references/consent.md';
  const options = runInNewContext('({' + blocks(frontend, 'ts', source)[1] + '})');
  const rum = await createRum({ transport, policyApproved: true, ...options });
  try {
    rum.trackPageView(0);
    assert(await rum.flush());
    assert.deepEqual(batches, [1]);
    stored.set('analytics-consent', 'denied');
    assert.equal(rum.status().enabled, true);
    const button = blocks(frontend, 'tsx', source)[0].match(/^const answer = .+$/m)[0];
    example('import { rum } from "app"; export ' + button, { app: { rum } }).answer('denied');
    await rum.flush();
    assert.equal(rum.status().enabled, false);
    rum.trackPageView(0);
    await rum.flush();
    assert.deepEqual(batches, [1]);
  } finally {
    rum.dispose();
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
});
