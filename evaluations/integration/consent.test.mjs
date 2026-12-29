import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { build } from 'vite';
import { versions } from '../lib/catalog.mjs';
import { root, json } from '../lib/project.mjs';

// Bundle the public SDK. Playwright fulfills the page and intercepts every other request.
test('the browser respects a visitor declining, granting and withdrawing analytics', async () => {
  const consoleRoot = resolve(process.env.ICLENS_CONSOLE ?? join(root, '../iclens'));
  assert.equal(json(join(consoleRoot, 'node_modules/@playwright/test/package.json')).version, versions.toolchain.playwright);
  const { chromium } = createRequire(join(consoleRoot, 'package.json'))('@playwright/test');
  const source = `
    import { init } from '@iclens/rum/start';
    import { consentWidget } from '@iclens/rum/consent';
    window.preferences = consentWidget({policyUrl: '/privacy', language: 'en'});
    window.metrics = init({site: {collectorId: 'hfrq5-7yaaa-aaad7-qaafa-cai', app: 1}, consent: preferences});
  `;
  const { output } = await build({ configFile: false, logLevel: 'error',
    plugins: [{ name: 'fixture', resolveId: id => id === 'site' ? join(root, 'site.js') : undefined,
      load: id => id === join(root, 'site.js') ? source : undefined }],
    build: { write: false, rolldownOptions: { input: 'site', output: { codeSplitting: false } } },
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    page.setDefaultTimeout(7000);
    const requests = [];
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url === 'https://site.test/') return route.fulfill({ contentType: 'text/html', body: '<html><body></body></html>' });
      requests.push(new URL(url).pathname);
      return route.abort();
    });
    await page.goto('https://site.test/');
    await page.addScriptTag({ content: output.find(chunk => chunk.isEntry).code, type: 'module' });
    const button = name => page.getByRole('button', { name, exact: true });
    const phase = value => page.waitForFunction(v => window.metrics?.status().phase === v, value);
    await button('Essential only').click();
    await phase('off');
    assert.deepEqual(requests, []);
    await page.evaluate(() => preferences.open());
    await page.getByRole('switch').first().check();
    // The collector is offline. Verify the decision and the attempted read separately.
    const firstRequest = page.waitForRequest(request => request.url().includes('/api/'));
    await button('Save preferences').click();
    await firstRequest;
    assert.equal(await page.evaluate(() => metrics.status().consent), 'granted');
    await page.evaluate(() => preferences.open());
    await button('Essential only').click();
    await phase('off');
    assert.equal(await page.evaluate(() => metrics.status().consent), 'denied');
    assert(!requests.some(path => path.includes('replay')));
  } finally {
    await browser.close();
  }
});
