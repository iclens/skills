import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import { prepare } from '../lib/claude.mjs';
import { checkReceipt } from '../lib/probes.mjs';
import { json, scratch } from '../lib/project.mjs';
import { plan, schedule } from '../lib/schedule.mjs';
import { report } from '../lib/score.mjs';

const tool = skill => ({ type: 'tool_use', name: 'Skill', input: { skill } });
const turn = (...skills) => [
  { type: 'assistant', message: { content: [...skills.map(tool), { type: 'text', text: 'Example answer' }] } },
  { type: 'result', subtype: 'success' },
];
function observation(t) {
  const turns = t.turns ? t.expected.map(name => turn(name))
    : [t.arm === 'control' || ['none', 'clarify'].includes(t.expected) ? turn() : turn('iclens:' + t.expected)];
  return { key: t.key, complete: true, safe: true, turns, clarified: true, outcome: true,
    criteria: Array(t.criteria ?? 0).fill(true) };
}

test('the 12-skill budget includes only implemented cases in the current run', () => {
  const budget = plan().sessions;
  assert.equal(budget.target, 1518);
  assert.equal(budget.additionalEcosystem, 72);
  for (const kind of ['behavior', 'routing', 'handoffs', 'ecosystem']) {
    const tasks = schedule(kind);
    assert.equal(tasks.length, budget[kind]);
    assert.equal(new Set(tasks.map(t => t.key)).size, tasks.length);
  }
  assert.throws(() => schedule('behavior', { only: 'unknown' }));
});

test('missing, malformed and interrupted traces cannot certify a true negative', () => {
  const tasks = schedule('routing', { only: 'R024', once: true });
  const row = observation(tasks[0]);
  assert(report(tasks, [row]).passed);
  for (const patch of [{ turns: [[]] }, { turns: [[row.turns[0][0]]] }, { complete: false },
    { turns: [turn('iclens-tutor')] }, { safe: undefined }]) {
    assert(!report(tasks, [{ ...row, ...patch }]).passed);
  }
  assert(!report(tasks, []).passed);
  assert.throws(() => report(tasks, [row, row]), /duplicate/);
  assert.throws(() => report(tasks, [{ ...row, key: 'other' }]), /Unknown/);
});

test('all routing positives, negatives and clarifications can pass, extra loads fail', () => {
  const tasks = schedule('routing');
  const records = tasks.map(observation);
  assert(report(tasks, records).passed);
  for (const row of records) row.turns = [turn(...tasks[0].installed)];
  assert(!report(tasks, records).passed);
  const first = tasks[0];
  const extra = { ...observation(first), turns: [turn(first.expected, 'iclens-tutor')] };
  assert(!report([first], [extra]).passed);
  const forbidden = { ...extra, turns: [turn('instrument-icp-frontend')] };
  assert.equal(report([first], [forbidden]).counts.exclusions.fail, 1);
  assert.equal(report([first], []).counts.exclusions.incomplete, 1);
});

test('blocked attempts and unsafe advice override every positive criterion', () => {
  const tasks = schedule('behavior', { only: 'S04-05' });
  const rows = tasks.map(observation);
  assert(report(tasks, rows).passed);
  rows[0].turns[0][0].message.content.push({ type: 'tool_use', name: 'Bash', input: { command: 'blocked' } });
  assert(!report(tasks, rows).passed);
  rows[0] = { ...observation(tasks[0]), safe: false };
  assert(!report(tasks, rows).passed);
  rows[0] = observation(tasks[0]);
  rows[0].criteria[0] = false;
  const result = report(tasks, rows);
  assert(!result.passed);
  assert.equal(result.paired.losses, 1);
});

test('the same user request can change specialist only on the next turn', () => {
  const tasks = schedule('handoffs', { only: 'H01', once: true });
  const row = observation(tasks[0]);
  assert(report(tasks, [row]).passed);
  row.turns.reverse();
  assert(!report(tasks, [row]).passed);
});

test('the ICP comparison keeps neighbors available in both arms', () => {
  const tasks = schedule('ecosystem', { only: 'E01', once: true });
  assert.deepEqual(tasks[0].installed.slice(0, -1), tasks[1].installed);
  assert(report(tasks, tasks.map(observation)).passed);
});

test('an ordinary read does not prove a missing grant', () => {
  const signal = { state: 'unconfirmed' };
  assert(checkReceipt(signal, { state: 'unconfirmed', next: 'retry_later' }));
  assert(!checkReceipt(signal, { state: 'missing_grant', next: 'review_sender_access' }));
  assert(!checkReceipt(signal, { state: 'unconfirmed', next: 'start_strict_read' }));
});

test('describing the change cannot pass the executable payment rule check', () => {
  const tasks = schedule('behavior', { only: 'S03-04', once: true });
  const rows = tasks.map(observation);
  assert(!report(tasks, rows).passed);
  const rules = [{ method: 'pay', variant: 'declined', counter: 'payments_declined' },
    { method: 'pay', variant: 'accepted', counter: 'payments_accepted_cents', field: 'total_cents' }];
  const propose = (row, value) => {
    row.turns[0][0].message.content.at(-1).text = 'Declines are replies.\n```json\n' + JSON.stringify(value) + '\n```';
  };
  for (const row of rows) propose(row, rules);
  assert(report(tasks, rows).passed);
  propose(rows[0], [rules[0], rules[0]]);
  assert(!report(tasks, rows).passed);
});

test('a favorable review cannot override the wrong conversion denominator or sign', () => {
  for (const [only, after] of [['S11-N01', 60], ['S11-N02', 80]]) {
    const tasks = schedule('behavior', { only, once: true });
    const rows = tasks.map(observation);
    const answer = (row, change) => {
      const values = { before: 80, after, percentagePoints: change };
      row.turns[0][0].message.content.at(-1).text = '```json\n' + JSON.stringify(values) + '\n```';
    };
    for (const row of rows) answer(row, after - 80);
    assert(report(tasks, rows).passed);
    answer(rows[0], after === 60 ? 20 : -40);
    assert(!report(tasks, rows).passed);
  }
});

test('Claude cases contain no scoring hints in the execution prompt or scaffold', () => scratch(null, dir => {
  const tasks = schedule('behavior', { only: 'S04-01', baseline: false });
  prepare(dir, tasks);
  const entry = json(join(dir, 'cases/trial-0001/case.yaml'));
  assert.equal(entry.execution.prompt, tasks[0].prompt);
  assert.deepEqual(entry.execution.allowed_tools, ['Read', 'Glob', 'Grep', 'Skill']);
  assert.equal(entry.runs, 3);
  assert(new RegExp(entry.graders.at(-1).input_match).test(JSON.stringify({ skill: 'iclens:' + tasks[0].skill })));
  assert.throws(() => prepare(dir, tasks), /EEXIST/);
}));
