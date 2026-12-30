# Rust

The steps are in [SKILL.md](../SKILL.md). This file holds what is specific to
Rust.

## Before the first build

`iclens doctor` and `iclens build` name a missing toolchain. The package needs
`crate-type = ["cdylib"]`. Members of a Cargo workspace work.

The bundled SDK fixes the exact versions of `ic-cdk`, `candid` and `serde`. If
the project locks others, `build` stops with
`instrumentation would change an existing dependency` and prints three `cargo`
commands. Review the paths and package selection first. With permission,
temporarily add the bundled SDK by path, resolve the Wasm target with Cargo
metadata, then remove the temporary dependency. Compare the manifest with
the original and review the lockfile diff, including downgrades. Restore
unrelated settings if needed. Do not delete the lock file, and do not leave `iclens-sdk` in
`Cargo.toml`.

## What is recorded

Top-level `#[ic_cdk::update]` functions in the entry file, usually `src/lib.rs`.
`doctor` lists updates in other modules as uncovered. Queries, timers and
`inspect_message` are never recorded. An update with `manual_reply` or `decode_with`
blocks the build check, even when excluded. Stop and review compatibility
before changing its public behavior.

## Reply rules

The method must return `Result<T, E>`, or an enum with its own name, declared in
the entry file. For a `Result` the variants are `Ok` and `Err`. A variant holds
nothing or one value. The rule uses the wire name, so
`#[serde(rename = "declined")] Declined(String)` is `"variant": "declined"`.

`require an enum defined in the same file, or Result<T, E>` means the reply is
another type, such as an enum from another file or a `Result` with one type
parameter from a library. Do not change a public type for this. Use a hook where
the result is known instead.

## Hooks

`iclens build` adds the `iclens_sdk` crate to its own copy of the project. A
plain `cargo build` or `cargo test` then fails with
`cannot find module or crate iclens_sdk`, so tell the user before adding the
first hook. Keep logic that has unit tests in a crate without hooks.

```rust
#[ic_cdk::update]
async fn pay(cents: u64) -> PayReply {
    if cents == 0 {
        return PayReply::Declined("empty".into());
    }
    let total_cents = price(cents);
    let fee = iclens_sdk::in_span_async("ledger.fee", ledger_fee()).await;
    // ...
    save_order(total_cents);
    PayReply::Accepted(Receipt { total_cents })
}

#[iclens_sdk::instrument("order.price")]
fn price(cents: u64) -> u64 {
    cents + cents / 10
}

fn save_order(total_cents: u64) {
    // ... write the order to stable memory, then:
    iclens_sdk::increment("orders_saved", 1);
    iclens_sdk::emit("order.saved", 9, "pay");
}
```

| Call | Records |
| --- | --- |
| `increment(name, u64)` | A counter, stored with `_total` at the end |
| `gauge(name, i64)` | A level now |
| `observe(name, f64, &[f64])` | A distribution, with at most 64 bounds |
| `emit(name, severity, method)` | A log entry. `method` is the update's name |
| `in_span(name, \|\| …)`, `in_span_async(name, future).await` | A step of the request |

These counters take no labels. Put a short list of outcomes in the names.

## Keep the queue across upgrades

Inspect the existing stable layout and checkpoint generation first. The SDK
bundled with CLI 0.4.0 restores version 2 checkpoints for the same canister
and service. A version 1 checkpoint stops the upgrade. Preserve the old
binary and state, and plan a compatible transition with the owner. Never
rewrite a version, return `None` for unreadable data or discard pending sends.

Without this, each upgrade drops data that was not sent yet and starts the
sender again. Read back the trace allowlist after an upgrade. If it reset,
review the intended grants with the controller before restoring them.
Set `"rust_checkpoint": true` in the canister's entry in
`iclens.yaml`, and give the bytes a stable memory region of their own. With
`ic-stable-structures` 0.7:

```rust
use ic_stable_structures::memory_manager::{MemoryId, MemoryManager, VirtualMemory};
use ic_stable_structures::{DefaultMemoryImpl, StableCell};
use std::cell::RefCell;

type Memory = VirtualMemory<DefaultMemoryImpl>;

thread_local! {
    static MEMORY: RefCell<MemoryManager<DefaultMemoryImpl>> =
        RefCell::new(MemoryManager::init(DefaultMemoryImpl::default()));
    // An ID nothing else in the application uses, now or before.
    static ICLENS: RefCell<StableCell<Vec<u8>, Memory>> = RefCell::new(
        StableCell::init(MEMORY.with_borrow(|m| m.get(MemoryId::new(254))), Vec::new()),
    );
}

fn iclens_store_checkpoint(bytes: Vec<u8>) {
    ICLENS.with_borrow_mut(|cell| cell.set(bytes));
}

fn iclens_load_checkpoint() -> Option<Vec<u8>> {
    ICLENS.with_borrow(|cell| Some(cell.get().clone()).filter(|bytes| !bytes.is_empty()))
}
```

- If the canister has a `MemoryManager`, use that one with a free `MemoryId`.
  Never create a second one over the same memory.
- If it writes stable memory directly, ask where the bytes may go. Never
  overwrite existing data.
- Both functions, and any `pre_upgrade` and `post_upgrade`, must be synchronous
  and in the entry file.

Then use `iclens build --strict NAME` as the build step. It refuses to build
without the checkpoint or with uncovered methods.
