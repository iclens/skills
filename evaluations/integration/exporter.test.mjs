import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';
import { fixtures, read } from '../lib/project.mjs';

test('a saved exporter scrape succeeds even when the target read fails', async t => {
  // Replay the separate exporter's saved response on loopback.
  const [headers, sample] = read(join(fixtures, 'exporter-read/scrape.txt')).split('\n\n');
  assert.equal(headers, 'HTTP/1.1 200 OK\nContent-Type: text/plain');
  const bearer = 'Bearer ' + randomUUID();
  const server = createServer((request, response) => {
    if (request.headers.authorization !== bearer) return response.writeHead(401).end();
    if (request.url !== '/metrics') return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': 'text/plain' }).end(sample);
  });
  t.after(() => server.close());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening', { signal: AbortSignal.timeout(8000) });
  const url = 'http://127.0.0.1:' + server.address().port + '/metrics';
  const options = { headers: { Authorization: bearer }, redirect: 'error' };
  assert.equal((await fetch(url, { redirect: 'error' })).status, 401);
  assert.equal((await fetch(url + '/missing', options)).status, 404);
  const response = await fetch(url, options);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/plain');
  assert.match(await response.text(), /^iclens_target_read_success 0$/m);
});
