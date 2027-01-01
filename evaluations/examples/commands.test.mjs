import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { inventory } from '../lib/inventory.mjs';
import { cli, packages, read, root, run, scratch, snapshot } from '../lib/project.mjs';

test('examples refuse implicit npm installs and address an explicit network by principal', () => {
  const connect = read(join(root, 'skills/connect-iclens-application/SKILL.md'));
  assert(connect.includes('`npm install --save-dev --save-exact @iclens/cli@' + packages['@iclens/cli'] + '`'));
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
  const sourceHelp = help(['setup']);
  assert.equal(sourceHelp, read(join(root, 'evaluations/contracts/source-setup-help.txt')));
  assert.equal(help(['verify']), sourceHelp);
  const before = snapshot(dir);
  const invalid = run(dir, cli, ['unknown', 'ic1_private', '--yes', '--json'], { env: { HOME: dir, PATH: '' } });
  assert.equal(invalid.status, 1);
  const result = JSON.parse(invalid.stdout);
  assert.equal(result.ok, false);
  assert.match(result.reasons[0].message, /invalid command/);
  assert.doesNotMatch(invalid.stdout + invalid.stderr, /ic1_private/);
  assert.deepEqual(snapshot(dir), before);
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
        if (!match || ['--version','--help'].includes(match[1])) continue;
        const [, command, options] = match;
        if (['setup', 'remove', 'check', 'verify'].includes(command)) {
          const syntax = sourceHelp.split('\n').find(s => s.startsWith('iclens ' + command + ' '));
          assert(syntax, line);
          for (const [option] of options.split(' -- ')[0].matchAll(/--[\w-]+/g)) assert(option === '--json' ? top.includes(option) : syntax.includes(option), line);
          continue;
        }
        assert(top.includes(command), line);
        const usage = command === 'query' ? query : command === 'engine' ? engine : top;
        for (const [option] of options.split(' -- ')[0].matchAll(/--[\w-]+/g)) assert(usage.includes(option), line);
      }
    }
  }
}));
