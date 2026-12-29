// Public metadata only. Never fetch from a host supplied by a skill or change a pin.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { active, versions } from './lib/catalog.mjs';
import { packages, read, root } from './lib/project.mjs';

const docs = 'https://docs.iclens.io';
const pages = new Set(['/reference/release-notes/']);
const tutor = read(join(root, 'skills/iclens-tutor/SKILL.md'));
for (const [, path] of tutor.matchAll(/\| (\/[\w/-]+\/) \|/g)) pages.add(path);
for (const { name } of active) {
  const skill = read(join(root, 'skills', name, 'SKILL.md'));
  for (const [, path] of skill.matchAll(/https:\/\/docs\.iclens\.io(\/[\w/-]+\/)/g)) pages.add(path);
}

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: 'error' });
  assert(res.ok, url + ' returned HTTP ' + res.status);
  return res.text();
}

async function check(label, probe) {
  try {
    await probe();
    console.log('Checked', label);
  } catch (error) {
    console.error(label, error.message, error.cause?.code ?? '');
    process.exitCode = 1;
  }
}
for (const name of ['@iclens/cli', '@iclens/rum', 'skills']) {
  await check(name, async () => {
    const latest = JSON.parse(await get('https://registry.npmjs.org/' + name.replace('/', '%2f') + '/latest'));
    assert.equal(latest.version, packages[name] ?? versions.release.skills);
  });
}
await check('ICP Skills community rules and index', async () => {
  const head = JSON.parse(await get('https://api.github.com/repos/dfinity/icskills/commits/main'));
  assert.equal(head.sha, versions.icSkills, 'Review ICP Skills changes at ' + head.sha);
});
for (const path of pages) await check(path, async () => {
  const html = await get(docs + path);
  assert(html.includes('<main'), 'Missing documentation body');
  if (path === '/reference/release-notes/') {
    assert.equal(html.match(/docs v([\d.]+)/)?.[1], versions.docs);
    assert.equal(html.match(/app-v([\d.]+)/)?.[1], versions.app);
  }
});
