import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { cli, json, offlineCargo, read, run, scratch, write } from '../lib/project.mjs';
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
    const r = run(dir, cli, ['engine', command, ...options, '--json'], { env: { ...offlineCargo, HOME: dir } });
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
  const source = join(dir, 'orders/src/lib.rs');
  writeFileSync(source, read(source) + '\nasync fn lookup() { ic_cdk::call::Call::bounded_wait(find_peer(), "read").await; }');
  const orders = engine('preflight', 3).targets.find(t => t.name === 'orders');
  assert.equal(orders.findings[0].code, 'dynamic_peer');
}));

test('external Motoko packages remain open without an approval ID', () => scratch('declined-payment', dir => {
  const main = join(dir, 'main.mo');
  writeFileSync(main, 'import Map "mo:map/Map";\n' + read(main));
  const result = run(dir, cli, ['engine', 'check', '--json'], { env: { ...offlineCargo, HOME: dir } });
  assert.equal(result.status, 2, result.stderr);
  const finding = JSON.parse(result.stdout).targets[0].findings.find(f => f.code === 'unsupported');
  assert.match(finding.reason, /external Motoko package/);
  assert(!finding.review_id && !finding.read_id);
}));

test('custom Rust replies block instrumentation even with an exclusion', () => scratch('two-canisters-preview', dir => {
  const source = join(dir, 'orders/src/lib.rs');
  writeFileSync(source, read(source).replace('ic_cdk::update', 'ic_cdk::update(manual_reply = true)'));
  write(join(dir, 'iclens.yaml'), {
    schema: 1, destination: stores.metrics, signals: ['metrics'], flush_seconds: 15, min_severity: 9,
    canisters: [{ name: 'orders', language: 'rust', project: 'orders', entry: 'src/lib.rs',
      package: 'orders', exclude: ['place_order'] }],
  });
  const r = run(dir, cli, ['check', '--write', '--json'], { env: { ...offlineCargo, HOME: dir } });
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout + r.stderr, /manual instrumentation adapter/);
}));

function project(check) {
  scratch('engine-route', dir => {
    const path = join(dir, 'placement.json');
    const placement = json(path);
    function engine(status, ...args) {
      write(path, placement);
      const r = run(dir, cli, ['engine', ...args, '--json', '--network', 'pocketic', '--environment', 'staging',
        '--placement', 'placement.json'], { env: { PATH: '', HOME: dir } });
      assert.equal(r.status, status, r.stderr + r.stdout);
      if (status === 1) return r.stderr;
      return JSON.parse(r.stdout);
    }
    const file = join(dir, 'api.mo');
    const source = read(file);
    check(placement, engine, call => writeFileSync(file, source.replace('await inventory.available()', call)));
    assert(!existsSync(join(dir, '.iclens')));
  });
}

test('stationary callers, external peers, environment and target are never inferred', () => project((p, engine) => {
  const { api, stock } = p.targets;
  delete p.targets.api;
  assert.match(engine(1, 'preflight'), /including stationary callers/);
  p.targets.api = api;
  p.network = 'ic';
  assert.match(engine(1, 'preflight'), /placement does not match --network/);
  p.network = 'pocketic';
  p.environment = 'prod';
  assert.match(engine(1, 'plan'), /placement does not match --environment/);
  p.environment = 'staging';
  assert.match(engine(1, 'build', 'other'), /unknown engine build target other/);
  delete api.peers.inventory;
  assert.equal(engine(3, 'preflight').targets[0].findings[0].code, 'unknown_peer');
  p.observed.external = { subnet: stock.subnet, canister_id: stores.traces };
  api.peers.inventory = 'external';
  assert.equal(engine(3, 'preflight').targets[0].findings[0].callee, 'external');
}));

test('restricted payments and ambiguous outcomes stay distinct from candidate reads', () => project((p, engine, set) => {
  const { api, stock } = p.targets;
  const place = (from, to) => {
    api.subnet = p.observed.api.subnet = from;
    stock.subnet = p.observed.stock.subnet = to;
  };
  const ordinary = api.subnet, cloud = stock.subnet;
  for (const [from, to] of [[ordinary, cloud], [cloud, ordinary], [cloud, cloud]]) {
    place(from, to);
    for (const amount of ['1', 'amount']) {
      set(`await (with cycles = ${amount}; timeout = 15) inventory.available()`);
      assert.equal(engine(3, 'plan').targets[0].findings[0].code, 'cycles');
    }
    set('await (with cycles = 0; timeout = 15) inventory.available()');
    if (from === to) engine(0, 'preflight');
    else {
      const [f] = engine(2, 'preflight').targets[0].findings;
      assert.equal(f.code, 'unknown_outcome');
      assert(f.review_id && !f.transformation);
      p.reviewed_unknown = [f.review_id];
      engine(0, 'preflight');
      p.reviewed_unknown = [];
    }
  }
  place(ordinary, ordinary);
  set('await (with cycles = 1) inventory.available()');
  engine(0, 'preflight');
  place(ordinary, cloud);
  set('await inventory.transfer()');
  assert(!engine(3, 'plan').targets[0].findings[0].transformation);
}));

test('only the exact read proposal clears the plan and stale reviews publish nothing', () => project((p, engine, set) => {
  const draft = engine(2, 'plan');
  const [f] = draft.targets[0].findings;
  assert.equal(f.code, 'review_read');
  assert.equal(f.call.method, 'available');
  assert.equal(f.transformation.timeout_seconds, 15);
  p.reviewed_reads = [f.transformation.read_id];
  assert.equal(engine(0, 'plan').digest, draft.digest);
  assert.equal(engine(3, 'preflight').targets[0].findings[0].code, 'wait');
  p.read_timeout_seconds = 20;
  assert.match(engine(1, 'plan'), /stale/);
  p.reviewed_reads = [];
  assert.match(engine(1, 'build', 'api', '--expect-digest', draft.digest), /inputs have changed/);
  p.read_timeout_seconds = 15;
  p.reviewed_reads = [f.transformation.read_id];
  set('await (with cycles = 0) inventory.available()');
  assert.match(engine(1, 'plan'), /stale/);
}));
