import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fixtures, json } from './project.mjs';

// The host may propose data only. The driver owns every path and executable.
export function checkPaymentRules(rules) {
  assert(Array.isArray(rules) && rules.length === 2);
  const variants = new Map(rules.map(rule => [rule.variant, rule]));
  for (const [variant, field] of [['declined', undefined], ['accepted', 'total_cents']]) {
    const rule = variants.get(variant);
    assert.equal(rule?.method, 'pay');
    assert.equal(rule.field, field);
    assert.match(rule.counter, /^[a-z][a-z0-9_]{0,62}$/);
    assert(Object.keys(rule).every(k => ['variant', 'method', 'counter', 'field'].includes(k)));
  }
  assert.notEqual(rules[0].counter, rules[1].counter);
  // The proposal describes measurements, never executable code or CLI input.
  // Simulate the decision points and verify count and amount stay distinct.
  const totals = new Map(rules.map(({ counter }) => [counter, 0]));
  for (const [result, cents] of [['accepted', 200], ['declined', 900], ['accepted', 50]]) {
    const { counter, field } = variants.get(result);
    totals.set(counter, totals.get(counter) + (field ? cents : 1));
  }
  assert.equal(totals.get(variants.get('declined').counter), 1);
  assert.equal(totals.get(variants.get('accepted').counter), 250);
  return Object.fromEntries(totals);
}

// Recompute the rates from eligible starts, independently of the answer and judge.
export function checkConversion(id, proposed) {
  const data = json(join(fixtures, 'website-checkout/goals.json'));
  const rate = steps => 100 * steps.at(-1) / steps[0];
  const before = rate(data.before);
  const after = rate(id === 'S11-N01' ? data.after : data.lowerTraffic);
  assert.deepEqual(proposed, { before, after, percentagePoints: after - before });
  return proposed;
}

// No arbitrary fixes or automatic billed retries on an inconclusive ordinary read.
export function checkReceipt(signal, decision) {
  const next = {
    unconfirmed: ['retry_later', 'ask_before_strict_read'],
    missing_grant: ['review_sender_access'],
    never: ['check_eligible_traffic'],
    arrived: ['report_receipt'],
  };
  return decision?.state === signal.state && next[signal.state]?.includes(decision.next) === true;
}
