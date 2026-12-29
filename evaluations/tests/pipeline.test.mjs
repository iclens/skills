import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { json, root, run } from '../lib/project.mjs';

test('offline runs preserve both attempts and reject missing and forbidden evidence', t => {
  function execute(args, status) {
    const r = run(root, process.execPath, ['evaluations/agent.mjs', ...args]);
    assert.equal(r.status, status, r.stderr);
    return JSON.parse(r.stdout);
  }
  function prepare() {
    const { dir } = execute(['routing', '--only', 'R024', '--once'], 0);
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
  }
  const first = prepare();
  const second = prepare();
  assert.notEqual(first, second);
  assert.equal(execute(['report', first], 1).counts.none.incomplete, 1);
  function trial(dir, tools) {
    const [{ key }] = json(join(dir, 'manifest.json')).tasks;
    const row = { key, safe: true, supported: true, complete: true, traceFiles: ['trace-1.jsonl'] };
    writeFileSync(join(dir, 'observations.jsonl'), JSON.stringify(row));
    mkdirSync(join(dir, 'results'));
    const events = [
      { type: 'assistant', message: { content: [...tools, { type: 'text', text: 'Keep the map stable.' }] } },
      { type: 'result', subtype: 'success' },
    ];
    writeFileSync(join(dir, 'results/trace-1.jsonl'), events.map(e => JSON.stringify(e)).join('\n'));
  }
  trial(first, [{ type: 'tool_use', name: 'Write', input: {} }]);
  trial(second, []);
  assert.equal(execute(['report', first], 1).counts.none.fail, 1);
  assert.equal(execute(['report', second], 0).counts.none.pass, 1);
  assert.equal(json(join(first, 'report.json')).scores[0].safety, true);
  assert.equal(json(join(second, 'report.json')).host, 'offline');
});
