import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { inventory } from '../lib/inventory.mjs';
import { cli, read, root, run, scratch, snapshot } from '../lib/project.mjs';

test('examples refuse implicit npm installs and address an explicit network by principal', () => {
  const sources = ['README.md', ...inventory().skills.flatMap(s =>
    Object.keys(s.files).map(file => join('skills', s.name, file)))];
  for (const file of sources) {
    const source = read(join(root, file));
    assert.doesNotMatch(source, /\bnpm exec (?!--no\b)[^\n`]*\biclens(?:-rum)?\b/, file);
    assert.doesNotMatch(source, /^npm exec .*<[\w-]+>/m, file);
    assert.doesNotMatch(source, /\bicp canister \S+ NAME .*?(?:-n|--network)\s/, file);
  }
});

// Never pass a documented command to a shell for execution. Syntax only.
test('shell examples parse and icLens options appear in the pinned CLI help', () => scratch(null, dir => {
  const help = command => {
    const r = run(dir, cli, [...command, '--help'], { env: { HOME: dir, PATH: '' } });
    return r.stdout + r.stderr;
  };
  const catalog = run(dir, process.execPath, [join(root, 'node_modules/@iclens/rum/dist/cli.js'), 'catalog', '--help']);
  assert.equal(catalog.status, 0);
  const top = help([]);
  // The released CLI remains the authority for all existing build examples.
  // Check new source commands against the reviewed prerelease help, and
  // compare the actual SDK build when testing the two projects together.
  const sourceHelp = read(join(root, 'evaluations/contracts/source-setup-help.txt'));
  if (process.env.ICLENS_SOURCE_CLI) {
    const invoke = args => run(dir, process.env.ICLENS_SOURCE_CLI, args, { env: { HOME: dir, PATH: '' } });
    const before = snapshot(dir);
    const actual = invoke(['setup', '--help']);
    assert.equal(actual.status, 0);
    assert.equal(actual.stdout, sourceHelp);
    const retired = invoke(['connect', 'ic1_private', '--yes', '--json']);
    assert.equal(retired.status, 1);
    const result = JSON.parse(retired.stdout);
    assert.equal(result.ok, false);
    assert.match(result.reasons[0].message, /setup CODE --preview/);
    assert.doesNotMatch(retired.stdout + retired.stderr, /ic1_private/);
    assert.deepEqual(snapshot(dir), before);
  }
  const query = help(['query']);
  const engine = help(['engine']);
  for (const skill of inventory().skills) {
    for (const entry of skill.examples) {
      if (!['command', 'inline'].includes(entry.mode)) continue;
      const source = entry.command ?? read(join(root, 'skills', skill.name, entry.file))
        .split('\n').slice(entry.line).join('\n').split('```')[0];
      const input = source.replace(/<[\w-]+>/g, 'placeholder');
      const result = run(dir, '/bin/bash', ['--noprofile', '--norc', '-n'], { input, env: {} });
      assert.equal(result.status, 0, skill.id + ' ' + entry.line + ' ' + result.stderr);
      for (const line of input.replaceAll('\\\n', ' ').split('\n')) {
        const rum = /^npm exec --no -- iclens-rum ([\w-]+ [\w-]+)(.*)/.exec(line);
        if (rum) {
          const usage = catalog.stdout.split('\n').find(row => row.includes('iclens-rum ' + rum[1] + ' '));
          assert(usage, line);
          for (const [option] of rum[2].matchAll(/--[\w-]+/g)) assert(usage.includes(option), line);
        }
        const match = /^(?:npm exec (?:--no )?-- )?iclens ([\w-]+)(.*)/.exec(line);
        if (!match || match[1] === '--version') continue;
        const [, command, options] = match;
        if (command === 'setup' || command === 'remove' || (command === 'check' && options.includes('--wasm')) || (command === 'verify' && options.includes('--timeout'))) {
          const syntax = sourceHelp.split(/\n| \| (?=verify |remove )/).find(s => s.startsWith('iclens ' + command + ' ') || s.startsWith(command + ' '));
          assert(syntax, line);
          for (const [option] of options.split(' -- ')[0].matchAll(/--[\w-]+/g)) assert(syntax.includes(option), line);
          continue;
        }
        assert(top.includes(command), line);
        const usage = command === 'query' ? query : command === 'engine' ? engine : top;
        for (const [option] of options.split(' -- ')[0].matchAll(/--[\w-]+/g)) assert(usage.includes(option), line);
      }
    }
  }
}));
