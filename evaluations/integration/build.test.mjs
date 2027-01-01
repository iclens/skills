// Compile the examples exactly as shipped, using only local compilers and caches.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { digest, fixtures, json, read, root, run, scratch } from '../lib/project.mjs';
import { versions } from '../lib/catalog.mjs';
import { blocks, canister } from '../lib/examples.mjs';
import { withCanister } from './local-canister.mjs';

const sdk = join(root, 'node_modules/@iclens/cli/sdk');

function motoko(dir, actor) {
  const { MOC_REPORT, MOPS_PACKAGES } = process.env;
  assert(MOC_REPORT && MOPS_PACKAGES, 'Set MOC_REPORT and MOPS_PACKAGES');
  assert(run(dir, MOC_REPORT, ['--version']).stdout.includes('compiler ' + versions.toolchain.reportMoc));
  writeFileSync(join(dir, 'main.mo'), actor);
  const out = run(dir, MOC_REPORT, ['--release', '--package', 'core', join(MOPS_PACKAGES, 'core@2.6.2/src'),
    '--package', 'iclens-report', join(sdk, 'packages/motoko-thin/src'), 'main.mo', '-o', 'shop.wasm']);
  assert.equal(out.status, 0, out.stderr);
  return readFileSync(join(dir, 'shop.wasm'));
}

async function exercise(bytes, rust) {
  const names = WebAssembly.Module.exports(new WebAssembly.Module(bytes)).map(e => e.name);
  assert(names.includes('canister_update pay'));
  assert.equal(names.filter(n => n === 'canister_query __iclens_destinations').length, 1);
  await withCanister(bytes, async (pic, canisterId, wasm) => {
    const actor = pic.createActor({ canisterId, idlFactory: ({ IDL: I }) => I.Service({
      pay: I.Func([I.Nat64], [rust ? I.Variant({ Ok: I.Nat64, Err: I.Text }) : I.Nat64], []),
    }) });
    assert.deepEqual(await actor.pay(600n), rust ? { Ok: 600n } : 9400n);
    assert.deepEqual(await actor.pay(rust ? 0n : 9500n), rust ? { Err: 'zero' } : 9400n);
    await pic.upgradeCanister({ canisterId, wasm, upgradeModeOptions: {
      skip_pre_upgrade: [], wasm_memory_persistence: rust ? [] : [{ keep: null }],
    } });
    assert.deepEqual(await actor.pay(400n), rust ? { Ok: 400n } : 9000n);
  });
}

test('published Motoko mixin keeps application data across an upgrade', async () => {
  const [actor] = blocks(canister, 'motoko', 'references/motoko.md');
  await exercise(scratch(null, dir => motoko(dir, actor)), false);
});

test('published Rust update distinguishes a Result error across upgrades', async () => {
  const bytes = scratch(null, dir => {
    assert(run(dir, 'rustc', ['--version']).stdout.startsWith('rustc ' + versions.toolchain.rust));
    const [source] = blocks(canister, 'rust', 'references/rust.md');
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src/lib.rs'), source);
    writeFileSync(join(dir, 'Cargo.toml'), `[package]
name = "shop"
version = "0.1.0"
edition = "2024"
[lib]
crate-type = ["cdylib"]
[dependencies]
ic-cdk = "=0.20.3"
candid = "=0.10.35"
iclens-report = { path = ${JSON.stringify(join(sdk, 'crates/iclens-report'))} }
`);
    const out = run(dir, 'cargo', ['build', '--offline', '--target', 'wasm32-unknown-unknown',
      '--target-dir', join(dir, 'target'), '--release'], { timeout: 300_000 });
    assert.equal(out.status, 0, out.stderr.slice(-1400));
    return readFileSync(join(dir, 'target/wasm32-unknown-unknown/release/shop.wasm'));
  });
  await exercise(bytes, true);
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
    return motoko(dir, read(join(dir, 'main.mo')));
  });
  await withCanister(bytes, async (pic, canisterId, wasm) => {
    const journal = id => pic.createActor({ canisterId: id, idlFactory: ({ IDL: I }) => I.Service({
      record: I.Func([I.Text], [], []),
      latest: I.Func([], [I.Text, I.Nat], ['query']),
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
  });
});
