import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { evaluations, fixtures, json, root, snapshot } from './project.mjs';

const spec = name => json(join(evaluations, 'spec', name + '.json'));
export const catalog = spec('catalog');
export const names = new Map(catalog.map(s => [s.id, s.name]));
export const active = catalog.filter(s => s.active);
export const routes = spec('routing');
export const handoffs = spec('handoffs');
export const ecosystem = spec('ecosystem');
export const versions = json(join(evaluations, 'contracts/versions.json'));

export function loadCases() {
  const cases = [];
  const labels = new Map();
  const ids = new Set();
  function register(id) {
    assert(!ids.has(id), 'Duplicate ID ' + id);
    ids.add(id);
  }
  const enabled = active.map(s => s.name).sort();
  const dirs = readdirSync(join(root, 'skills'), { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name);
  assert.deepEqual(dirs.sort(), enabled, 'Installed folders differ from the active catalog');
  assert.equal(new Set(catalog.map(s => s.name)).size, catalog.length);
  for (const skill of catalog) {
    register(skill.id);
    assert.match(skill.id, /^S\d\d$/);
    assert.match(skill.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const entry of [...skill.cases, ...skill.planned]) {
      register(entry.id);
      assert(entry.id.startsWith(skill.id + '-') && entry.name.trim());
    }
    const path = join(evaluations, skill.name + '.json');
    assert.equal(existsSync(path), skill.active);
    if (!skill.active) {
      assert.equal(skill.cases.length, 0);
      continue;
    }
    const suite = json(path);
    assert.equal(skill.name, suite.skill);
    assert.deepEqual(skill.cases.map(c => c.name).sort(), suite.output_evals.map(c => c.name).sort(), skill.id);
    for (const entry of skill.cases) {
      const row = suite.output_evals.find(c => c.name === entry.name);
      assert.equal(entry.criteria, row.expected_behaviors.length, entry.id + ' rubric changed');
      assert.equal(new Set(row.expected_behaviors).size, entry.criteria);
      if (row.fixture) {
        assert.match(row.fixture, /^[a-z0-9-]+$/);
        assert(Object.keys(snapshot(join(fixtures, row.fixture))).length, 'Empty fixture ' + row.fixture);
      }
      cases.push({ ...entry, ...row, skill: skill.name });
    }
    for (const [prefix, prompts] of [['+', suite.trigger_evals.should_trigger], ['-', suite.trigger_evals.should_not_trigger]]) {
      for (const p of prompts) {
        const list = labels.get(p) ?? [];
        assert(!list.some(s => s.slice(1) === skill.id), 'Duplicate or conflicting trigger for ' + skill.id);
        list.push(prefix + skill.id);
        labels.set(p, list);
      }
    }
  }
  const destinations = new Set([...names.keys(), 'none', 'clarify']);
  const prompts = new Set();
  for (const r of routes) {
    register(r.id);
    assert(destinations.has(r.expected) && r.prompt.trim() && !prompts.has(r.prompt), r.id);
    prompts.add(r.prompt);
    const baseline = (labels.get(r.prompt) ?? []).join(' ');
    assert.equal(baseline, r.labels ?? r.original ?? '', r.id + ' trigger drift');
    if (r.labels) {
      for (const label of r.labels.split(' ')) {
        assert.equal(label.slice(1) === r.expected, label.startsWith('+'), r.id + ' conflicts with its destination');
      }
    }
    labels.delete(r.prompt);
  }
  assert.equal(labels.size, 0, 'Unregistered trigger prompts');
  for (const h of handoffs) {
    register(h.id);
    assert(h.turns.length === h.expected.length && h.expected.every(id => names.has(id)), h.id);
  }
  for (const e of ecosystem) {
    register(e.id);
    assert(names.has(e.skill) && [e.skill, 'none'].includes(e.expected) && e.neighbors.length, e.id);
  }
  return cases;
}

export function routingCases() {
  const enabled = new Set(active.map(s => s.id));
  return routes.flatMap(row => {
    const { expected } = row;
    if (names.has(expected) && !enabled.has(expected)) return [];
    return [{ ...row, expected: names.get(expected) ?? expected }];
  });
}
