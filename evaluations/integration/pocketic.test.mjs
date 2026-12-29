import assert from 'node:assert/strict';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { versions } from '../lib/catalog.mjs';
import { inventory } from '../lib/inventory.mjs';
import { cli, json, read, root, run, scratch } from '../lib/project.mjs';

test('published icp subcommands and options match the pinned tool', () => scratch(null, dir => {
  assert.equal(run(dir, 'icp', ['--version']).stdout.trim(), 'icp ' + versions.toolchain.icp);
  for (const skill of inventory().skills) for (const file of Object.keys(skill.files)) {
    const source = read(join(root, 'skills', skill.name, file));
    for (const [line, command, args] of source.matchAll(/(?:^|`)icp ((?:canister )?[\w-]+)([^`\n]*)/gm)) {
      const help = run(dir, 'icp', [...command.split(' '), '--help'], { env: {
        PATH: process.env.PATH, HOME: dir, ICP_TELEMETRY_DISABLED: '1',
      } });
      assert.equal(help.status, 0, line);
      for (const [flag] of args.matchAll(/(?<=\s)--?[a-z][\w-]*/g)) assert(help.stdout.includes(flag), line);
    }
  }
}));

for (const strict of [false, true]) test('PocketIC verify and query · strict=' + strict, () => scratch(null, dir => {
  const { POCKET_IC_BIN, ICLENS_SDK, MOC, NODE_PATH, PATH } = process.env;
  assert(POCKET_IC_BIN && ICLENS_SDK && MOC, 'See evaluations/README.md for the PocketIC prerequisites');
  const server = resolve(POCKET_IC_BIN);
  assert(run(dir, server, ['--version']).stdout.includes('pocket-ic-server ' + versions.toolchain.pocketic));
  assert.equal(run(ICLENS_SDK, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.sdk);
  assert(NODE_PATH, 'Set NODE_PATH to the directory containing @dfinity/pic');
  assert.equal(json(join(NODE_PATH, '@dfinity/pic/package.json')).version, versions.toolchain.pic);
  const driver = resolve(ICLENS_SDK, 'tools/verify/pocketic.cjs');
  const result = run(dir, process.execPath, [driver], {
    timeout: 240_000, env: {
      PATH: dirname(cli) + ':' + PATH, HOME: dir, ICP_HOME: join(dir, 'icp'), ICP_TELEMETRY_DISABLED: '1',
      ICLENS_STRICT_READS: String(strict), MOC, NODE_PATH, POCKET_IC_BIN: server,
    },
  });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.match(result.stdout, /query followed a slow request to its log lines/);
}));
