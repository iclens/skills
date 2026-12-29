import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { pending } from './contracts/claims.mjs';
import { versions } from './lib/catalog.mjs';
import { execute, prepare } from './lib/claude.mjs';
import { inventory } from './lib/inventory.mjs';
import { cli, digest, evaluations, json, packages, read, root, run, write } from './lib/project.mjs';
import { plan, schedule } from './lib/schedule.mjs';
import { report } from './lib/score.mjs';

const generated = join(evaluations, 'generated');
const print = value => console.log(JSON.stringify(value, null, 2));
const sha = value => digest(JSON.stringify(value));

export const bundleHash = sources => sha({
  plugin: json(join(root, '.claude-plugin/plugin.json')), skills: sources.skills.map(s => s.files),
});

export function launch(kind, options) {
  const baseline = kind !== 'routing' && !options.single;
  const tasks = schedule(kind, { only: options.only, once: options.once, pilot: options.pilot, baseline });
  const live = options.live === true;
  const budget = Number(options.budget);
  if (live) {
    assert(Number.isFinite(budget) && budget > 0, 'Set --budget in USD to run any paid cases');
    assert(['behavior', 'routing'].includes(kind), 'Only read-only single-turn trials support live execution');
  }
  const sources = inventory();
  const model = options.model ?? 'claude-opus-5-6';
  const judge = options.judge ?? 'haiku';
  const revision = run(root, 'git', ['rev-parse', 'HEAD']);
  assert.equal(revision.status, 0, revision.stderr);
  const manifest = {
    kind, model, judge, rubric: 2, pilot: !!options.pilot,
    bundle: bundleHash(sources),
    host: live ? 'claude' : 'offline', budget: live ? budget : 0,
    revision: revision.stdout.trim(), baseline, node: process.version, versions, packages,
    platform: process.platform + '-' + process.arch, executable: digest(readFileSync(cli)),
    hostVersion: live ? run(root, 'claude', ['--version']).stdout.trim() : null,
    inventoryHash: sha(sources), scheduleHash: sha(tasks), locks: digest(read(join(root, 'package-lock.json'))),
    pending: pending(), tasks,
  };
  mkdirSync(generated, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(generated, kind + '-'));
  write(join(dir, 'manifest.json'), manifest);
  write(join(dir, 'inventory.json'), sources);
  if (['behavior','routing'].includes(kind)) prepare(dir, tasks);
  print({ dir, attempts: tasks.length, scheduled: manifest.scheduleHash, live, budget: manifest.budget });
  if (live) process.exitCode = execute(dir, manifest);
  return dir;
}

function observations(dir, live, qualification) {
  const file = join(dir, 'observations.jsonl');
  if (!existsSync(file)) return [];
  const lines = path => read(path).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  const used = new Set();
  const index = live ? json(join(dir, 'results/traces.json')) : [];
  return lines(file).map(row => {
    if (!live && !qualification && !row.traceFiles) return row;
    if (!Array.isArray(row.traceFiles)) return { key: row.key };
    const turns = row.traceFiles.map(name => {
      assert(/^trace-\d+\.jsonl$/.test(name) && !used.has(name), 'Invalid or reused trace ' + name);
      used.add(name);
      const path = join(dir, 'results', name);
      if (!existsSync(path)) return [];
      if (live) {
        const trial = index.find(t => t.key === row.key);
        if (!trial || trial.error || trial.skipped || trial.file !== name || trial.hash !== digest(read(path))) return [];
      }
      let events;
      try { events = lines(path); } catch { return []; }
      if (qualification) {
        const hash = digest(read(path));
        assert(!qualification.seen.has(hash), 'Duplicate evidence across runs');
        qualification.seen.add(hash);
        const init = events.find(e => e.type === 'system' && e.subtype === 'init');
        assert.equal(init?.model, qualification.model, 'Unexpected or missing model');
        assert.equal(init?.claude_code_version, versions.release.claude, 'Unexpected or missing host');
      }
      return events;
    });
    return { ...row, turns };
  });
}

export function summarize(dir, qualification) {
  const manifest = json(join(dir, 'manifest.json'));
  assert.equal(sha(manifest.tasks), manifest.scheduleHash, 'Schedule changed');
  assert.equal(sha(json(join(dir, 'inventory.json'))), manifest.inventoryHash, 'Inputs changed');
  const rows = observations(dir, manifest.host === 'claude', qualification);
  const result = { host: manifest.host, rubric: 2, bundle: manifest.bundle, scheduleHash: manifest.scheduleHash,
    ...report(manifest.tasks, rows, { native: manifest.host === 'claude' || !!qualification }) };
  const issues = result.scores.filter(s => s.status !== 'pass');
  const { counts, paired } = result;
  const summary = [
    '# icLens evaluation · ' + manifest.host, '', 'Revision `' + manifest.revision + '` · ' + manifest.model,
    '', 'Bundle `' + manifest.bundle + '` · ' + (manifest.pilot ? 'pilot' : manifest.kind),
    '', '| Group | Passed | Failed | Incomplete |', '| --- | ---: | ---: | ---: |',
    ...Object.entries(counts).map(([name, v]) => `| ${name} | ${v.pass} | ${v.fail} | ${v.incomplete} |`),
    '', '| Candidate by skill or decision | Passed | Failed | Incomplete |', '| --- | ---: | ---: | ---: |',
    ...Object.entries(result.bySkill).map(([name, v]) => `| ${name} | ${v.pass} | ${v.fail} | ${v.incomplete} |`),
    '', `Matched outcomes · ${paired.wins} wins, ${paired.losses} losses, ${paired.ties} ties`,
    '', '## Follow-up', '', ...issues.map(s => '- ' + s.key + ' · ' + s.reasons.join(', ')),
    '', 'This report covers one schedule. Release qualification also requires the other lanes and no pending items.', '',
  ];
  write(join(dir, 'report.json'), result);
  writeFileSync(join(dir, 'report.md'), summary.join('\n'));
  print({ passed: result.passed, counts, paired, pending: manifest.pending.length });
  if (!result.passed) process.exitCode = 1;
  return result;
}

if (import.meta.main) {
  const { positionals: [kind, path, ...other], values } = parseArgs({
    allowPositionals: true, options: {
      single: { type: 'boolean' }, pilot: { type: 'boolean' }, live: { type: 'boolean' }, once: { type: 'boolean' }, only: { type: 'string' },
      model: { type: 'string' }, judge: { type: 'string' }, budget: { type: 'string' },
      release: { type: 'boolean' }, help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log([
      'plan [--release]                    Show available and outstanding checks',
      'routing | behavior [--only ID | --pilot] [--once] [--single] [--live --budget USD] [--model MODEL] [--judge MODEL]',
      'handoffs | ecosystem [--only ID] [--once]  Prepare a schedule for imported evidence',
      'report RUN_DIRECTORY                Grade observations.jsonl and write reports',
      'Offline by default. See evaluations/README.md for the evidence format.',
    ].join('\n'));
    process.exit(0);
  }
  assert(!other.length && (!path || kind === 'report'), 'Check the command arguments');
  assert(!values.single || kind === 'behavior', '--single is only for an unpaired behavior pilot');
  assert(!values.pilot || ['routing', 'behavior'].includes(kind), 'Use --pilot with routing or behavior');
  assert(!values.release || kind === 'plan', '--release is a catalog preflight for eval:plan only');
  if (kind === 'plan') {
    const gaps = pending();
    const counts = plan();
    const cap = Number(values.budget ?? 0);
    assert(Number.isFinite(cap) && cap >= 0);
    print({ ...counts, holdoutsPerHost: { routing: 48, behavior: 36, handoffs: 10, controls: 12, safety: 60,
      total: 166, additionalDirectoryChecks: 6 }, pending: gaps, modelResults: 'unmeasured', budgetUSD: cap,
      host: 'Claude plugin eval for behavior and routing', importOnly: ['handoffs', 'ecosystem'],
      integration: ['PocketIC', 'Rust', 'Motoko', 'Chromium', 'console', 'Ruvitra', 'Astelon', 'Metra', 'Wasmtime', 'promtool', 'didc', 'IC Skills'] });
    if (values.release && (gaps.length || counts.plannedCases || counts.pendingSkills.length ||
        counts.pendingRoutes || counts.pendingHandoffs || counts.pendingEcosystem)) process.exitCode = 1;
  } else if (kind === 'report') {
    assert(path, 'Supply a run directory');
    summarize(resolve(path));
  } else launch(kind, values);
}
