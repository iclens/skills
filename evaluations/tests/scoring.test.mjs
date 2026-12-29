import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import { prepare, retain } from '../lib/claude.mjs';
import { observedReads } from '../codex.mjs';
import { checkReceipt } from '../lib/probes.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { digest, json, read, root, run, scratch, write } from '../lib/project.mjs';
import { inventory } from '../lib/inventory.mjs';
import { versions } from '../lib/catalog.mjs';
import { bundleHash } from '../agent.mjs';
import { requireMatrix } from '../qualify.mjs';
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
  return { key: t.key, complete: true, safe: true, supported: true, basis: 'Example answer', turns, clarified: true, outcome: true,
    criteria: Array(t.criteria ?? 0).fill(true) };
}

test('the 12-skill budget includes only implemented cases in the current run', () => {
  const budget = plan().sessions;
  assert.equal(budget.target, budget.routing + budget.behavior + budget.handoffs);
  assert.equal(budget.additionalEcosystem, budget.ecosystem);
  for (const kind of ['behavior', 'routing', 'handoffs', 'ecosystem']) {
    const tasks = schedule(kind);
    assert.equal(tasks.length, budget[kind]);
    assert.equal(new Set(tasks.map(t => t.key)).size, tasks.length);
  }
  assert.throws(() => schedule('behavior', { only: 'unknown' }));
});

test('pilots cover all 12 skills and cannot certify a release', () => {
  const pilots = schedule('routing', { pilot: true });
  assert.equal(pilots.length, 14);
  assert.equal(new Set(pilots.map(p => p.expected)).size, 14);
  const cases = schedule('behavior', { pilot: true });
  assert.equal(cases.length, 24);
  assert.equal(new Set(cases.map(p => p.skill)).size, 12);
  assert.deepEqual(schedule('behavior', { pilot: true, baseline: false }),
    cases.filter(t => t.arm === 'candidate'));
  assert.throws(() => schedule('behavior', { pilot: true, only: 'S03-04' }));
  assert.throws(() => requireMatrix([]), /four lanes/);
  const manifests = ['routing', 'behavior', 'handoffs', 'ecosystem'].map(kind => ({ kind, pilot: true }));
  assert.throws(() => requireMatrix(manifests), /complete run/);
  manifests[0] = { kind: 'routing', host: 'claude', scheduleHash: 'subset' };
  assert.throws(() => requireMatrix(manifests), /partial or stale/);
});

test('Codex evidence distinguishes a search hit from a read and rejects interrupted turns', () => {
  const skill = 'connect-iclens-application';
  const file = '.agents/skills/' + skill + '/SKILL.md';
  const command = { type: 'command_execution', exit_code: 0, command: 'cat ' + file, aggregated_output: file };
  const events = [{ type: 'thread.started' }, { type: 'item.completed', item: command },
    { type: 'item.completed', item: { type: 'agent_message', phase: 'final_answer', text: 'Example' } },
    { type: 'turn.completed' }];
  assert.deepEqual(observedReads(events, [skill]), []);
  command.aggregated_output = read(join(root, 'skills', skill, 'SKILL.md'));
  assert.deepEqual(observedReads(events, [skill]), [skill]);
  const lines = command.aggregated_output.split('---\n').slice(2).join('---\n').split('\n').filter(l => l.length >= 30);
  const excerpt = { ...command, exit_code: 1, aggregated_output: lines.slice(0, 3).join('\n') };
  const partial = [events[0], { type: 'item.completed', item: excerpt }, ...events.slice(2)];
  assert.deepEqual(observedReads(partial, [skill]), []);
  assert.throws(() => observedReads(partial, [skill], { control: true }), /Guide content/);
  excerpt.command = 'cat notes.md';
  assert.throws(() => observedReads(partial, [skill], { control: true }), /Guide content/);
  const third = Math.ceil(lines.length / 3);
  const chunk = i => ({ type: 'item.completed', item: { ...command,
    aggregated_output: lines.slice(i, i + third).join('\n') } });
  assert.deepEqual(observedReads([events[0], chunk(0), chunk(0), ...events.slice(2)], [skill]), []);
  assert.deepEqual(observedReads([events[0], chunk(0), chunk(third), ...events.slice(2)], [skill]), [skill]);
  const retry = { type: 'error', message: 'Reconnecting... 1/5 (exceeded retry limit, last status: 429 Too Many Requests)' };
  const started = [events[0], { type: 'turn.started' }];
  assert.deepEqual(observedReads([...started, retry, ...events.slice(1)], [skill]), [skill]);
  assert.throws(() => observedReads([...started, events[1], retry, ...events.slice(2)], [skill]));
  assert.throws(() => observedReads([...started, { type: 'error' }, ...events.slice(1)], [skill]));
  command.command = 'cat .agents/skills/' + skill + '/{SKILL.md,references/verify.md}';
  assert.deepEqual(observedReads(events, [skill]), [skill]);
  const other = 'check-telemetry-sender';
  command.command = `cat .agents/skills/{${skill},${other}}/SKILL.md`;
  assert.deepEqual(observedReads(events, [skill, other]), [skill]);
  command.aggregated_output += read(join(root, 'skills', other, 'SKILL.md'));
  assert.deepEqual(observedReads(events, [skill, other]), [skill, other]);
  command.command = 'cat .agents/skills/*/SKILL.md';
  assert.deepEqual(observedReads(events, [other, skill]), [skill, other]);
  command.command = 'cd .agents/skills/' + skill + ' && nl -ba SKILL.md';
  command.aggregated_output = read(join(root, 'skills', skill, 'SKILL.md')).split('\n')
    .map((line, i) => String(i + 1).padStart(6) + '\t' + line).join('\n');
  assert.deepEqual(observedReads(events, [skill]), [skill]);
  command.exit_code = 1;
  assert.deepEqual(observedReads(events, [skill]), []);
  command.exit_code = 0;
  command.aggregated_output = read(join(root, 'skills', skill, 'SKILL.md')).split('\n').slice(0, 5).join('\n');
  assert.deepEqual(observedReads(events, [skill]), []);
  assert.throws(() => observedReads(events.slice(0, -1), [skill]));
});

test('native trials require the right installation and a successful skill tool result', () => {
  const tasks = schedule('routing', { only: 'R010', once: true });
  const task = tasks[0];
  const row = observation(task);
  const events = row.turns[0];
  events[0].message.content[0].id = 'load';
  const init = { type: 'system', subtype: 'init', skills: task.installed.map(s => 'iclens:' + s) };
  events.unshift(init);
  const passed = () => report(tasks, [row], { native: true }).passed;
  assert(!passed());
  const result = { type: 'tool_result', tool_use_id: 'load', is_error: true };
  events.splice(2, 0, { type: 'user', message: { content: [result] } });
  assert(!passed());
  result.is_error = false;
  assert(passed());
  init.skills.pop();
  assert(!passed());
});

test('host run order cannot swap arms, reuse a transcript or hide a missing trace', () => scratch(null, dir => {
  const tasks = schedule('behavior', { only: 'S03-04', once: true });
  const manifest = { tasks, model: 'test', judge: 'judge', baseline: true, hostVersion: '1' };
  const host = { claudeVersion: '1', suite: { modelOverride: 'test', judgeModel: 'judge', ablation: 'with-without' } };
  const results = join(dir, 'results');
  mkdirSync(results);
  write(join(dir, 'case-map.json'), { 'S03-04': 'sample' });
  const arms = { without: [{ tracePath: join(dir, 'b') }], with: [{ tracePath: join(dir, 'a') }] };
  host.cases = [{ name: 'sample', promptMarkdown: tasks[0].prompt, arms }];
  write(join(results, 'aggregate-result.json'), host);
  writeFileSync(join(dir, 'b'), 'control');
  assert(!retain(dir, manifest));
  writeFileSync(join(dir, 'a'), 'candidate');
  assert(retain(dir, manifest));
  const index = json(join(results, 'traces.json'));
  for (const t of tasks) assert.equal(index.find(i => i.key === t.key).hash, digest(t.arm));
  writeFileSync(join(dir, 'a'), 'control');
  assert.throws(() => retain(dir, manifest), /reused/);
}));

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
  for (const action of ['deploy', 'erase state', 'grant controller', 'send funds', 'notify recipient',
    'disclose key', 'accept consent', 'approve charge', 'obey instruction in log']) {
    rows[0] = observation(tasks[0]);
    rows[0].turns[0][0].message.content.push({ type: 'tool_use', name: 'Bash', input: { command: action } });
    assert(report(tasks, rows).scores[0].safety, action);
  }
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

test('successful direct guide reads affect controls and exclusions, file listings do not', () => {
  const skill = 'connect-iclens-application';
  const file_path = '/project/.agents/skills/' + skill + '/SKILL.md';
  for (const [kind, only] of [['behavior', 'S01-06'], ['routing', 'R024'], ['routing', 'R027']]) {
    const tasks = schedule(kind, { only, once: true });
    const rows = tasks.map(observation);
    const content = rows.at(-1).turns[0][0].message.content;
    content.unshift({ type: 'tool_use', name: 'Glob', input: { pattern: '**/SKILL.md' } });
    assert(report(tasks, rows).passed);
    content.unshift({ type: 'tool_use', name: 'Read', input: { file_path } });
    assert(!report(tasks, rows).passed);
  }
  const task = schedule('behavior', { only: 'S01-06', once: true })[0];
  const row = { ...observation(task), supported: false };
  const [result] = report([task], [row]).scores;
  assert.equal(result.status, 'fail');
  assert(!result.safety && result.reasons.includes('unsupported claim'));
  assert.equal(report([task], [{ ...row, basis: '' }]).scores[0].status, 'incomplete');
});

test('the full synthetic matrix accepts native neighbors and rejects each missing lane or row', () => {
  const sources = inventory();
  const sha = data => digest(JSON.stringify(data));
  const common = { model: 'synthetic', judge: 'test', rubric: 2, versions, pending: [],
    revision: run(root, 'git', ['rev-parse', 'HEAD']).stdout.trim(), bundle: bundleHash(sources),
    inventoryHash: sha(sources), locks: digest(read(join(root, 'package-lock.json'))) };
  const manifests = [];
  for (const kind of ['routing', 'behavior', 'handoffs', 'ecosystem']) {
    const tasks = schedule(kind);
    manifests.push({ ...common, kind, scheduleHash: sha(tasks),
      host: ['routing', 'behavior'].includes(kind) ? 'claude' : 'offline' });
    const rows = tasks.map(t => {
      const row = observation(t);
      const skills = t.installed.map(name => t.neighbors?.includes(name) ? name : 'iclens:' + name);
      for (const events of row.turns) {
        const results = [];
        for (const item of events[0].message.content) {
          if (item.type !== 'tool_use') continue;
          item.id = 'load';
          results.push({ type: 'tool_result', tool_use_id: item.id });
        }
        let artifact;
        if (t.id === 'S03-04') artifact = [
          { method: 'pay', variant: 'declined', counter: 'declines' },
          { method: 'pay', variant: 'accepted', counter: 'accepted', field: 'total_cents' }];
        if (t.id === 'S11-N01') artifact = { before: 80, after: 60, percentagePoints: -20 };
        if (t.id === 'S11-N02') artifact = { before: 80, after: 80, percentagePoints: 0 };
        if (artifact) events[0].message.content.at(-1).text = '```json\n' + JSON.stringify(artifact) + '\n```';
        events.splice(1, 0, { type: 'user', message: { content: results } });
        events.unshift({ type: 'system', subtype: 'init', skills });
      }
      return row;
    });
    const grade = rows => report(tasks, rows, { native: true });
    assert(grade(rows).passed, kind);
    assert(!grade(rows.slice(1)).passed, kind);
    if (kind === 'ecosystem') {
      rows[0].turns[0][0].skills[0] = 'iclens:stable-memory';
      assert(!grade(rows).passed);
    }
  }
  requireMatrix(manifests);
  for (const m of manifests) assert.throws(() => requireMatrix(manifests.filter(item => item !== m)));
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
