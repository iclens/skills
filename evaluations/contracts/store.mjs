// Synthetic Candid responses. The real CLI does the decoding, attribution and classification.
import { IDL as I } from '@icp-sdk/core/candid';
import { Principal } from '@icp-sdk/core/principal';

export const ids = { shop: 'gu3oc-hqaaa-aaad7-qaaaq-cai', stock: 'g5yf6-ryaaa-aaad7-qaaba-cai' };
export const stores = { metrics: 'hms3b-jqaaa-aaad7-qaaeq-cai', logs: 'hfrq5-7yaaa-aaad7-qaafa-cai', traces: 'g2zdk-4aaaa-aaad7-qaabq-cai' };
const { Record, Vec, Opt, Tuple, Variant, Text, Nat64, Nat32, Nat8, Nat, Bool } = I;
const blob = Vec(Nat8);
const hex = s => Buffer.from(s, 'hex');
const nanos = t => BigInt(Date.parse(t)) * 1_000_000n;
const end = row => nanos(row.start) + BigInt(Math.round(row.duration_ms * 1e6));
const encode = (type, value) => Buffer.from(I.encode([type], [value])).toString('hex');
const ok = (type, value) => encode(Variant({ ok: type }), { ok: value });
const error = tag => encode(Variant({ err: Variant({ [tag]: I.Null }) }), { err: { [tag]: null } });

function arrivals(producers) {
  const receipt = Record({ lastAcceptedAt: Opt(Nat64), lastRefusedAt: Opt(Nat64) });
  // The verifier sends principals in journal target-name order.
  const rows = producers.filter(p => !p.site).sort((a, b) => Buffer.compare(Buffer.from(a.name), Buffer.from(b.name)));
  return ok(Vec(Opt(receipt)), rows.map(p => p.accepted === undefined ? [] : [{
    lastAcceptedAt: p.accepted ? [nanos(p.accepted)] : [], lastRefusedAt: p.refused ? [nanos(p.refused)] : [],
  }]));
}

function site(p) {
  if (p.denied) return error('unauthorized');
  const lastAccepted = Record({ numeric: Opt(Nat64) });
  const numeric = Record({ lastRefusal: Opt(Record({ at: Nat64 })) });
  const row = Record({ app: Nat32, enabled: Bool, lastAccepted, numeric });
  return ok(Record({ rows: Vec(row) }), { rows: [{ app: p.site, enabled: true,
    lastAccepted: { numeric: p.accepted ? [nanos(p.accepted)] : [] },
    numeric: { lastRefusal: p.refused ? [{ at: nanos(p.refused) }] : [] } }] });

}

function metrics({ samples, labels, partial }) {
  const series = Record({ labels: Vec(Record({ name: Text, value: Text })), samples: Vec(Tuple(Nat64, I.Float64)) });
  const result = [{ labels: Object.entries(labels).map(([name, value]) => ({ name, value })),
    samples: Object.entries(samples).map(([t, v]) => [nanos(t), v]) }];
  return ok(Record({ result: Vec(series), execution: Record({ complete: Bool }) }),
    { result, execution: { complete: !partial } });
}

function logs({ entries, partial }) {
  const attributes = Vec(Tuple(Text, Variant({ string: Text })));
  const present = Variant({ present: blob });
  const absent = Variant({ absent: I.Null });
  const record = Record({
    resource: Record({ attributes }), scope: Record({ name: Text, version: Text, attributes }),
    resourceSchemaUrl: Text, scopeSchemaUrl: Text, timestamp: absent, observedTimestamp: absent,
    body: absent, attributes, eventName: Text, severityNumber: Nat8, severityText: Text, traceId: present, spanId: present,
  });
  const hit = Record({ origin: Variant({ producer: I.Principal }), time: Nat64, record });
  const hits = entries.map(e => ({
    origin: { producer: Principal.fromText(ids.shop) }, time: nanos(e.time),
    record: {
      resource: { attributes: [] }, scope: { name: 'shop', version: '', attributes: [] },
      resourceSchemaUrl: '', scopeSchemaUrl: '', timestamp: { absent: null }, observedTimestamp: { absent: null },
      body: { absent: null }, attributes: [['rpc.system.name', { string: 'icp' }], ['rpc.method', { string: 'checkout' }]],
      eventName: e.event_name, severityNumber: 13, severityText: 'WARN',
      traceId: { present: hex(e.trace_id) }, spanId: { present: hex(e.span_id) },
    },
  }));
  return ok(Record({ hits: Vec(hit), cut: Nat, count: Opt(Nat), complete: Bool, current: Bool, countComplete: Bool }),
    { hits, cut: 1n, count: [BigInt(hits.length)], complete: true, current: !partial, countComplete: true });
}

function ranking({ ranking }) {
  const row = Record({ trace: blob, duration: Nat64, start: Nat64, end: Nat64, spans: Nat32, errors: Nat32 });
  const rows = ranking.map(r => ({ trace: hex(r.trace_id), start: nanos(r.start), end: end(r),
    duration: end(r) - nanos(r.start), spans: r.spans, errors: r.failed_spans }));
  return ok(Record({ rows: Vec(row), revision: Nat64, stopped: Bool, unindexedBlocks: Nat, droppedTraces: Nat }),
    { rows, revision: 1n, stopped: false, unindexedBlocks: 0n, droppedTraces: 0n });
}

// Only the canonical span subset used by these fixtures (string attributes, no events or links).
function canonical(trace, span) {
  const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64BE(n); return b; };
  const text = s => [u32(Buffer.byteLength(s)), Buffer.from(s)];
  const fields = values => [u32(Object.keys(values).length), ...Object.entries(values)
    .flatMap(([k, v]) => [...text(k), Buffer.of(1), ...text(v)])];
  const attrs = { 'rpc.method': span.name, 'rpc.system.name': 'icp' };
  if (span.kind === 'client') attrs['server.address'] = ids.stock;
  return Buffer.concat([
    Buffer.from('VEYRA-CANONICAL-SPAN-v1\n\x01'), hex(trace), hex(span.span_id),
    ...(span.parent_span_id ? [Buffer.of(8), hex(span.parent_span_id)] : [Buffer.of(0)]),
    u32(1), ...text(span.name), Buffer.of(span.kind === 'server' ? 2 : 3),
    u64(nanos(span.start)), u64(end(span)), ...text(''), Buffer.of(0), ...text(''),
    ...fields(attrs), Buffer.alloc(20), ...fields({ 'service.name': span.service_name }),
    u32(0), Buffer.of(0), ...text('iclens.sdk'), Buffer.of(0), u32(0), u32(0), Buffer.of(0),
  ]);
}

function lookup({ trace, spans }) {
  const page = Record({ spans: Vec(blob), sources: Vec(Record({ producer: Opt(Nat32) })),
    complete: Bool, snapshot: blob, snapshotGeneration: Nat64, requestEpoch: Nat32, offset: Nat32, reason: Text });
  return ok(page, { spans: spans.map(s => canonical(trace, s)),
    sources: spans.map(s => ({ producer: [s.service_name === 'shop' ? 1 : 2] })),
    complete: true, snapshot: [1], snapshotGeneration: 1n, requestEpoch: 0, offset: 0, reason: '' });
}

export function replies(seed) {
  if (seed.producers) {
    const frontend = seed.producers.find(p => p.site);
    const reply = arrivals(seed.producers);
    return {
      application_arrivals: reply, observabilityApplicationArrivals: reply,
      ...(frontend && { app_summaries: site(frontend) }),
    };
  }
  if (seed.signal === 'logs') return { searchScopedRecords: seed.refusal ? error(seed.refusal) : logs(seed) };
  if (seed.signal === 'metrics') return { query_promql_range: metrics(seed) };
  if (seed.ranking) return { ranked_traces: ranking(seed) };
  return { lookup_trace_page: lookup(seed), ...Object.fromEntries(Object.values(ids).map((id, i) =>
    ['owner' + (i + 1), ok(Opt(I.Principal), seed.missingOwner === id ? [] : [Principal.fromText(id)])])) };
}
