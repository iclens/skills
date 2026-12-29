// Run from a trusted checkout. All package, marketplace and agent settings stay in scratch.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { active, versions } from './lib/catalog.mjs';
import { json, root, run, scratch, snapshot } from './lib/project.mjs';

const names = active.map(s => s.name).sort();
const copiesOnly = process.argv[2] === '--copies-only';
const expected = name => snapshot(join(root, 'skills', name));
const pins = versions.release;

scratch(null, dir => {
  const bundle = join(dir, 'bundle');
  const env = {
    PATH: process.env.PATH, HOME: dir, CLAUDE_CONFIG_DIR: join(dir, 'config'),
    DISABLE_TELEMETRY: '1', DO_NOT_TRACK: '1', CI: '1',
  };
  function invoke(cwd, name, ...args) {
    const r = run(cwd, name, args, { env });
    assert.equal(r.status, 0, name + ' ' + args[0] + '\n' + r.stderr + r.stdout);
    return r.stdout.trim();
  }
  assert.equal(invoke(dir, 'skills', '--version'), pins.skills);
  for (const path of ['skills', '.claude-plugin', 'README.md', 'LICENSE']) {
    cpSync(join(root, path), join(bundle, path), { recursive: true });
  }
  function verify(folder, selected) {
    assert.deepEqual(readdirSync(folder).sort(), selected);
    for (const name of selected) assert.deepEqual(snapshot(join(folder, name)), expected(name), name);
  }
  for (const name of ['all', ...names]) {
    const project = join(dir, name);
    mkdirSync(project);
    invoke(project, 'skills', 'add', name === 'all' ? bundle : join(bundle, 'skills', name),
      '--skill', '*', '--agent', 'claude-code', '--copy', '--yes');
    verify(join(project, '.claude/skills'), name === 'all' ? names : [name]);
    if (name === 'all') {
      invoke(project, 'skills', 'add', bundle, '--skill', '*', '--agent', 'codex', '--copy', '--yes');
      verify(join(project, '.agents/skills'), names);
    }
  }
  if (copiesOnly) {
    console.log('Verified', names.length, 'single installs and both project bundles');
    return;
  }
  assert.equal(invoke(dir, 'claude', '--version').split(' ')[0], pins.claude);
  assert.equal(invoke(dir, 'skill-validator', '--version'), 'skill-validator version v' + pins.validator);
  invoke(bundle, 'skill-validator', 'check', 'skills', '--strict', '--skip', 'links');
  const plugin = json(join(bundle, '.claude-plugin/plugin.json'));
  const check = JSON.parse(invoke(dir, 'claude', 'plugin', 'validate', bundle, '--strict', '--json'));
  assert.deepEqual(check.provides.skills.sort(), names.map(name => 'iclens:' + name));
  invoke(dir, 'claude', 'plugin', 'marketplace', 'add', bundle);
  invoke(dir, 'claude', 'plugin', 'install', 'iclens@iclens');
  const plugins = JSON.parse(invoke(dir, 'claude', 'plugin', 'list', '--json'));
  const installed = plugins.find(p => p.id === 'iclens@iclens');
  assert(installed?.enabled && installed.version === plugin.version);
  verify(join(installed.readFromFolder ?? installed.installPath, 'skills'), names);
  console.log('Verified', names.length, 'single installs, the complete bundle and iclens@iclens', plugin.version);
});
