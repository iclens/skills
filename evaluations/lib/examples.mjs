import { join } from 'node:path';
import { read, root } from './project.mjs';

export const canister = 'instrument-icp-canister';
export const frontend = 'instrument-icp-frontend';

export function blocks(skill, language, file = 'SKILL.md') {
  const text = read(join(root, 'skills', skill, file));
  return [...text.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)]
    .filter(([, lang]) => lang === language).map(([, , code]) => code);
}
