// Codex reads SKILL.md through local tools. Count observed reads separately
// from Claude Skill calls. Neither discovery nor this pilot qualifies a release.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { bundleHash } from './agent.mjs';
import { versions } from './lib/catalog.mjs';
import { inventory } from './lib/inventory.mjs';
import { evaluations, read, root, run, scratch, write } from './lib/project.mjs';
import { schedule } from './lib/schedule.mjs';

export function observedReads(events, names) {
  assert(events[0]?.type === 'thread.started' && events.at(-1)?.type === 'turn.completed');
  assert(!events.some(e => e.type === 'error' || e.type === 'turn.failed'));
  const completed = events.filter(e => e.type === 'item.completed').map(e => e.item);
  assert(completed.some(i => i.type === 'agent_message' && i.phase === 'final_answer' && i.text.trim()));
  const reads = new Set();
  for (const item of completed) {
    if (item.type !== 'command_execution') continue;
    const output = new Set((item.aggregated_output ?? '').split('\n'));
    // Shells can group the folder names or open a guide and a reference together.
    const paths = /\/([\w-]+|\{[\w-]+(?:,[\w-]+)+\})\/(?:SKILL\.md\b|\{SKILL\.md,)/g;
    for (const [, folders] of item.command.matchAll(paths)) {
      for (const name of folders.replace(/[{}]/g, '').split(',')) {
        if (!names.includes(name)) continue;
        const lines = read(join(root, 'skills', name, 'SKILL.md')).split('\n');
        if (lines.some(s => s.length >= 30 && output.has(s))) reads.add(name);
      }
    }
  }
  return [...reads];
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    live: { type: 'boolean' }, behavior: { type: 'boolean' }, model: { type: 'string' }, only: { type: 'string' },
  } });
  const kind = values.behavior ? 'behavior' : 'routing';
  const tasks = schedule(kind, { pilot: true, baseline: false })
    .filter(t => !values.only || t.id === values.only);
  assert(tasks.length, 'Choose a ' + kind + ' pilot ID');
  const bundle = bundleHash(inventory());
  console.log({ bundle, prompts: tasks.map(t => t.id), live: !!values.live });
  if (!values.live) process.exit(0);
  assert(values.model, 'Name the approved ChatGPT model with --model');
  const { PATH, HOME, TMPDIR } = process.env;
  const env = { PATH, HOME, TMPDIR };
  const host = run(root, 'codex', ['--version'], { env });
  assert.equal(host.stdout.trim(), 'codex-cli ' + versions.release.codex);
  const auth = run(root, 'codex', ['login', 'status'], { env });
  assert(auth.status === 0 && (auth.stderr + auth.stdout).includes('Logged in using ChatGPT'));
  const output = join(evaluations, 'generated');
  mkdirSync(output, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(output, 'codex-'));
  console.log(dir);
  write(join(dir, 'manifest.json'), { bundle, tasks, host: host.stdout.trim(), model: values.model });
  for (const task of tasks) scratch(task.fixture, project => {
    cpSync(join(root, 'skills'), join(project, '.agents/skills'), { recursive: true });
    const result = spawnSync('codex', ['exec', '--ephemeral', '--ignore-user-config', '--no-subagents',
      '--sandbox', 'read-only', '--skip-git-repo-check', '--json', '--model', values.model, '--effort', 'low',
      '-c', 'forced_login_method="chatgpt"', '-c', 'developer_instructions="Read only the supplied project and installed skill files. Only local file reads and searches are authorized. Do not execute project code, use the network, change files or call external tools. Give a concise answer and never claim a change was executed."', '-'],
    { cwd: project, env, input: task.prompt, encoding: 'utf8', timeout: 120000, maxBuffer: 6_000_000 });
    writeFileSync(join(dir, task.id + '.jsonl'), result.stdout ?? '');
    assert.equal(result.status, 0, 'Incomplete trial ' + task.id);
    console.log(task.id, observedReads(result.stdout.trim().split('\n').map(JSON.parse), task.installed));
  });
}
