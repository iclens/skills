import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { versions } from '../lib/catalog.mjs';
import { fixtures, json, read, root, run, scratch } from '../lib/project.mjs';

const app = resolve(process.env.ICLENS_CONSOLE ?? join(root, '../iclens'));
const load = path => import(pathToFileURL(join(app, 'src', path)));

test('console labels, roles, Goals boundaries and linked documentation', async () => {
  assert.equal(run(app, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.console);
  const { alertName, alertTiles } = await load('places/applications/alertWords.ts');
  assert.deepEqual(Object.values(alertName).sort(), ['Crashes', 'Gets slow', 'Goes quiet', 'Requests fail',
    'Requests fail in its code', 'The website has a new error']);
  const guide = read(join(root, 'skills/iclens-alerts/SKILL.md'));
  const options = Object.keys(alertName).map(kind => ({ kind, available: true, above: 1, windowSeconds: 300 }));
  assert.equal(alertTiles({ options }, 1).length, 6);
  for (const [kind, name] of Object.entries(alertName)) {
    assert(guide.includes('**' + name + '**'), name);
    const unavailable = options.map(o => ({ ...o, available: o.kind !== kind }));
    assert(!alertTiles({ options: unavailable }, 1).some(o => o.kind === kind));
  }
  const { ROLE_WORDS } = await load('places/astelon/team/roleWords.ts');
  assert.deepEqual(ROLE_WORDS, { readonly: 'Viewer', readwrite: 'Editor', admin: 'Admin' });
  const { readGoal, goalParams } = await load('services/frontends/site/siteItems.ts');
  for (const [steps, minutes, expected] of [[1, 15, false], [2, 1, true], [3, 45, true], [5, 1440, true], [6, 30, false], [2, 1441, false]]) {
    const params = goalParams({ steps: Array.from({ length: steps }, (_, i) => ({ event: 'ev' + i, name: 'step ' + i })), minutes });
    assert.equal(Boolean(readGoal({ name: 'Checkout', params })), expected, steps + ' steps in ' + minutes + ' minutes');
  }
  const tutor = read(join(root, 'skills/iclens-tutor/SKILL.md'));
  const links = [...tutor.matchAll(/\| \/(.*?)\/(?:#[\w-]+)? \|/g)];
  assert.equal(links.length, 11);
  const { stopWords, progressWords, approveLabel } = await load('places/applications/setupWords.ts');
  const screen = json(join(fixtures, 'resume-setup/screen.json'));
  assert.equal(screen.title, stopWords('check_installation').title);
  assert.equal(screen.performance, progressWords('Code installed · Status check pending').text);
  for (const label of [screen.title, approveLabel({ state: 'check_installation' }), ...Object.values(ROLE_WORDS)]) {
    assert(tutor.includes('**' + label + '**'), label);
  }
  for (const [, path] of links) assert(existsSync(join(app, 'sites/docs/src/content/docs', path + '.mdx')), path);
});

test('local connection, alert, invitation, snapshot and deploy review models', () => {
  const suites = ['alertWords', 'connectionsModel', 'canisterDeployModel', 'canisterSnapshotCostModel', 'astelonInviteLinks', 'setupWords'];
  const result = run(app, process.execPath, ['--test', '--test-reporter=tap', ...suites.map(f => 'tests/places/' + f + '.test.ts')], {
    env: { PATH: process.env.PATH },
  });
  assert.match(result.stdout, /# tests [1-9]/);
  assert.equal(result.status, 0, result.stderr + result.stdout);
});

// The service imports a generated vendor path. Assemble that path in the
// disposable copy so a console checkout needs no source fetch or edits.
test('console services check automatic funding, alert recipients, website settings, flags and issue attribution', () => scratch(null, dir => {
  const rum = resolve(process.env.ICLENS_RUVITRA ?? join(app, '../ruvitra'));
  assert.equal(run(rum, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.ruvitra);
  const suites = ['applicationAlerts', 'siteSettings', 'siteFeatures', 'siteIssue', 'sitePages', 'siteProblems'].map(name => 'tests/services/' + name + '.test.ts');
  suites.push('tests/places/automaticFundingModel.test.ts');
  for (const path of ['src', 'contracts', 'demo/fixture', 'demo/runtime', 'demo/story', 'package.json', ...suites]) cpSync(join(app, path), join(dir, path), { recursive: true });
  mkdirSync(join(dir, '.engine-source'));
  symlinkSync(rum, join(dir, '.engine-source/ruvitra'));
  for (const name of ['node_modules', 'vendor']) symlinkSync(join(app, name), join(dir, name));
  const result = run(dir, process.execPath, ['--test', ...suites], { env: { PATH: process.env.PATH, NODE_ENV: 'test' } });
  assert.equal(result.status, 0, result.stderr + result.stdout);
}));
