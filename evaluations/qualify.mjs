// This checks the live matrix only. Publication still needs an independent release review.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { bundleHash, summarize } from './agent.mjs';
import { pending } from './contracts/claims.mjs';
import { versions } from './lib/catalog.mjs';
import { inventory } from './lib/inventory.mjs';
import { digest, json, read, root, run } from './lib/project.mjs';
import { schedule } from './lib/schedule.mjs';

const lanes = ['routing', 'behavior', 'handoffs', 'ecosystem'];

export function requireMatrix(manifests) {
  assert.deepEqual(manifests.map(m => m.kind).sort(), [...lanes].sort(), 'Supply each of the four lanes once');
  const current = inventory();
  const revision = run(root, 'git', ['rev-parse', 'HEAD']).stdout.trim();
  assert.deepEqual(pending(), []);
  for (const m of manifests) {
    const native = ['routing', 'behavior'].includes(m.kind);
    assert(!m.pilot && m.host === (native ? 'claude' : 'offline'), m.kind + ' needs a complete run');
    assert.equal(m.scheduleHash, digest(JSON.stringify(schedule(m.kind))), m.kind + ' schedule is partial or stale');
    assert.equal(m.rubric, 2, 'Incompatible rubric');
    assert.equal(m.revision, revision);
    assert.equal(m.bundle, bundleHash(current));
    assert.equal(m.inventoryHash, digest(JSON.stringify(current)));
    assert.equal(m.locks, digest(read(join(root, 'package-lock.json'))));
    assert.deepEqual(m.versions, versions);
    assert.deepEqual(m.pending, []);
    assert.equal(m.model, manifests[0].model);
    assert.equal(m.judge, manifests[0].judge);
  }
}

if (import.meta.main) {
  const dirs = process.argv.slice(2);
  const manifests = dirs.map(dir => json(join(dir, 'manifest.json')));
  requireMatrix(manifests);
  const qualification = { seen: new Set(), model: manifests[0].model };
  const reports = dirs.map(dir => summarize(dir, qualification));
  assert(reports.every(r => r.passed), 'Live matrix blocked. Inspect each report.');
  console.log('Live matrix passed for', qualification.model, manifests[0].bundle);
}
