---
name: instrument-rust-canister
description: "Add metrics, logs and traces to a Rust canister with the icLens CLI and send them to an icLens Astelon. Covers iclens init, doctor and build, the Cargo.lock conflict with the bundled SDK, deploying the instrumented Wasm with icp-cli, custom metrics and spans, and keeping sender state across upgrades with rust_checkpoint. Use when a user wants observability, monitoring, telemetry, metrics, logs or traces for a Rust canister, or mentions icLens, Astelon, iclens.yaml or iclens_sdk in a Rust project. Do NOT use for Motoko canisters (use instrument-motoko-canister), for a sender that is built but not delivering (use check-telemetry-sender), or for general Rust canister development (use the icp-cli and stable-memory skills)."
license: Apache-2.0
compatibility: "@iclens/cli >= 0.1.3, icp-cli >= 1.8.0, Rust 1.99.1 with wasm32-unknown-unknown, Node >= 24.22.2, macOS on Apple silicon or Linux x64"
metadata:
  title: "Instrument a Rust Canister"
  category: Observability
  summary: "Add metrics, logs and traces to a Rust canister and send them to your icLens Astelon."
  keywords: "observability, monitoring, telemetry, metrics, logs, traces, spans, icLens, Astelon, iclens.yaml, iclens_sdk, instrument, Rust canister, rust_checkpoint"
---

# Instrument a Rust Canister with icLens

## What This Is

The icLens CLI (`@iclens/cli` on npm) builds an instrumented copy of a Rust
canister. Your source files are not edited. The copy records every update
method (calls, errors, instructions, latency), the canister's own status and
cycles, and any custom metrics, events and spans you add. It sends them to an
**Astelon**: an icLens observability canister that the user's team runs.

The build adds a set of `__iclens_*` methods to the canister's interface. A
sender only delivers after an Astelon Admin grants it.

## Prerequisites

- macOS on Apple silicon or Linux x64, Node 24.22.2 or newer
- Rust 1.99.1 with `rustup target add wasm32-unknown-unknown`
- icp-cli 1.8.0 or newer
- A standalone Cargo package with `crate-type = ["cdylib"]`. Cargo workspaces
  are not supported.
- The Astelon's canister ID (the destination). Ask the user for it; it is shown
  in their Astelon. Never invent one.
- To see data arrive: an Astelon Admin who can add the canister as a sender

The CLI does not install toolchains. `iclens doctor` names any that are missing.

## Mistakes That Break Your Build

1. **Building without aligning `Cargo.lock` first.** The bundled SDK pins exact
   versions (`ic-cdk =0.20.3`, `candid =0.10.35`, `serde =1.0.230`). A fresh
   `icp new` project locks older patch versions, and `iclens build` stops with
   `instrumentation would change an existing dependency of backend 0.1.0
   (ic-cdk 0.20.2 -> 0.20.3)`, followed by three `cargo` commands that align
   the lock. `iclens lock` stops the same way, so it is not the fix. Run the
   printed commands (see Implementation), then show the user the lock diff.

2. **Calling `iclens_sdk::…` and then building with `cargo build` or the
   `@dfinity/rust` recipe.** The SDK crate exists only in the CLI's build copy.
   A plain build fails with `cannot find module or crate iclens_sdk`. Once the
   canister is instrumented, every build goes through `iclens build`.

3. **Deploying the recipe's Wasm instead of the instrumented one.** With the
   default `@dfinity/rust` recipe in `icp.yaml`, `icp deploy` installs an
   uninstrumented module, and nothing is ever sent. Replace the recipe with a
   script step that runs `iclens build` (see Deploy & Test).

4. **Upgrading without `rust_checkpoint`.** Without it, sender state is
   recreated on every upgrade: anything queued is dropped and a cold restart
   can report `SeriesWriterActive`. `iclens doctor --strict` says
   `backend requires application-owned sender storage`. Wire the two callbacks
   below before the first production upgrade.

5. **Async or misplaced checkpoint callbacks.** `iclens_store_checkpoint` and
   `iclens_load_checkpoint` must be synchronous free functions in the entry
   module (`src/lib.rs` by default). An existing `pre_upgrade` or
   `post_upgrade` must also be synchronous.

6. **Expecting local data to reach a mainnet Astelon.** A canister on a local
   `icp` network cannot call a mainnet canister. Locally you can build, deploy
   and read sender status, but delivery needs the canister and the Astelon on
   the same network.

7. **Granting the wrong principal.** The sender grant names the **canister's**
   principal, not the developer's identity.

8. **Passing a canister name to `iclens status`.** It takes a principal:
   `iclens status backend` fails with `provide a canister principal`.

9. **A canister with only queries.** The `icp new` template has just a
   `greet` query, so `doctor` says `no supported Rust update methods found`.
   Add at least one `#[ic_cdk::update]` method.

10. **Expecting everything to be recorded.** Queries, `inspect_message`, user
    timers and outgoing calls that are not listed in `iclens.yaml` are not
    recorded.

## Implementation

### 1. Install and initialise

```bash
npm install --save-dev @iclens/cli
npm exec -- iclens init --destination <astelon-canister-id>
```

`npm install` creates a `package.json` if the project has none. Add
`node_modules/` and `.iclens/` (the build copy and artifacts) to
`.gitignore`. The examples call the canister `backend`; use your canister's
own name throughout.

`init` prints `wrote iclens.yaml for backend (rust)`, or
`iclens.yaml already set up for backend (rust)` when run again. It
discovers Cargo `cdylib` packages in the project root, its immediate
subfolders and `canisters/`, and writes `iclens.yaml`. It is JSON, which is
valid YAML. Add target names after the ID to select only some canisters.
`init` refuses to overwrite a different existing setup: edit `iclens.yaml`
instead.

Defaults: all three signals, `flush_seconds: 60`, `min_severity: 13`
(warnings and above), `sample_rate_ppm: 100000` (10% of root traces).

### 2. Align Cargo.lock with the SDK

When the lock is behind, `iclens build` prints these commands with the full
SDK path. Run them from the project root. They resolve once with the SDK
added, then remove it, and Cargo keeps the newer shared versions in the lock:

```bash
cp Cargo.lock Cargo.lock.before
cargo add iclens-sdk --path "$(npm root)/@iclens/cli/sdk/crates/iclens-sdk"
cargo metadata --format-version 1 --filter-platform wasm32-unknown-unknown > /dev/null
cargo remove iclens-sdk
diff Cargo.lock.before Cargo.lock; rm Cargo.lock.before
```

`Cargo.toml` ends unchanged. Only `Cargo.lock` moves. Show the user the
diff. Expect patch updates such as ic-cdk 0.20.2 → 0.20.3 and serde 1.0.228
→ 1.0.230, plus a few transitive crates (syn, quote, ic0). A second major
`syn` version can appear. Crates that already match the SDK do not move.

### 3. Store sender state across upgrades

Set `"rust_checkpoint": true` on the canister in `iclens.yaml`, then keep the
bytes in a stable memory region of their own. With `ic-stable-structures`
(`cargo add ic-stable-structures`, tested with 0.7.2):

```rust
use ic_stable_structures::memory_manager::{MemoryId, MemoryManager, VirtualMemory};
use ic_stable_structures::{DefaultMemoryImpl, StableCell};
use std::cell::RefCell;

type Memory = VirtualMemory<DefaultMemoryImpl>;

thread_local! {
    static MEMORY: RefCell<MemoryManager<DefaultMemoryImpl>> =
        RefCell::new(MemoryManager::init(DefaultMemoryImpl::default()));
    // A MemoryId the application does not use for anything else.
    static ICLENS_CHECKPOINT: RefCell<StableCell<Vec<u8>, Memory>> = RefCell::new(
        StableCell::init(MEMORY.with(|m| m.borrow().get(MemoryId::new(254))), Vec::new()),
    );
}

fn iclens_store_checkpoint(bytes: Vec<u8>) {
    ICLENS_CHECKPOINT.with(|c| c.borrow_mut().set(bytes));
}

fn iclens_load_checkpoint() -> Option<Vec<u8>> {
    ICLENS_CHECKPOINT.with(|c| {
        let bytes = c.borrow().get().clone();
        (!bytes.is_empty()).then_some(bytes)
    })
}
```

The checkpoint keeps only the sender. Application state survives an upgrade
only if it also lives in stable memory: a heap `thread_local` counter resets.
See the stable-memory skill.

If the canister already uses a `MemoryManager`, reuse it and pick an unused
`MemoryId`. Do not create a second `MemoryManager` over the same stable
memory. If it writes raw stable memory itself, ask the user where the bytes
should live. Never overwrite existing stable data.

The build calls the store callback after the application's own `pre_upgrade`
body, and the load callback after its `post_upgrade` body. `None` starts a
fresh sender, which is correct the first time. An unreadable checkpoint fails
the upgrade rather than dropping the queue.

### 4. Check, then build

```bash
npm exec -- iclens doctor --strict
npm exec -- iclens build --strict <target>
```

`doctor` lists the update methods it will instrument and the `__iclens_*`
methods it adds. Output goes to `.iclens/artifacts/<target>/`: `canister.wasm`,
`canister.did` and `coverage.json`. The Candid is generated from the code, so
a hand-written `.did` in the project is no longer used.

A `rust-objcopy … Library not loaded: libLLVM.dylib` warning comes from the
local Rust toolchain setup. If the build still exits 0, the Wasm is fine.

### 5. Custom metrics, events and spans (optional)

```rust
#[ic_cdk::update]
fn place_order(order: Order) -> OrderId {
    iclens_sdk::increment("orders_created", 1);
    iclens_sdk::observe("order_value", order.total as f64, &[10.0, 100.0, 1000.0]);
    // ...
}

#[iclens_sdk::instrument("settle")]
fn settle(id: OrderId) { /* runs in its own span */ }
```

- Counters gain a `_total` suffix: `orders_created` is stored as
  `orders_created_total`.
- `gauge(name, i64)` sets a level. `observe` takes at most 64 bounds.
- Keep high-cardinality values (user IDs, free text) out of metric names.
- `emit(name, severity, method)` records an event: 17 and above is ERROR,
  13 to 16 WARN, below 13 INFO. Events below `min_severity` are not sent.
- `in_span(name, || …)`, `in_span_async(name, fut).await` and
  `tag_span(handle, key, value)` add spans by hand.

## Deploy & Test

In `icp.yaml`, delete the canister's `recipe:` block and put a script build
step in its place. Keep the schema comment at the top. The recipe's
`candid`, `shrink` and `metadata` options go with it. For size, `iclens.yaml`
has per-canister `wasm_opt_args` and `gzip`. icp-cli sets
`ICP_WASM_OUTPUT_PATH`, and `iclens build` writes the instrumented Wasm there,
with its Candid embedded:

```yaml
canisters:
  - name: backend
    build:
      steps:
        - type: script
          commands:
            - npm exec -- iclens build --strict backend
```

Keep any `settings` or `init_args` the canister already had. Then:

```bash
icp network start -d
icp deploy
icp canister call backend <an_update_method> '(<args>)'
```

## Verify It Works

```bash
icp canister call backend __iclens_ready '()'
icp canister status backend          # copy the "Canister Id"
npm exec -- iclens status <canister-id> -- --network local
```

- `__iclens_ready` answers: the instrumented module is installed. `(false)`
  only means no sender is ready yet.
- `iclens status` must run as a controller (put `--identity NAME` after `--`
  if needed). It prints Rust debug output, with principals as byte arrays:
  search it for `grant:`. Before a grant, a mix is normal: metrics and logs
  `grant: Unknown` (metrics `lifecycle: Unconfigured`), traces
  `WaitingForGrant`.
- Custom metrics can be read locally before any grant:
  `icp canister call backend __iclens_read_metrics '()'` (as a controller).
- Upgrade check: run `icp deploy --mode upgrade`, call an update again, and
  confirm the application state and the sender counters carried over.
- Delivery check, on the Astelon's network: an Admin adds the canister's
  principal under **Observability › Data connections › Add a sender**. After
  one flush (60 s by default) and an update call, the sender shows
  **Receiving**, and **Metrics** has series for the canister labelled
  `source="sdk"`. A successful deploy is not proof; that series is.

If delivery does not start, use the check-telemetry-sender skill.
