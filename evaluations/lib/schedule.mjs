import assert from 'node:assert/strict';
import { active, catalog, ecosystem, handoffs, loadCases, names, routes, routingCases } from './catalog.mjs';

export const repeats = task => task.critical ? 5 : 3;

export function plan() {
  const cases = loadCases();
  const planned = catalog.flatMap(s => s.planned);
  const handoffCount = handoffs.filter(h => h.expected.every(id => active.some(s => s.id === id))).length;
  const ecosystemCount = ecosystem.filter(e => active.some(s => s.id === e.skill)).length;
  const trials = tasks => tasks.reduce((n, c) => n + 2 * repeats(c), 0);
  return {
    active: active.map(s => s.name), pendingSkills: catalog.filter(s => !s.active).map(s => s.name),
    activeCases: cases.length, plannedCases: planned.length, criteria: cases.reduce((n, c) => n + c.criteria, 0),
    routing: routingCases().length, pendingRoutes: routes.length - routingCases().length,
    handoffs: handoffCount, pendingHandoffs: handoffs.length - handoffCount,
    ecosystem: ecosystemCount, pendingEcosystem: ecosystem.length - ecosystemCount,
    sessions: {
      behavior: trials(cases), routing: routingCases().length * 3,
      handoffs: handoffCount * 3, ecosystem: ecosystemCount * 6,
      target: trials([...cases, ...planned]) + 3 * (routes.length + handoffs.length),
      additionalEcosystem: ecosystem.length * 6,
    },
  };
}

export function schedule(kind, { only, once = false, baseline = true } = {}) {
  const cases = loadCases();
  const available = active.map(s => s.name);
  let rows;
  if (kind === 'routing') rows = routingCases();
  else if (kind === 'behavior') rows = cases.map(c => ({ ...c, expected: c.skill }));
  else if (kind === 'handoffs') rows = handoffs.map(h => ({ ...h, expected: h.expected.map(id => names.get(id)) }))
    .filter(h => h.expected.every(name => available.includes(name)));
  else if (kind === 'ecosystem') rows = ecosystem.filter(e => available.includes(names.get(e.skill)))
    .map(e => ({ ...e, expected: names.get(e.expected) ?? e.expected }));
  else throw Error('Unknown evaluation mode ' + kind);

  const tasks = [];
  for (const row of rows) {
    if (only && row.id !== only && row.skill !== only) continue;
    const arms = baseline && ['behavior', 'ecosystem'].includes(kind) ? ['candidate', 'control'] : ['candidate'];
    for (let repeat = 1; repeat <= (once ? 1 : repeats(row)); repeat++) {
      if (repeat > 1) arms.reverse();
      for (const arm of arms) {
        const installed = kind === 'ecosystem' ? [names.get(row.skill)] : available;
        tasks.push({
          ...row, kind, key: [row.id, repeat, arm].join('.'), repeat, arm,
          installed: [...(row.neighbors ?? []), ...(arm === 'control' ? [] : installed)],
        });
      }
    }
  }
  assert(tasks.length, 'No active tasks matched the selection');
  return tasks;
}
