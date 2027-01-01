// Checks the skills, evaluation cases and plugin manifests. Reads files only.
// Run: node evaluations/check.mjs
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const problems = [];
const fail = (path, message) => problems.push(`${relative(root, path)}: ${message}`);
const folders = (path) =>
  readdirSync(path, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
const json = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    fail(path, error.message);
  }
};
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isList = (value) => Array.isArray(value) && value.length > 0 && value.every(isText);

const skills = folders(join(root, 'skills'));
// Hyphenated names in backticks that are not skills.
const otherNames = ['connect-src', 'ic-cdk', 'ic-stable-structures', 'iclens-report'];

// The simple YAML the skills use: one `key: value` per line, and `metadata`
// with indented lines. Quoted values are JSON strings.
function frontmatter(path, text) {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1];
  if (block === undefined) return fail(path, 'no frontmatter');
  const fields = { metadata: {} };
  for (const line of block.split('\n')) {
    const [, indent, key, raw] = /^( {2})?([a-z-]+):(?: (.*))?$/.exec(line) ?? [];
    let value = raw ?? '';
    if (Object.hasOwn(indent ? fields.metadata : fields, key) && key !== 'metadata')
      fail(path, 'duplicate frontmatter field ' + key);
    if (value.startsWith('"')) {
      try {
        value = JSON.parse(value);
      } catch {
        value = undefined;
      }
    } else if (/: | #|^[[{&*!|>'%@`]/.test(value)) value = undefined;
    if (key === undefined || value === undefined) fail(path, `cannot read frontmatter line: ${line}`);
    else if (indent) fields.metadata[key] = value;
    else if (key !== 'metadata') fields[key] = value;
  }
  return fields;
}

// The limits of https://agentskills.io/specification
function checkFields(path, name, { metadata, ...fields }) {
  for (const key of Object.keys(fields)) {
    if (!['name', 'description', 'license', 'compatibility', 'allowed-tools'].includes(key)) {
      fail(path, `unknown frontmatter field ${key}`);
    }
  }
  if (fields.name !== name) fail(path, `name is ${fields.name}, but the folder is ${name}`);
  if (name.length > 64 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) fail(path, 'invalid skill name');
  for (const [key, limit] of [['description', 1024], ['compatibility', 500]]) {
    const length = fields[key]?.length ?? 0;
    if (length === 0 || length > limit) fail(path, `${key} has ${length} characters, expected 1 to ${limit}`);
  }
  if (metadata.summary?.length > 120) fail(path, 'keep metadata.summary within 120 characters');
  if (!fields.license) fail(path, 'no license');
  for (const key of ['title', 'category', 'summary', 'keywords']) {
    if (!isText(metadata[key])) fail(path, 'missing metadata.' + key);
  }
}

const anchors = (text) =>
  [...text.matchAll(/^#+ (.+)$/gm)].map(([, title]) =>
    title.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replaceAll(' ', '-'));

function checkLinks(path, text, folder = root) {
  for (const [, link] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z]+:/.test(link)) continue;
    const [file, anchor] = link.split('#');
    const target = file ? join(dirname(path), file) : path;
    if (relative(folder, target).startsWith('..')) fail(path, 'link leaves installed folder: ' + link);
    else if (!existsSync(target)) fail(path, `broken link ${link}`);
    else if (anchor && !anchors(readFileSync(target, 'utf8')).includes(anchor)) fail(path, `no heading for ${link}`);
  }
}

function checkSkillNames(path, text) {
  const inCode = [...text.matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)].map((match) => match[1]);
  const inProse = [...text.matchAll(/\buse ([a-z]+(?:-[a-z]+)+(?:,? or [a-z]+(?:-[a-z]+)+)*)/gi)]
    .flatMap((match) => match[1].split(/,? or /));
  for (const name of new Set([...inCode, ...inProse])) {
    if (!skills.includes(name) && !otherNames.includes(name)) fail(path, `no skill named ${name}`);
  }
}

for (const name of skills) {
  const folder = join(root, 'skills', name);
  const entry = join(folder, 'SKILL.md');
  if (!existsSync(entry)) {
    fail(folder, 'no SKILL.md');
    continue;
  }
  const fields = frontmatter(entry, readFileSync(entry, 'utf8'));
  if (fields) checkFields(entry, name, fields);
  for (const file of readdirSync(folder, { recursive: true }).filter((file) => file.endsWith('.md'))) {
    const text = readFileSync(join(folder, file), 'utf8');
    checkLinks(join(folder, file), text, folder);
    checkSkillNames(join(folder, file), text);
  }
  if (!existsSync(join(root, 'evaluations', `${name}.json`))) fail(folder, 'no evaluation file');
}
checkLinks(join(root, 'README.md'), readFileSync(join(root, 'README.md'), 'utf8'));

const fixtures = join(root, 'evaluations', 'fixtures');
const unused = new Set(folders(fixtures));
const known = ['name', 'fixture', 'prompt', 'expected_behaviors'];
for (const file of readdirSync(join(root, 'evaluations')).filter((file) => file.endsWith('.json'))) {
  const path = join(root, 'evaluations', file);
  const cases = json(path);
  if (!cases) continue;
  if (`${cases.skill}.json` !== file || !skills.includes(cases.skill)) fail(path, `no skill for ${cases.skill}`);
  if (!isText(cases.description)) fail(path, 'no description');
  const { should_trigger: yes, should_not_trigger: no } = cases.trigger_evals ?? {};
  if (!isList(yes) || !isList(no)) fail(path, 'trigger_evals needs should_trigger and should_not_trigger');
  if (!Array.isArray(cases.output_evals) || cases.output_evals.length === 0) {
    fail(path, 'no output_evals');
    continue;
  }
  const names = new Set();
  for (const item of cases.output_evals) {
    const label = `case "${item.name}"`;
    if (!isText(item.name) || !isText(item.prompt) || !isList(item.expected_behaviors)) {
      fail(path, `${label} needs a name, a prompt and expected_behaviors`);
    }
    for (const key of Object.keys(item)) if (!known.includes(key)) fail(path, `${label} has an unknown field ${key}`);
    if (names.has(item.name)) fail(path, `${label} appears twice`);
    names.add(item.name);
    if ('fixture' in item) {
      if (!isText(item.fixture) || !/^[a-z0-9-]+$/.test(item.fixture) || !existsSync(join(fixtures, item.fixture))) {
        fail(path, `${label} has no fixture ${item.fixture}`);
      }
      unused.delete(item.fixture);
    }
  }
  checkSkillNames(path, JSON.stringify(cases));
}
for (const name of unused) fail(join(fixtures, name), 'no case uses this fixture');

// Without its own `skills` field a plugin offers the whole skills folder.
const plugin = json(join(root, '.claude-plugin/plugin.json'));
const market = json(join(root, '.claude-plugin/marketplace.json'));
if (plugin && market) {
  const [entry, ...others] = market.plugins ?? [];
  if (!isText(plugin.name) || entry?.name !== plugin.name || entry?.source !== './' || others.length > 0) {
    fail(join(root, '.claude-plugin/marketplace.json'), `expected one plugin, ${plugin.name}, with source ./`);
  }
  if (!isText(market.name) || !isText(market.owner?.name)) {
    fail(join(root, '.claude-plugin/marketplace.json'), 'needs a name and an owner name');
  }
  if (!/^\d+\.\d+\.\d+(-rc\.\d+)?$/.test(plugin.version) || entry?.version !== undefined) {
    fail(join(root, '.claude-plugin/plugin.json'), 'set the release version once in plugin.json');
  }
  if (plugin.skills !== undefined || entry?.skills !== undefined) {
    fail(join(root, '.claude-plugin/plugin.json'), 'leave out skills, so that every folder in skills/ is included');
  }
}

for (const problem of problems) console.error(problem);
console.log(problems.length === 0 ? `${skills.length} skills passed` : `${problems.length} problems`);
process.exitCode = problems.length === 0 ? 0 : 1;
