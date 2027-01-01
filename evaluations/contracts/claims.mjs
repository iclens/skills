import { join } from 'node:path';
import { names } from '../lib/catalog.mjs';
import { read, root } from '../lib/project.mjs';

// Keep resolved product drift from returning in later edits.
const rules = [
  ['S02', 'retired-log-selector', 'Set `logs_namespace`'],
  ['S02', 'retired-trace-selector', 'Set `traces_scope`'],
  ['S03', 'retired-alert', 'Rejected requests'],
  ['S04', 'paused-index', 'has its indexing paused'],
  ['S05', 'goal-limit', '30 minutes at most'],
  ['S06', 'removed-preset', '**Error logs**'],
  ['S06', 'astelon-window', 'Both editors limit the query to 4,096 UTF-8 bytes and five-minute'],
  ['S07', 'promql-support', 'Also implemented, but not yet advertised'],
  ['S09', 'open-access', 'without an invitation'],
];
// Exercise these states through the packaged CLI in cli.test.mjs. The
// integration suite also checks the list against the pinned Rust checkout.
export const queryStates = ['answered', 'expired', 'no_access', 'partial', 'pending', 'unavailable'];

export function pending() {
  const skill = id => read(join(root, 'skills', names.get(id), 'SKILL.md'));
  const findings = rules.filter(([id, , text]) => skill(id).includes(text)).map(([id, issue]) => id + '/' + issue);
  for (const state of queryStates) {
    if (!skill('S04').includes('`' + state + '`')) findings.push('S04/query/' + state);
  }
  for (const id of ['S01', 'S02']) {
    const body = read(join(root, 'skills', names.get(id), 'references/verify.md'));
    for (const phrase of ['before', 'no newer refusal', 'read error', 'sampling', 'sender grant', 'opt in']) {
      if (!body.includes(phrase)) findings.push(id + '/verify/' + phrase);
    }
  }
  return findings.sort();
}
