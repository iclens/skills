import assert from 'node:assert/strict';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { versions } from '../lib/catalog.mjs';
import { inventory } from '../lib/inventory.mjs';
import { queryStates } from '../contracts/claims.mjs';
import { cli, json, offlineCargo, read, root, run, scratch } from '../lib/project.mjs';

test('the query scenarios cover every state in the pinned CLI', () => {
  const sdk = process.env.ICLENS_SDK;
  assert(sdk);
  assert.equal(run(sdk, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.sdk);
  const rust = read(join(sdk, 'crates/iclens-cli/src/query.rs'));
  const body = rust.split('enum State {')[1].split('\n}')[0];
  const states = [...body.matchAll(/^\s*([A-Z]\w+),/gm)]
    .map(([, s]) => s.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase());
  assert.deepEqual(states.sort(), queryStates);
});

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
  const { POCKET_IC_BIN, ICLENS_SDK, ICLENS_REPORT_RUN, REPOS, NODE_PATH, PATH } = process.env;
  assert(POCKET_IC_BIN && ICLENS_SDK && REPOS && ICLENS_REPORT_RUN,
    'See evaluations/README.md for the PocketIC prerequisites');
  const server = resolve(POCKET_IC_BIN);
  assert(run(dir, server, ['--version']).stdout.includes('pocket-ic-server ' + versions.toolchain.pocketic));
  assert.equal(run(ICLENS_SDK, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.sdk);
  assert(NODE_PATH, 'Set NODE_PATH to the directory containing @dfinity/pic');
  assert.equal(json(join(NODE_PATH, '@dfinity/pic/package.json')).version, versions.toolchain.pic);
  const driver = resolve(ICLENS_SDK, 'tools/report/verify.cjs');
  const result = run(dir, process.execPath, [driver], {
    timeout: 240_000, env: {
      ...offlineCargo, PATH: dirname(cli) + ':' + PATH, HOME: dir, TMPDIR: dir,
      ICP_HOME: join(dir, 'icp'), ICP_TELEMETRY_DISABLED: '1', NODE_PATH, POCKET_IC_BIN: server,
      ICLENS_STRICT_READS: String(strict), STRICT: String(strict), ICLENS_REPORT_CLI: cli,
      ROOT: join(root, 'node_modules/@iclens/cli/sdk'), REPOS: resolve(REPOS),
      BIN: resolve(ICLENS_REPORT_RUN, 'out'), HOST: resolve(ICLENS_REPORT_RUN, 'full'),
    },
  });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  for (const phase of ['before', 'fresh', 'stale']) assert(result.stdout.includes('verify ' + phase + ' PASS'));
  assert.match(result.stdout, /query linked each request to its sender and log PASS/);
}));
