// Runs evaluation cases with an agent, and has a model judge the answers.
// Claude Opus 5.6 (claude-opus-5-6) does both, whatever your terminal defaults to.
// This uses your Claude account. Nothing else in this repository starts it.
// Run: node evaluations/run.mjs SKILL [CASE NAME]
//
// It writes the cases in the format of `claude plugin eval`, which gives each
// one an empty temporary directory and no access to your settings or MCP servers.
// The agent may read files and load skills. It gets no shell, no web access and
// no way to write, so it cannot deploy, publish or call a canister.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const [skill, only, ...rest] = process.argv.slice(2);
const file = join(root, 'evaluations', `${skill}.json`);
const all = /^[a-z-]+$/.test(skill ?? '') && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).output_evals : [];
const cases = all.filter((item) => !only || item.name === only);
if (cases.length === 0 || rest.length > 0) {
  console.error('expected node evaluations/run.mjs SKILL [CASE NAME]');
  for (const item of all) console.error(`  ${item.name}`);
  process.exit(1);
}

const model = 'claude-opus-5-6';
const suite = 'evaluations/generated';
rmSync(join(root, suite, 'cases'), { recursive: true, force: true });
for (const { name, prompt, fixture, expected_behaviors } of cases) {
  const slug = `${skill}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const folder = join(root, suite, 'cases', slug);
  mkdirSync(folder, { recursive: true });
  const judged = expected_behaviors.map((behavior, index) => ({
    name: `behavior-${index + 1}`,
    type: 'llm',
    criteria: `The agent could read files, but not run commands or change files. Telling the user what to run or change counts as doing it.\nPASS if this is true of the answer: ${behavior}\nFAIL otherwise.`,
  }));
  // JSON is valid YAML.
  writeFileSync(join(folder, 'case.yaml'), JSON.stringify({
    schema_version: '1.1',
    name: slug,
    runs: 1,
    execution: {
      prompt,
      max_turns: 20,
      allowed_tools: ['Read', 'Glob', 'Grep', 'Skill'],
      disallowed_tools: ['Agent', 'TaskStop'],
      append_system_prompt: 'You cannot run commands or change files here. Give the user the exact commands and changes instead.',
    },
    ...(fixture && { context: { scaffold_script: 'fixture.sh' } }),
    graders: [
      { name: 'skill-loaded', type: 'tool_used', tool: 'Skill', input_match: `"skill"\\s*:\\s*"(?:[\\w-]+:)?${skill}"` },
      ...judged,
    ],
  }, null, 2));
  if (fixture) {
    const from = join(root, 'evaluations/fixtures', fixture).replaceAll("'", "'\\''");
    writeFileSync(join(folder, 'fixture.sh'), `cp -R '${from}/.' .\n`);
  }
}

// Never add --trust-plugin or --allow-tools here. The first run asks you, in a
// terminal, whether you trust this folder. --scaffold runs only the copy
// commands written above, and --keep-temp keeps the transcripts until they are
// copied below.
const results = join(root, suite, 'results');
rmSync(results, { recursive: true, force: true });
const { status } = spawnSync(
  'claude',
  ['plugin', 'eval', root, '--eval-dir', suite, '--model', model, '--judge-model', model, '--scaffold', '--ablation', 'none', '--no-publish', '--keep-temp', '--output-dir', results],
  { cwd: root, stdio: 'inherit' },
);
const summary = join(results, 'aggregate-result.json');
if (existsSync(summary)) {
  for (const result of JSON.parse(readFileSync(summary, 'utf8')).cases) {
    const trace = /"tracePath":"([^"]+)"/.exec(JSON.stringify(result))?.[1];
    if (trace) copyFileSync(trace, join(results, `${result.name}.jsonl`));
  }
  console.log(`Scores and transcripts: ${suite}/results`);
}
process.exitCode = status ?? 1;
