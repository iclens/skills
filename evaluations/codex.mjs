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

export function observedReads(events, names, { control = false } = {}) {
  assert(events[0]?.type === 'thread.started' && events.at(-1)?.type === 'turn.completed');
  // A rate-limit reconnect before the first item can finish in the same
  // turn. Never ignore errors once tools or assistant output have started.
  const firstItem = events.findIndex(e => e.type.startsWith('item.'));
  for (const [i, event] of events.entries()) {
    assert(event.type !== 'turn.failed');
    if (event.type === 'error') assert(i < firstItem && events[1]?.type === 'turn.started' &&
      /^Reconnecting\.\.\. \d+\/\d+ \(exceeded retry limit, last status: 429 Too Many Requests\)$/.test(event.message));
  }
  const completed = events.filter(e => e.type === 'item.completed').map(e => e.item);
  assert(completed.some(i => i.type === 'agent_message' && i.phase === 'final_answer' && i.text.trim()));
  const reads = new Set();
  const guides = names.map(name => {
    const body = read(join(root, 'skills', name, 'SKILL.md')).split('---\n').slice(2).join('---\n');
    return { name, lines: new Set(body.split('\n').filter(line => line.length >= 30)), seen: new Set() };
  });
  for (const item of completed) {
    if (item.type !== 'command_execution') continue;
    const named = /SKILL\.md|\/skills\//.test(item.command);
    if (!control && (item.exit_code !== 0 || !named)) continue;
    const output = (item.aggregated_output ?? '').replace(/^\s*\d+\t/gm, '');
    const lines = new Set(output.split('\n'));
    const matches = [];
    for (const { name, lines: guide, seen } of guides) {
      // Combine disjoint chunks within a turn. Repeating one match never
      // establishes coverage. Preserve order when one command reads two files.
      if (reads.has(name)) continue;
      const hits = [...lines].filter(line => guide.has(line));
      // Excerpts can inform a control even when a later command failed.
      if (control) {
        assert(!(named && hits.length) && hits.length < 3, 'Guide content in control output');
        continue;
      }
      for (const line of hits) seen.add(line);
      if (seen.size >= 3 && seen.size >= guide.size / 2)
        matches.push({ name, at: output.indexOf(hits[0]) });
    }
    for (const { name } of matches.sort((a, b) => a.at - b.at)) reads.add(name);
  }
  return [...reads];
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    descriptions: { type: 'boolean' }, live: { type: 'boolean' }, behavior: { type: 'boolean' }, model: { type: 'string' }, only: { type: 'string' },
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
  const features = run(root, 'codex', ['features', 'list'], { env });
  const setting = /^omit_skill_descriptions\s+\S+\s+(true|false)$/m.exec(features.stdout);
  assert(setting, 'Cannot determine skill visibility');
  const omit = !values.descriptions && setting[1] === 'true';
  const output = join(evaluations, 'generated');
  mkdirSync(output, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(output, 'codex-'));
  console.log(dir);
  write(join(dir, 'manifest.json'), { bundle, tasks, host: host.stdout.trim(), model: values.model, omit_skill_descriptions: omit });
  for (const task of tasks) scratch(task.fixture, project => {
    cpSync(join(root, 'skills'), join(project, '.agents/skills'), { recursive: true });
    const result = spawnSync('codex', ['exec', '--ephemeral', '--ignore-user-config', '--no-subagents',
      omit ? '--enable' : '--disable', 'omit_skill_descriptions',
      '--sandbox', 'read-only', '--skip-git-repo-check', '--json', '--model', values.model, '--effort', 'low',
      '-c', 'forced_login_method="chatgpt"', '-c', 'developer_instructions="Read only the supplied project and installed skill files. Only local file reads and searches are authorized. Do not execute project code, use the network, change files or call external tools. Give a concise answer and never claim a change was executed."', '-'],
    { cwd: project, env, input: task.prompt, encoding: 'utf8', timeout: 120000, maxBuffer: 6_000_000 });
    writeFileSync(join(dir, task.id + '.jsonl'), result.stdout ?? '');
    assert.equal(result.status, 0, 'Incomplete trial ' + task.id);
    const reads = observedReads(result.stdout.trim().split('\n').map(JSON.parse), task.installed);
    write(join(dir, task.id + '.reads.json'), { first: reads[0] ?? null, reads });
    console.log(task.id, reads);
  });
}
