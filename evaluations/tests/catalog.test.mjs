import assert from 'node:assert/strict';
import test from 'node:test';
import { dirname, join, relative, resolve } from 'node:path';
import { parse } from 'yaml';
import { active, catalog, ecosystem, handoffs, loadCases, routes, versions } from '../lib/catalog.mjs';
import { inventory, reviewed } from '../lib/inventory.mjs';
import { cpSync } from 'node:fs';
import { evaluations, json, read, root, scratch, snapshot } from '../lib/project.mjs';
import { pending, states } from '../contracts/claims.mjs';

test('all suites, rubric IDs and original trigger labels reconcile', () => {
  const cases = loadCases();
  assert.equal(catalog.length, 12);
  for (const { name } of active) assert(cases.some(c => c.skill === name && c.fixture), name + ' needs a fixture');
  assert.equal(cases.length + catalog.flatMap(s => s.planned).length, 148);
  assert.equal(routes.length, 104);
  assert.equal(handoffs.length, 10);
  assert.equal(ecosystem.length, 12);
  assert.equal(routes.filter(r => r.original).length, 74);
  const criteria = cases.reduce((sum, c) => sum + c.criteria, 0);
  assert(criteria >= 258);
  assert.equal(cases.filter(c => c.critical).length + catalog.flatMap(s => s.planned.filter(c => c.critical)).length, 72);
});

test('public inventory is complete and folders are independently readable', () => {
  const { skills } = inventory();
  assert.equal(skills.length, active.length);
  assert(read(join(root, 'README.md')).includes('hello@iclens.io'));
  for (const s of skills) {
    const entry = read(join(root, 'skills', s.name, 'SKILL.md'));
    const front = parse(entry.split('---\n')[1]);
    assert.equal(front.name, s.name);
    assert.equal(front.license, 'Apache-2.0');
    assert.equal(s.url, versions.publicSource + front.name);
    assert(entry.split('\n').length <= 500);
    for (const file of Object.keys(s.files)) {
      if (file === 'SKILL.md') continue;
      assert(file.startsWith('references/') && entry.includes(file), file);
    }
    assert.equal(s.examples.filter(e => e.language).length,
      Object.keys(s.files).reduce((sum, f) => sum + (read(join(root, 'skills', s.name, f)).match(/^```\w+/gm) ?? []).length, 0));
    scratch(null, dir => {
      cpSync(join(root, 'skills', s.name), dir, { recursive: true });
      assert.deepEqual(snapshot(dir), s.files);
      for (const { file, url } of s.links) {
        if (/^[a-z]+:/.test(url)) continue;
        const target = resolve(dir, dirname(file), url.split('#')[0] || 'SKILL.md');
        assert(Object.hasOwn(s.files, relative(dir, target)), url);
      }
    });
    assert(s.rubric.length);
  }
  assert.equal(skills.flatMap(s => s.rubric.flatMap(c => c.criteria)).length, loadCases().reduce((sum, c) => sum + c.criteria, 0));
});

test('every command, example and criterion is reviewed and numbered mistakes have case owners', () => {
  assert.deepEqual(reviewed(), json(join(evaluations, 'spec/reviewed.json')), 'Review the affected examples and cases');
  const owners = json(join(evaluations, 'spec/mistakes.json'));
  const all = new Set(loadCases().map(c => c.id));
  for (const skill of inventory().skills) {
    const tests = owners[skill.id] ?? [];
    assert.equal(tests.length, skill.mistakes.length, skill.id);
    for (const id of tests) assert(all.has(id), 'Missing case ' + id);
  }
});

test('CLI states are exhaustive and the nine skills have no outstanding migration failures', () => {
  assert.deepEqual(states('verify').sort(), ['arrived','missing_grant','never','no_access','not_deployed','older_only','refused','unavailable','unconfirmed']);
  assert.deepEqual(states('query').sort(), ['answered','expired','no_access','partial','pending','unavailable']);
  assert.deepEqual(pending(), []);
});
