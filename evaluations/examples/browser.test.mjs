import assert from 'node:assert/strict';
import { existsSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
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
