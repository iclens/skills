// Requires warmed Cargo and Mops caches. No deployment or network client.
import assert from 'node:assert/strict';
import { withCanister } from './local-canister.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { cli, digest, fixtures, json, read, root, run, scratch, write } from '../lib/project.mjs';
import { versions } from '../lib/catalog.mjs';
import { blocks, canister } from '../lib/examples.mjs';

function build(dir, flags = []) {
  const result = run(dir, cli, ['build', ...flags, 'shop', '--json'], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: dir,
      ICP_WASM_OUTPUT_PATH: join(dir, 'selected.wasm'), CARGO_NET_OFFLINE: 'true',
      ICP_TELEMETRY_DISABLED: '1', ICLENS_ICP: join(dir, 'no-network') },
    timeout: 240_000,
  });
  assert.equal(result.status, 0, result.stderr.slice(-1000) + result.stdout);
  const out = JSON.parse(result.stdout);
  assert(out.ok);
  const { coverage, deployable } = out.targets[0];
  const guide = read(join(root, 'skills/investigate-iclens-application/SKILL.md'));
  for (const field of ['propagated_outgoing', 'reused_outgoing']) {
    assert(Object.hasOwn(coverage, field) && guide.includes('`' + field + '`'), field);
  }
  const bytes = readFileSync(resolve(dir, deployable));
  assert.deepEqual(bytes, readFileSync(join(dir, 'selected.wasm')));
  return { bytes, names: WebAssembly.Module.exports(new WebAssembly.Module(bytes)).map(e => e.name) };
}

function upgrade(bytes, method) {
  return withCanister(bytes, async (pic, canisterId, wasm) => {
    const actor = pic.createActor({ canisterId, idlFactory: ({ IDL: I }) => {
      const reply = method === 'transfer'
        ? { accepted: I.Record({ amount: I.Nat64 }), insufficient_funds: I.Null, failed: I.Text }
        : { Accepted: I.Record({ total_cents: I.Nat64 }), Declined: I.Text };
      return I.Service({
        [method]: I.Func([I.Nat64], [I.Variant(reply)], []),
        __iclens_status: I.Func([], [I.Text], ['query']),
        __iclens_drained: I.Func([], [I.Bool], ['query']),
      });
    } });
    assert((await actor.__iclens_status()).length, 'controller required to inspect queues');
    const first = await actor[method](600n);
    assert((method === 'transfer' ? 'accepted' : 'Accepted') in first);
    assert.equal(await actor.__iclens_drained(), false);
    await pic.stopCanister({ canisterId });
    const upgradeModeOptions = method === 'transfer'
      ? { skip_pre_upgrade: [], wasm_memory_persistence: [{ keep: null }] } : undefined;
    await pic.upgradeCanister({ canisterId, wasm, upgradeModeOptions });
    await pic.startCanister({ canisterId });
    assert.equal(await actor.__iclens_drained(), false);
    const next = await actor[method](600n);
    assert(method === 'transfer' ? 'insufficient_funds' in next : 'Accepted' in next);
  });
}

test('Motoko hooks compile and retain the transfer balance across upgrade', async () => {
  const bytes = scratch('declined-payment', dir => {
    assert(run(dir, 'mops', ['--version']).stdout.includes('CLI ' + versions.toolchain.mops));
    const [actor] = blocks(canister, 'motoko', 'references/motoko.md');
    writeFileSync(join(dir, 'main.mo'), actor);
    const output = build(dir);
    assert(output.names.includes('canister_update transfer'));
    assert.equal(read(join(dir, 'main.mo')), actor);
    return output.bytes;
  });
  await upgrade(bytes, 'transfer');
});

test('Rust hooks and stable checkpoint survive an upgrade of the selected Wasm', async () => {
  const bytes = scratch(null, dir => {
    assert(run(dir, 'rustc', ['--version']).stdout.startsWith('rustc ' + versions.toolchain.rust + ' '));
    const cargo = `[package]
name = "shop"
version = "0.1.0"
edition = "2024"
[lib]
crate-type = ["cdylib"]
[dependencies]
ic-cdk = "=0.20.3"
candid = "=0.10.35"
serde = "=1.0.230"
ic-stable-structures = "=0.7.2"
`;
    writeFileSync(join(dir, 'Cargo.toml'), cargo);
    mkdirSync(join(dir, 'src'));
    const entry = join(dir, 'src/lib.rs');
    const source = `#[derive(candid::CandidType)]
struct Receipt { total_cents: u64 }
#[derive(candid::CandidType)]
enum PayReply { Accepted(Receipt), Declined(String) }
async fn ledger_fee() -> u64 { 0 }
${blocks(canister, 'rust', 'references/rust.md').join('\n')}
`;
    writeFileSync(entry, source);
    const config = json(join(import.meta.dirname, '../fixtures/declined-payment/iclens.yaml'));
    config.canisters = [{ name: 'shop', language: 'rust', package: 'shop', project: '.', entry: 'src/lib.rs', rust_checkpoint: true }];
    write(join(dir, 'iclens.yaml'), config);
    const { names, bytes } = build(dir, ['--strict']);
    for (const name of ['canister_update pay', 'canister_pre_upgrade', 'canister_post_upgrade']) assert(names.includes(name), name);
    assert.equal(read(entry), source);
    assert.equal(read(join(dir, 'Cargo.toml')), cargo);
    return bytes;
  });
  await upgrade(bytes, 'pay');
});

test('a local restore rolls back the shop record but leaves the external receipt intact', async () => {
  const { externalTransfer } = json(join(fixtures, 'canister-review/recovery.json'));
  const bytes = scratch('declined-payment', dir => {
    writeFileSync(join(dir, 'main.mo'), `persistent actor Shop {
  var receipt = "";
  var count = 0;
  public shared func record(id : Text) : async () { receipt := id; count += 1 };
  public query func latest() : async (Text, Nat) { (receipt, count) };
};`);
    return build(dir).bytes;
  });
  await withCanister(bytes, async (pic, canisterId, wasm) => {
    const journal = id => pic.createActor({ canisterId: id, idlFactory: ({ IDL: I }) => I.Service({
      record: I.Func([I.Text], [], []),
      latest: I.Func([], [I.Text, I.Nat], ['query']),
      __iclens_drained: I.Func([], [I.Bool], ['query']),
    }) });
    const shop = journal(canisterId);
    const ledgerId = await pic.createCanister();
    await pic.installCode({ canisterId: ledgerId, wasm });
    const ledger = journal(ledgerId);
    const snapshot = await pic.takeCanisterSnapshot({ canisterId });
    await ledger.record(externalTransfer.receipt);
    await shop.record(externalTransfer.receipt);
    const expected = [externalTransfer.receipt, 1n];
    assert.deepEqual(await shop.latest(), expected);
    await pic.stopCanister({ canisterId });
    await pic.loadCanisterSnapshot({ canisterId, snapshotId: snapshot.id });
    await pic.startCanister({ canisterId });
    const state = await pic.canisterStatus({ canisterId });
    assert('running' in state.status);
    assert.equal(Buffer.from(state.moduleHash).toString('hex'), digest(wasm));
    assert.deepEqual(await shop.latest(), ['', 0n]);
    const remote = await ledger.latest();
    assert.deepEqual(remote, expected);
    // Reconcile from the external record without issuing a second ledger update.
    await shop.record(remote[0]);
    assert.deepEqual(await shop.latest(), expected);
    assert.deepEqual(await ledger.latest(), expected);
    assert.equal(await shop.__iclens_drained(), false);
  });
});
