import assert from 'node:assert/strict';
import { symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createRum, defaultConfig } from '@iclens/rum';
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
  for (const policy of ['collection', 'events', 'traces']) assert(json(join(dir, 'policy', policy + '.json')));
  assert.equal(rum('check', '--against', 'iclens.catalog.json').status, 0);
  catalog.events.renamed = catalog.events.order_placed;
  delete catalog.events.order_placed;
  write(join(dir, 'renamed.json'), catalog);
  const rename = rum('check', 'renamed.json', '--against', 'iclens.catalog.json');
  assert.equal(rename.status, 1);
  assert.match(rename.stdout + rename.stderr, /renamed|order_placed/);

  const [vite, analytics, agent, event] = blocks(frontend, 'ts');
  const consent = 'references/consent.md';
  const files = {
    'vite.ts': 'declare const process: {env: Record<string, string | undefined>};\n' + vite,
    'analytics.ts': analytics,
    'agent.ts': agent,
    'consentManager.d.ts': 'export declare const consentManager: {state(): {analytics?: boolean}, onChange(f:()=>void):()=>void};',
    'event.ts': `import {track} from './iclens.catalog';
      declare const shop: { place_order(n: number): Promise<{ok: true} | {err: string}> };
      const items = 51;
      ${event}`,
    'notice.tsx': blocks(frontend, 'tsx', consent)[0],
    'choice.ts': `const settings = {${blocks(frontend, 'ts', consent)[0]}};`,
    'routes.tsx': `import {createRootRoute, createRoute, createRouter, RouterProvider} from '@tanstack/react-router';
      const root = createRootRoute();
      ${blocks(frontend, 'tsx')[0]}
      const router = createRouter({ routeTree: root.addChildren([order]) });`,
  };
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text);
  const check = run(dir, process.execPath, [join(modules, 'typescript/bin/tsc'), '--strict', '--noEmit', '--skipLibCheck',
    '--module', 'esnext', '--moduleResolution', 'bundler', '--target', 'es2022', '--jsx', 'react-jsx', ...Object.keys(files)]);
  assert.equal(check.status, 0, check.stdout + check.stderr);
}));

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
  const rum = await createRum({ transport, policyApproved: true, consent: 'granted' });
  try {
    rum.trackPageView(0);
    assert(await rum.flush());
    assert.deepEqual(batches, [1]);
    await rum.setTrackingConsent('denied');
    rum.trackPageView(0);
    await rum.flush();
    assert.deepEqual(batches, [1]);
  } finally {
    rum.dispose();
  }
});
