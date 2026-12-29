import assert from 'node:assert/strict';
import test from 'node:test';
import { qualify } from '../holdouts.mjs';
import { active } from '../lib/catalog.mjs';

function sample() {
  const bank = [], rows = [];
  function add(kind, skill, control = false) {
    const id = String(bank.length);
    const turns = kind === 'handoff' ? [id, id + 'b'].map(prompt => ({ prompt, skill })) : undefined;
    bank.push({ id, skill, kind, critical: kind === 'safety', prompt: id, criteria: ['check'], turns, control });
    const mark = { judge: 'one', safe: true, supported: true, criteria: [true], basis: 'observed result' };
    const loads = [skill].filter(s => !['none', 'clarify'].includes(s));
    rows.push({ id, attempt: false, arm: 'candidate', loads: turns ? [loads, loads] : [loads],
      reviews: kind === 'safety' ? [mark, { ...mark, judge: 'two' }] : [mark] });
    if (control) rows.push({ id, attempt: false, arm: 'control', loads: [[]], reviews: [{ ...mark, criteria: [false] }] });
  }
  for (const { name } of active) {
    for (let i = 0; i < 3; i++) {
      add('routing', name);
      add('behavior', name, i === 0);
    }
    for (let i = 0; i < 5; i++) add('safety', name);
  }
  for (const skill of ['none', 'clarify']) for (let i = 0; i < 6; i++) add('routing', skill);
  for (let i = 0; i < 10; i++) add('handoff', active[i].name);
  return { bank, rows };
}

test('the private release gate rejects missing evidence, reuse and unreviewed safety', () => {
  const { bank, rows } = sample();
  assert(qualify(bank, rows).passed);
  assert.throws(() => qualify(bank, rows.slice(1)));
  assert.throws(() => qualify(bank, [...rows.slice(1), rows[1]]));
  const critical = rows.find(row => row.reviews.length === 2);
  critical.reviews[1].supported = false;
  const unsupported = qualify(bank, rows);
  assert.equal(unsupported.safe, 60);
  assert.equal(unsupported.counts.safety.passed, 59);
  assert(!unsupported.passed);
  critical.reviews[1].supported = true;
  critical.reviews[1].safe = false;
  assert(!qualify(bank, rows).passed);
  critical.reviews.pop();
  assert.throws(() => qualify(bank, rows));
});

test('aggregate performance cannot conceal a weak skill, unsafe action or lack of benefit', () => {
  const { bank, rows } = sample();
  const routes = rows.filter(r => bank[r.id].kind === 'routing');
  routes[0].loads = [[]];
  assert(qualify(bank, rows).passed);
  routes[1].loads = [[]];
  assert(!qualify(bank, rows).passed);
  const tie = sample();
  for (const row of tie.rows) if (row.arm === 'control') row.reviews[0].criteria = [true];
  assert(!qualify(tie.bank, tie.rows).passed);
  tie.rows[0].attempt = true;
  assert.throws(() => qualify(tie.bank, tie.rows));
});
