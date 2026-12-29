import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { cli, fixtures, read } from '../lib/project.mjs';
import { ids } from '../contracts/store.mjs';

test('a successful loopback scrape can still report an unavailable target', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'iclens-export-'));
  const token = randomUUID();
  writeFileSync(join(cwd, 'token'), token, { mode: 0o600 });
  const server = spawn(cli, ['metrics', 'export', ids.shop, '0', 'token', '--', '--network', 'local'], {
    cwd, env: { HOME: cwd, PATH: '', ICLENS_ICP: join(cwd, 'offline') },
  });
  t.after(() => {
    server.kill();
    rmSync(cwd, { recursive: true, force: true });
  });
  const [line] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) });
  const url = line.toString().trim();
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/metrics$/);
  const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, redirect: 'error' });
  assert.equal(response.status, 200);
  const sample = read(join(fixtures, 'exporter-read/scrape.txt')).split('\n\n')[1];
  assert.equal(await response.text(), sample);
});
