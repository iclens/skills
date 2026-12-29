import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import { parse } from 'yaml';
import { blocks, canister } from '../lib/examples.mjs';
import { read, root } from '../lib/project.mjs';
import { checkPaymentRules } from '../lib/probes.mjs';

test('the published payment example passes the same CLI probe as an agent answer', () => {
  const [rules, failed] = blocks(canister, 'json');
  checkPaymentRules(JSON.parse(rules));
  assert.deepEqual(JSON.parse(failed), { method: 'pay', variant: 'Err', failed: true });
  const recipe = parse(blocks(canister, 'yaml')[0]);
  assert.deepEqual(recipe.canisters[0].build.steps[0].commands, ['npm exec --no -- iclens build shop']);
});

test('the OQL examples select a bounded workspace, fleet and time range', () => {
  const [workspace, fleet, alerts, query] = blocks('investigate-with-astelon', 'json').map(s =>
    JSON.parse(s, (key, value, context) => typeof value === 'number' && !Number.isSafeInteger(value) ? BigInt(context.source) : value));
  assert.deepEqual(workspace, { start: 'workspace', limit: 1 });
  assert.equal(fleet.start, 'canister');
  assert(fleet.select.includes('canister_id'));
  assert.equal(alerts.start, 'custra_rule');
  assert.deepEqual(alerts.where, { ne: { field: 'condition', value: 'record' } });
  assert.equal(query.start, 'metra_sample');
  assert(query.limit > 0 && query.limit <= 100);
  const terms = Object.assign({}, ...query.where.and);
  const window = terms.le.value - terms.ge.value;
  assert.equal(window, 7n * 86400n * 1_000_000_000n);
  const [expr, target] = query.where.and.map(t => t.eq);
  assert(expr.value.includes('canister_id="' + target.value + '"'));
});

test('Grafana, Prometheus and alert examples use protected credentials and known series', () => {
  const grafana = 'iclens-grafana-and-prometheus';
  const [config, host, prometheus] = blocks(grafana, 'yaml').map(code => parse(code));
  const [data] = config.datasources;
  assert.equal(data.jsonData.httpHeaderName1, 'Authorization');
  assert.equal(data.secureJsonData.httpHeaderValue1, 'Bearer ${ICLENS_READER_CREDENTIAL}');
  assert.equal(data.url, 'https://<astelon-id>.raw.icp0.io/metrics');
  const [job] = prometheus.scrape_configs;
  assert.equal(job.metrics_path, host.metrics.scrape.path);
  assert(job.authorization.credentials_file && !job.authorization.credentials);
  const [promql] = blocks(grafana, 'promql');
  const [rule] = blocks('iclens-alerts', 'candid');
  assert.match(rule, /threshold = 5 : nat;/);
  const downtime = read(join(root, 'skills/iclens-alerts/SKILL.md')).split('\n')
    .find(line => line.includes('iclens_canister_status_code'));
  assert.match(downtime, /source="monitor"/);
  assert.match(promql, /sum by \(le, rpc_method\)/);
  const names = new Set(read(join(root, 'node_modules/@iclens/cli/sdk/tools/metric-names.tsv'))
    .split('\n').map(line => line.split('\t')[3]));
  for (const [series] of (promql + rule).matchAll(/\b(?:rpc_(?:server|client)_call|iclens_canister)_\w+/g)) {
    assert(names.has(series) || names.has(series.replace(/_(bucket|count)$/, '')), series);
  }
});
