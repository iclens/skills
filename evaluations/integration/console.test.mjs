import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { versions } from '../lib/catalog.mjs';
import { fixtures, json, read, root, run, scratch } from '../lib/project.mjs';

const app = resolve(process.env.ICLENS_CONSOLE ?? join(root, '../iclens'));
const load = path => import(pathToFileURL(join(app, 'src', path)));

test('console labels, roles, Goals boundaries and linked documentation', async () => {
  assert.equal(run(app, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.console);
  const { alertName, alertTiles } = await load('places/applications/alertWords.ts');
  assert.deepEqual(Object.values(alertName).sort(), ['Crashes', 'Gets slow', 'Goes quiet', 'Requests fail',
    'Requests fail in its code', 'The website has a new error']);
  const guide = read(join(root, 'skills/iclens-alerts/SKILL.md'));
  const { parseCustraScalar } = await load('services/ic/astelon/custraScalar.ts');
  for (const [goal, value] of [['Rejected calls, %', 5], ['One slow method, ms', 2000], ['A custom counter stalled', 1]]) {
    const row = guide.split('\n').find(line => line.startsWith('| ' + goal + ' |'));
    const limit = row.match(/(?:above|below) `([\d.]+)`/)[1];
    assert.deepEqual(parseCustraScalar(limit), { decimal: value });
  }
  const options = Object.keys(alertName).map(kind => ({ kind, available: true, above: 1, windowSeconds: 300 }));
  assert.equal(alertTiles({ options }, 1).length, 6);
  for (const [kind, name] of Object.entries(alertName)) {
    assert(guide.includes('**' + name + '**'), name);
    const unavailable = options.map(o => ({ ...o, available: o.kind !== kind }));
    assert(!alertTiles({ options: unavailable }, 1).some(o => o.kind === kind));
  }
  const { ROLE_WORDS } = await load('places/astelon/team/roleWords.ts');
  assert.deepEqual(ROLE_WORDS, { readonly: 'Viewer', readwrite: 'Editor', admin: 'Admin' });
  const { agentRoleAllowsOperation: allows } = await load('services/ic/astelon/operations/targetAuthority.ts');
  for (const role of ['readonly', 'readwrite', 'admin', 'owner']) {
    assert.equal(allows(role, 'cycle_top_up'), role !== 'readonly', role);
    assert.equal(allows(role, 'code_deploy'), allows(role, 'cycle_top_up'), role);
  }
  const { freezingReserve, runwayDays } = await load('services/ic/canisterRunway.ts');
  const status = { idleCyclesBurnedPerDay: 100n, freezingThreshold: 86_400n };
  assert.equal(freezingReserve(status), undefined);
  assert.equal(freezingReserve({ ...status, reservedCycles: 120n }), 0n);
  const reserve = freezingReserve({ ...status, reservedCycles: 40n });
  assert.equal(runwayDays(50n, 100n, reserve), 0n);
  assert.equal(runwayDays(260n, 100n, reserve), 2n);
  const { readGoal, goalParams } = await load('services/frontends/site/siteItems.ts');
  for (const [steps, minutes, expected] of [[1, 15, false], [2, 1, true], [3, 45, true], [5, 1440, true], [6, 30, false], [2, 1441, false]]) {
    const params = goalParams({ steps: Array.from({ length: steps }, (_, i) => ({ event: 'ev' + i, name: 'step ' + i })), minutes });
    assert.equal(Boolean(readGoal({ name: 'Checkout', params })), expected, steps + ' steps in ' + minutes + ' minutes');
  }
  for (const [source, guide, labels] of [
    ['telemetry/frontends/site/SitePart.tsx', 'investigate-iclens-website/SKILL', ['Goals', 'Events', 'Visits', 'Speed', 'Calls', 'Errors', 'Releases', 'Tests']],
    ['canisters/CanisterDeployWorkflow.tsx', 'operate-iclens-canister/references/code-and-lifecycle', ['Put it on', 'Update it', 'Erase it and start again']],
    ['astelon/setup/LaunchPage.tsx', 'iclens-tutor/SKILL', ['Find the payment', 'Carry on']],
    ['cycles/AutoTopUpControls.tsx', 'iclens-tutor/SKILL', ['Turn on auto top-up']],
    ['astelon/operations/ManagedSnapshots.tsx', 'operate-iclens-canister/references/snapshots-and-recovery', ['Copy it into another canister', 'Check its copy', 'Go on with its copy']],
  ]) {
    const view = read(join(app, 'src/places', source));
    const text = read(join(root, 'skills', guide + '.md'));
    for (const label of labels) assert(view.includes('"' + label + '"') && text.includes('**' + label + '**'), label);
  }
  const { workspaceSections, workspacePlaces } = await import(pathToFileURL(join(app, 'scripts/astelon-navigation.mjs')));
  const connections = workspaceSections.find(s => s.id === 'data-connections');
  const menu = workspacePlaces.find(p => p.id === connections.place);
  const sender = read(join(root, 'skills/check-telemetry-sender/SKILL.md'));
  const path = menu.title + ' › ' + connections.title;
  assert(sender.includes('**' + path + '**'));
  const grant = json(join(root, 'evaluations/check-telemetry-sender.json')).output_evals.find(t => t.name === 'Unconfirmed sender permissions');
  assert(grant.expected_behaviors.some(text => text.includes(path)));
  assert(!sender.includes('Settings › Data connections'));

  const tutor = read(join(root, 'skills/iclens-tutor/SKILL.md'));
  const signIn = read(join(app, 'sites/docs/src/content/docs/start/sign-in.mdx'));
  const localRule = 'Use Local only with a replica you run yourself.';
  assert(signIn.includes(localRule) && tutor.includes(localRule));
  const links = [...tutor.matchAll(/\| \/(.*?)\/(?:#[\w-]+)? \|/g)];
  assert.equal(links.length, 11);
  const { stopWords, progressWords, approveLabel } = await load('places/applications/setupWords.ts');
  const screen = json(join(fixtures, 'resume-setup/screen.json'));
  assert.equal(screen.title, stopWords('check_installation').title);
  assert.equal(screen.performance, progressWords('Code installed · Status check pending').text);
  for (const label of [screen.title, approveLabel({ state: 'check_installation' }), ...Object.values(ROLE_WORDS)]) {
    assert(tutor.includes('**' + label + '**'), label);
  }
  for (const [, path] of links) assert(existsSync(join(app, 'sites/docs/src/content/docs', path + '.mdx')), path);
});

test('an upgrade review checks current code, snapshot headroom and ambiguous completion', async () => {
  const review = json(join(fixtures, 'canister-review/upgrade.json'));
  const { deploymentModes, installedMatchesTarget, resumeInstallUnproven } = await load('places/canisters/canisterDeployModel.ts');
  const { snapshotStorageCostPerDay } = await load('places/canisters/canisterSnapshotCostModel.ts');
  assert.equal(review.moduleSha256, review.expectedCurrentSha256);
  const target = { empty: false, canVerifySnapshot: false };
  assert(deploymentModes('upgrade', target).valid);
  assert(!deploymentModes('reinstall', target).valid);
  assert(review.estimatedSnapshotMiB > review.availableMemoryMiB);
  assert.equal(snapshotStorageCostPerDay(BigInt(review.estimatedSnapshotMiB) * 1048576n, BigInt(review.subnetNodes)), 9644062500n);
  const journal = { phase: 'installing', baselineCanisterVersion: '10',
    baselineModuleHash: review.moduleSha256, targetModuleHash: review.candidateSha256 };
  assert(!installedMatchesTarget(journal, review.moduleSha256));
  assert(installedMatchesTarget(journal, review.candidateSha256));
  assert(resumeInstallUnproven({ ...journal, baselineModuleHash: review.candidateSha256 }));
});

test('local connection, alert, invitation, snapshot and deploy review models', () => {
  const suites = ['alertWords', 'connectionsModel', 'canisterDeployModel', 'canisterSnapshotCostModel', 'astelonInviteLinks', 'setupWords', 'canisterMoveModel'];
  const result = run(app, process.execPath, ['--test', '--test-reporter=tap', ...suites.map(f => 'tests/places/' + f + '.test.ts')], {
    env: { PATH: process.env.PATH },
  });
  assert.match(result.stdout, /# tests [1-9]/);
  assert.equal(result.status, 0, result.stderr + result.stdout);
});

// The service imports a generated vendor path. Assemble that path in the
// disposable copy so a console checkout needs no source fetch or edits.
test('console fixtures verify website reports, funding, roles, deployment and snapshot recovery', () => scratch(null, dir => {
  const rum = resolve(process.env.ICLENS_RUVITRA ?? join(app, '../ruvitra'));
  assert.equal(run(rum, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.ruvitra);
  const suites = [
    'applicationAlerts', 'siteSettings', 'siteFeatures', 'siteIssue', 'sitePages', 'siteProblems',
    'workspaceBackup', 'localModeConnection',
    'canisterStatusAccessClassification', 'astelonRoleAuthority', 'deployWasm', 'reviewedStoppedDeployment',
    'directStagingRecovery', 'astelonManagedCode', 'astelonOperationReconciliation',
    'astelonSnapshotRecovery', 'astelonSnapshotTransfer', 'snapshotTransferCycles',
  ].map(name => 'tests/services/' + name + '.test.ts');
  suites.push('tests/places/automaticFundingModel.test.ts');
  for (const path of ['src', 'contracts', 'public/_headers', 'demo/fixture', 'demo/runtime', 'demo/story', 'package.json', 'tests/support/certifiedReject.ts', ...suites]) cpSync(join(app, path), join(dir, path), { recursive: true });
  mkdirSync(join(dir, '.engine-source'));
  symlinkSync(rum, join(dir, '.engine-source/ruvitra'));
  for (const name of ['node_modules', 'vendor']) symlinkSync(join(app, name), join(dir, name));
  const result = run(dir, process.execPath, ['--test', ...suites], { env: { PATH: process.env.PATH, NODE_ENV: 'test' } });
  assert.equal(result.status, 0, result.stderr + result.stdout);
}));
