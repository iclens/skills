import assert from 'node:assert/strict';
import { cpSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { parse } from 'yaml';
import { ecosystem, versions } from '../lib/catalog.mjs';
import { read, root, run, scratch, snapshot } from '../lib/project.mjs';
import { schedule } from '../lib/schedule.mjs';

test('ICP comparison folders are pinned and controls differ by just the candidate', () => {
  const upstream = process.env.ICLENS_DIRECTORY;
  assert(upstream, 'Set ICLENS_DIRECTORY to an offline dfinity/icskills checkout');
  assert.equal(run(upstream, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.icSkills);
  const neighbors = new Set(ecosystem.flatMap(e => e.neighbors));
  for (const name of neighbors) {
    const path = 'skills/' + name;
    assert.equal(run(upstream, 'git', ['status', '--porcelain', '--', path]).stdout, '', path);
    assert.equal(parse(read(join(upstream, path, 'SKILL.md')).split('---\n')[1]).name, name);
  }
  for (const trial of schedule('ecosystem', { once: true })) scratch(null, dir => {
    for (const name of trial.installed) {
      const from = join(neighbors.has(name) ? upstream : root, 'skills', name);
      const target = join(dir, name);
      cpSync(from, target, { recursive: true });
      assert.deepEqual(snapshot(target), snapshot(from));
    }
    const installed = readdirSync(dir).sort();
    assert.deepEqual(installed, [...trial.installed].sort());
    assert.equal(installed.filter(name => !neighbors.has(name)).length, trial.arm === 'control' ? 0 : 1);
  });
});
