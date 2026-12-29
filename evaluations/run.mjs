// Backwards-compatible, account-backed, read-only single attempt.
// Use npm run eval:behavior for offline preparation or a paired schedule.
import { launch } from './agent.mjs';
import { loadCases } from './lib/catalog.mjs';

const [skill, title, ...rest] = process.argv.slice(2);
const matches = loadCases().filter(c => c.skill === skill && (!title || title === c.name));
if (!matches.length || rest.length) {
  console.error('expected node evaluations/run.mjs SKILL [CASE NAME]');
  process.exitCode = 1;
} else {
  launch('behavior', { only: title ? matches[0].id : skill, single: true, once: true,
    live: true, budget: process.env.ICLENS_EVAL_BUDGET_USD ?? '5' });
}
