import { join } from 'node:path';
import { active, loadCases, versions } from './catalog.mjs';
import { digest, evaluations, fixtures, read, root, snapshot, write } from './project.mjs';

const modes = {
  bash: 'command', json: 'structured', yaml: 'structured', promql: 'metrics', candid: 'alert',
  motoko: 'build', rust: 'build', ts: 'typecheck', tsx: 'typecheck', markdown: 'proposal',
};

export function inventory() {
  const cases = loadCases();
  const skills = active.map(({ name, id }) => {
    const dir = join(root, 'skills', name);
    const files = snapshot(dir);
    const examples = [], links = [], mistakes = [];
    for (const file of Object.keys(files).sort()) {
      if (!file.endsWith('.md')) continue;
      const body = read(join(dir, file));
      const section = body.match(/^## Mistakes[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m)?.[1] ?? '';
      for (const [, title] of section.matchAll(/^\d+\. \*\*(.+?)\*\*/gm)) mistakes.push(title);
      for (const [, url] of body.matchAll(/\]\(([^)]+)\)/g)) links.push({ file, url });
      const lines = body.split('\n');
      let heading, start;
      for (const [index, line] of lines.entries()) {
        if (start) {
          if (line === '```') {
            examples.push({ ...start, hash: digest(lines.slice(start.line, index).join('\n')) });
            start = undefined;
          }
          continue;
        }
        if (line.startsWith('#')) heading = line;
        if (line.startsWith('```')) {
          const language = line.slice(3).trim();
          if (!Object.hasOwn(modes, language)) throw Error(file + ' unclassified example ' + line);
          start = { file, heading, language, mode: modes[language], line: index + 1 };
        }
        for (const [, command] of line.matchAll(/`((?:npx|npm|icp|iclens|cargo|mops|curl) [^`\n]+)`/g)) {
          examples.push({ file, heading, line: index + 1, mode: 'inline', command });
        }
      }
      if (start) throw Error(file + ' has an unterminated code block');
    }
    const rubric = cases.filter(c => c.skill === name).map(c => ({
      id: c.id, fixture: c.fixture, prompt: digest(c.prompt),
      criteria: c.expected_behaviors.map((text, i) => ({ id: c.id + '.' + (i + 1), hash: digest(text) })),
    }));
    return { id, name, url: versions.publicSource + name, files, examples, links, mistakes, rubric };
  });
  return { skills, fixtures: snapshot(fixtures) };
}

// Ignore line number changes. Review commands, examples and criteria when
// their content changes, and sign off explicitly in the same pull request.
export function reviewed() {
  const hash = value => digest(JSON.stringify(value));
  return Object.fromEntries(inventory().skills.map(s => [s.id, {
    examples: hash(s.examples.map(({ file, mode, hash, command }) => [file, mode, hash ?? command])),
    cases: hash(s.rubric), mistakes: hash(s.mistakes),
  }]));
}

if (import.meta.main) {
  if (process.argv[2] !== '--write') throw Error('Use --write after reviewing example and rubric changes');
  write(join(evaluations, 'spec/reviewed.json'), reviewed());
}
