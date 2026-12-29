import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { cli, json, run, scratch, write } from '../lib/project.mjs';
import { stores } from './store.mjs';

test('source-only success cannot clear a conflicting engine placement', () => scratch('two-canisters-preview', dir => {
  const members = json(join(dir, '.icp/data/mappings/production.ids.json'));
  const subnet = stores.logs;
  const placement = {
    schema: 1, environment: 'production', network: 'ic',
    subnets: { [subnet]: 'Application', [stores.metrics]: 'CloudEngine' },
    targets: {}, observed: {},
  };
  for (const [name, canister_id] of Object.entries(members)) {
    placement.targets[name] = { canister_id, subnet, peers: {} };
    placement.observed[name] = { canister_id, subnet };
  }
  function engine(command, expected) {
    const options = command === 'check' ? [] : ['--environment', 'production', '--network', 'ic', '--placement', 'placement.json'];
    const r = run(dir, cli, ['engine', command, ...options, '--json']);
    assert.equal(r.status, expected, r.stderr + r.stdout);
    return JSON.parse(r.stdout);
  }
  assert.equal(engine('check', 0).status, 'clear');
  placement.targets.orders.subnet = stores.metrics;
  write(join(dir, 'placement.json'), placement);
  assert.equal(engine('preflight', 3).status, 'blocked');
  placement.targets.orders.subnet = subnet;
  write(join(dir, 'placement.json'), placement);
  assert.equal(engine('preflight', 0).status, 'clear');
}));
