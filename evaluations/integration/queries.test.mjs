import assert from 'node:assert/strict';
import { withCanister } from './local-canister.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { versions } from '../lib/catalog.mjs';
import { blocks } from '../lib/examples.mjs';
import { read, root, run, scratch, write } from '../lib/project.mjs';
import { stores } from '../contracts/store.mjs';

test('Astelon accepts bounded read-only queries and rejects incomplete or mutating inputs', async () => {
  const { ICLENS_ASTELON, MOPS_PACKAGES, MOC } = process.env;
  assert(ICLENS_ASTELON && MOPS_PACKAGES && MOC, 'Set ICLENS_ASTELON, MOPS_PACKAGES and MOC');
  const dir = join(ICLENS_ASTELON, 'canisters/astelon');
  assert.equal(run(dir, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.astelon);
  assert(run(dir, MOC, ['--version']).stdout.includes('compiler ' + versions.toolchain.moc));
  const dependencies = ['core@2.6.2', 'caffeineai-oql@0.6.2', 'base@0.14.9', 'xtended-numbers@0.3.1',
    'json@1.4.0', 'sha2@0.2.5'].flatMap(pkg => ['--package', pkg.split('@')[0], join(MOPS_PACKAGES, pkg, 'src')]);
  for (const pkg of ['metra', 'custra', 'veyra']) dependencies.push('--package', pkg, '../../vendor/' + pkg + '/packages/' + pkg + '/src');
  dependencies.push('--package', 'iclens-core', '../../vendor/iclens-core/src');
  for (const suite of ['OqlReadOnly', 'OqlOperationalRows']) {
    const result = run(dir, MOC, ['-r', ...dependencies, 'test/' + suite + '.test.mo']);
    assert.equal(result.status, 0, result.stderr.slice(-2000));
  }
  const bytes = scratch(null, tmp => {
    const skill = read(join(root, 'skills/investigate-with-astelon/SKILL.md'));
    const entities = [...skill.matchAll(/^\| `(\w+)` \| ([\w, ]+) \|/gm)];
    assert.equal(entities.length, 8);
    const [workspace, fleet, alerts, sample] = blocks('investigate-with-astelon', 'json');
    const quote = text => JSON.stringify(text.replaceAll(/\n\s*/g, ''));
    const page = (limit, offset = 0) => quote(JSON.stringify({ start: 'canister', limit, offset }));
    const maxSpan = 30 * 86400_000_000_000;
    const range = (count, span = maxSpan, exclusive = false) => {
      const query = JSON.parse(sample);
      const values = Array.from({ length: count }, (_, i) => 'm' + i);
      query.where.and[0] = { in: { field: 'expression', value: values } };
      query.where.and[2].ge.value = 1;
      query.where.and[3] = { [exclusive ? 'lt' : 'le']: { field: 'observed_at_nanos', value: 1 + span } };
      query.select = entities.find(([, name]) => name === query.start)[2].split(', ');
      return quote(JSON.stringify(query));
    };

    // Empty registry. A valid metric scope reaches target validation without a live store.
    writeFileSync(join(tmp, 'scope.mo'), `
      import Q "mo:astelon/lib/oql/ReadOnly";
      import Ops "mo:astelon/lib/oql/OperationalRows";
      import M "mo:metra";
      import Array "mo:core/Array";
      import Runtime "mo:core/Runtime";
      persistent actor {
        transient let state = M.initializeWith({ M.receiverConfig() with seed = ?("local-astelon-scope-fixture-0001" : Blob) });
        transient let readers : Ops.Readers = {
          agent_id = func() = Runtime.trap("agent"); registry = func() = [];
          metra = func() = ?state; read_host = func() = Runtime.trap("store");
          timeline = func(_, _, _, _, _) = Runtime.trap("timeline");
          custra_instances = func() = Runtime.trap("instances");
        };
        func read(q : Text) : Q.Outcome {
          Q.execute(q, func(parsed) {
            if (parsed.start == "metra_sample") return Ops.read(parsed, "test", 1766534400000000000, readers);
            if (parsed.start == "custra_rule") return #ok([
              [("id", #text("1")), ("enabled", #bool(true)), ("condition", #text("record"))],
              [("id", #text("2")), ("enabled", #bool(false)), ("condition", #text("#above"))]
            ]);
            if (parsed.start != "canister") return #ok([[("id", #text("test"))]]);
            #ok(Array.repeat<Q.Row>([("name", #text("shop")), ("tags", #text("prod")), ("archived", #bool(false))], 101))
          })
        };
        func page(q : Text, size : Nat, more : Bool) {
          switch (read(q)) {
            case (#ok(p)) { assert p.rows.size() == size; assert p.hasMore == more };
            case (#err(e)) Runtime.trap(e);
          }
        };
        func refused(q : Text, reason : Text) {
          switch (read(q)) { case (#err(e)) { if (e != reason) Runtime.trap(e) }; case _ assert false }
        };
        ${entities.map(([, start, fields]) => {
          const query = quote(JSON.stringify({ start, select: fields.split(', '), limit: 1 }));
          return start === 'metra_sample' ? '' : `page(${query}, 1, ${start === 'canister' || start === 'custra_rule'});`;
        }).join('\n')}
        page(${quote(workspace)}, 1, false);
        page(${quote(fleet)}, 100, true);
        page(${quote(alerts)}, 1, false);
        page(${page(100, 100)}, 1, false);
        refused(${page(101)}, "limit cannot exceed 100");
        transient let absent = "canister_id contains an inactive or target outside your Astelon";
        refused(${quote(sample)}, absent);
        refused(${range(6)}, absent);
        refused(${range(7)}, "metra_sample supports at most six expressions");
        refused(${range(6, maxSpan + 1)}, "metra_sample range cannot exceed 30 days");
        refused(${range(6, maxSpan, true)}, absent);
        refused(${range(1, 1)}, absent);
        refused(${range(1, 0)}, "metra_sample time bounds must be positive and ordered");
      };
    `);
    const wasm = join(tmp, 'scope.wasm');
    const result = run(dir, MOC, ['-o', wasm, ...dependencies, '--package', 'astelon', dir, join(tmp, 'scope.mo')]);
    assert.equal(result.status, 0, result.stderr.slice(-1800));
    return readFileSync(wasm);
  });
  // The initializer traps if a query or refusal differs from the contract.
  await withCanister(bytes);
});

function expressions(id) {
  const rule = blocks('iclens-alerts', 'candid')[0].replaceAll(/<(?:canister-)?id>/g, id);
  const expression = JSON.parse(rule.match(/native_query = (".*");/)[1]);
  const queries = blocks('iclens-grafana-and-prometheus', 'promql')[0]
    .replaceAll('<id>', id).replace(/^#.*$/gm, '').trim().split(/\n\s*\n/);
  assert.equal(queries.length, 4);
  return { rule, expression, queries };
}

test('Metra evaluates each documented query and rejects a malformed selector', () => scratch(null, dir => {
  const { ICLENS_METRA, MOC, MOPS_PACKAGES, WASMTIME } = process.env;
  assert(ICLENS_METRA && MOC && MOPS_PACKAGES && WASMTIME, 'Set ICLENS_METRA, MOC, MOPS_PACKAGES and WASMTIME');
  assert(run(dir, WASMTIME, ['--version']).stdout.startsWith('wasmtime ' + versions.toolchain.wasmtime + ' '));
  assert.equal(run(ICLENS_METRA, 'git', ['rev-parse', 'HEAD']).stdout.trim(), versions.metra);
  const { expression, queries } = expressions(stores.metrics);
  const operators = ['fixture_depth offset 90s', 'irate(fixture_total[5m])', 'idelta(fixture_depth[5m])',
    'max_over_time(fixture_depth[5m:1m])', 'fixture_depth + ignoring(unused) fixture_depth'];
  const source = `
    import M "mo:fixture/src/lib";
    import Seeds "mo:fixture/test/EngineSeeds";
    import Host "mo:fixture/test/ReadAuthorityFixture";
    import Counter "mo:fixture/test/EngineFixtures";
    import Runtime "mo:core/Runtime";
    let state = Seeds.operational().state;
    let limits = M.Query.defaultLimits();
    let index = switch (M.Query.currentIndex(state, limits)) {
      case (#ok(v)) v;
      case (_) Runtime.trap("seed index");
    };
    let context = M.Query.defaultAcceptedReadContext(#prometheusV1, #hostReplicated, Counter.idleCounter(), Host.host());
    func accepted(q : Text) : Bool {
      switch (M.PromQL.instant(state, index, {
        expression = { text = q; bindings = [] };
        timeUnixNano = 360_000_000_000;
        lookbackNanos = 300_000_000_000;
      }, context, M.PromQL.defaultLimits())) {
        case (#ok(_)) true;
        case (#err(_)) false;
      }
    };
    for (q in ${JSON.stringify([expression, ...queries, ...operators])}.values()) {
      if (not accepted(q)) Runtime.trap(q);
    };
    assert not accepted("count(metric{)");
    assert not accepted("rate(fixture_total[4m0s])");
  `;
  writeFileSync(join(dir, 'queries.mo'), source);
  const result = run(dir, MOC, ['-wasi-system-api', '-o', 'queries.wasm', '--package', 'core', join(MOPS_PACKAGES, 'core@2.6.2/src'),
    '--package', 'sha2', join(MOPS_PACKAGES, 'sha2@0.2.5/src'),
    '--package', 'iclens-core', join(ICLENS_METRA, '.cache/dependencies/iclens-core/src'),
    '--package', 'fixture', join(ICLENS_METRA, 'packages/metra'), 'queries.mo']);
  assert.equal(result.status, 0, result.stderr.slice(-1400));
  const checked = run(dir, WASMTIME, ['queries.wasm']);
  assert.equal(checked.status, 0, checked.stderr + checked.stdout);
}));

test('the Candid rule and dashboard queries distinguish ratios, percent, units and missing data', () => scratch(null, dir => {
  const { DIDC, PROMTOOL } = process.env;
  assert(DIDC && PROMTOOL, 'Set DIDC and PROMTOOL');
  assert.equal(run(dir, DIDC, ['--version']).stdout.trim(), 'didc ' + versions.toolchain.didc);
  assert(run(dir, PROMTOOL, ['--version']).stdout.includes('version ' + versions.toolchain.promtool + ' '));
  const id = stores.metrics;
  const { rule, expression, queries } = expressions(id);
  const encoded = run(dir, DIDC, ['encode', '(' + rule + ')']);
  assert.equal(encoded.status, 0, encoded.stderr);
  assert.match(encoded.stdout, /^4449444c/);
  assert.match(rule, /comparator = variant \{ above \}/);
  const threshold = Number(rule.match(/threshold = (\d+) : nat/)[1]);
  const [ratio, latency, days, cycles] = queries;
  const target = `canister_id="${id}"`;
  const protectedId = 'metra_protected_ic_' + target;
  const labels = protectedId + ',rpc_method="pay"';
  const series = 'rpc_server_call_duration_seconds_count';
  const check = (expr, value, keys = '') => ({ expr, eval_time: '10m',
    exp_samples: value === undefined ? [] : [{ labels: '{' + keys + '}', value }] });
  const grouped = keys => `sum by (${keys}) (increase(${series}{${target},error_type!=""}[5m]))`;
  const scenario = {
    interval: '1m',
    input_series: [
      { series: `${series}{${target},${labels}}`, values: '_ _ _ _ 0+90x6' },
      { series: `${series}{${target},${labels},error_type="rejected"}`, values: '_ _ _ _ 0+10x6' },
      { series: `rpc_server_call_duration_seconds_bucket{${labels},le="1"}`, values: '0+100x10' },
      { series: `rpc_server_call_duration_seconds_bucket{${labels},le="+Inf"}`, values: '0+100x10' },
      { series: `iclens_canister_estimated_freeze_seconds{${target},source="monitor"}`, values: '172800+0x10' },
    ],
    promql_expr_test: [check(grouped('canister_id, rpc_method'), 50, target + ',rpc_method="pay"'),
      check(grouped('rpc_method'), 50, 'rpc_method="pay"'), check(ratio, 0.1, labels), check(expression, 10, target), check(days, 2, target + ',source="monitor"'),
      check(expression.replaceAll(id, 'absent')), check(latency, 0.95, 'rpc_method="pay"'),
      check(latency.replace('metra_protected_ic_canister_id', 'canister_id')), check(cycles)],
    alert_rule_test: ['9m', '10m', '16m'].map(time => ({ eval_time: time, alertname: 'Checkout',
      exp_alerts: time === '10m' ? [{ exp_labels: { canister_id: id } }] : [] })),
  };
  write(join(dir, 'alerts.yml'), { groups: [{ name: 'checkout', rules: [
    { alert: 'Checkout', expr: '(' + expression + ') > ' + threshold, for: '5m' },
  ] }] });
  const verify = () => {
    write(join(dir, 'test.yml'), { rule_files: ['alerts.yml'], evaluation_interval: '1m', fuzzy_compare: true, tests: [scenario] });
    return run(dir, PROMTOOL, ['test', 'rules', 'test.yml']);
  };
  const good = verify();
  assert.equal(good.status, 0, good.stderr + good.stdout);
  // Astelon's nat threshold requires integral observations, including
  // when the original rate is fractional. Five exactly must remain quiet.
  for (const rejected of [73, 50, 49]) {
    scenario.input_series[0].values = '_ _ _ _ 0+' + (1000 - rejected) + 'x6';
    scenario.input_series[1].values = '_ _ _ _ 0+' + rejected + 'x6';
    scenario.promql_expr_test = [
      check(expression, Math.ceil(rejected / 10), target), check(ratio, rejected / 1000, labels),
    ];
    scenario.alert_rule_test[1].exp_alerts = rejected > 50 ? [{ exp_labels: { canister_id: id } }] : [];
    const result = verify();
    assert.equal(result.status, 0, result.stderr + result.stdout);
  }
  scenario.promql_expr_test.find(row => row.expr === ratio).exp_samples[0].value = 10;
  const wrongUnit = verify();
  assert.notEqual(wrongUnit.status, 0);
  assert.match(wrongUnit.stderr, /exp:/);
}));
