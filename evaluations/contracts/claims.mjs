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
export function states(command) {
  const source = read(join(root, 'node_modules/@iclens/cli/sdk/crates/iclens-cli/src', command + '.rs'));
  const body = source.split('enum State {')[1].split('\n}')[0];
  return [...body.matchAll(/^\s*([A-Z]\w+),/gm)].map(([, s]) => s.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase());
}

export function pending() {
  const skill = id => read(join(root, 'skills', names.get(id), 'SKILL.md'));
  const findings = rules.filter(([id, , text]) => skill(id).includes(text)).map(([id, issue]) => id + '/' + issue);
  for (const [id, command] of [['S01', 'verify'], ['S02', 'verify'], ['S04', 'query']]) {
    const body = skill(id);
    for (const state of states(command)) {
      if (!body.includes('`' + state + '`')) findings.push(id + '/' + command + '/' + state);
    }
  }
  return findings.sort();
}
