---
name: check-telemetry-sender
description: "Find out why an icLens-instrumented canister is not delivering metrics, logs or traces to its Astelon, and fix it. Covers iclens status, the __iclens_ready and __iclens_drained queries, every sender grant state, the Astelon's Data connections states (Receiving, Waiting for first data, Stale, Not checked), SeriesWriterActive, namespace and scope conflicts, cycles limits and what is never recorded. Use when an instrumented canister deployed but no data appears, a sender shows Waiting for first data or Stale, iclens status shows WaitingForGrant, or a user asks whether telemetry is working. Do NOT use to set up instrumentation (use instrument-rust-canister or instrument-motoko-canister) or for general canister errors unrelated to icLens."
license: Apache-2.0
compatibility: "@iclens/cli >= 0.1.2, icp-cli >= 1.8.0"
metadata:
  title: "Check a Telemetry Sender"
  category: Observability
  summary: "Work out why an instrumented canister's metrics, logs or traces are not arriving, and fix it."
  keywords: "telemetry not arriving, no data, sender, grant, WaitingForGrant, Receiving, Stale, Waiting for first data, SeriesWriterActive, iclens status, icLens, Astelon, troubleshooting, observability"
---

# Check a Telemetry Sender

## What This Is

An instrumented canister holds one **sender** per signal (metrics, logs,
traces). Each sender queues data and flushes it to the Astelon named in
`iclens.yaml`. The Astelon accepts it only if an Admin granted that
canister's principal. There are two ends to check: whether the canister is
sending, and whether the Astelon is accepting. Check both before changing
anything.

## Prerequisites

- `@iclens/cli` installed in the project (`npm ls @iclens/cli`)
- The canister's **ID** (a principal; `iclens status` does not accept names)
- A **controller** identity for the canister, for `iclens status`
- For the Astelon side: someone who can open the Astelon (Viewer to look,
  Admin to grant)

## Mistakes That Break Your Diagnosis

1. **Treating a successful deploy as proof.** Only a stored series for the
   canister labelled `source="sdk"` shows delivery.
2. **Checking too early.** A sender flushes every `flush_seconds` (60 by
   default) and only has data after something ran. Make an update call, wait
   one flush, then look.
3. **Testing with a query.** Queries, `inspect_message`, user timers and
   outgoing calls that are not listed in `iclens.yaml` are never recorded.
   Exercise an update method.
4. **Granting the developer's principal.** The grant must name the
   **canister's** principal.
5. **A local canister and a mainnet Astelon.** A canister on a local network
   cannot call a mainnet canister. Its senders never get past `Unknown` or
   `WaitingForGrant`. Test delivery on the Astelon's network.
6. **The Wasm the recipe built.** If `icp.yaml` still uses the
   `@dfinity/rust` or `@dfinity/motoko` recipe, the installed module is not
   instrumented. `__iclens_ready` then fails as an unknown method.
7. **Fixing `SeriesWriterActive` in application state.** It is a sender epoch
   problem, not a data problem (see the table).

## Implementation

### Step 1: is the instrumented module installed?

```bash
icp canister call <name> __iclens_ready '()' [-e ic]
```

| Result | Means | Do |
| --- | --- | --- |
| `(true)` | Instrumented, and a sender may write | Go to step 2 |
| `(false)` | Instrumented, no sender ready yet | Go to step 2 |
| Method not found | Not instrumented | Build with `iclens build` and deploy that Wasm (see the instrument skills) |

### Step 2: read the canister's senders

```bash
npm exec -- iclens status <canister-id>                        # mainnet
npm exec -- iclens status <canister-id> -- --network local     # local
```

Put `icp` options after `--` (`--identity NAME`, `--network NAME`). Rust
canisters print Rust debug output (`grant: WaitingForGrant`). Motoko
canisters print Candid (`grant = #waitingForGrant`). Read each signal's
`grant` first:

| Grant | Means | Fix |
| --- | --- | --- |
| `Unknown` | Not asked yet | Make an update call and wait one flush |
| `WaitingForGrant` | The Astelon answers, but this canister has no grant for the signal | An Admin adds the canister's principal as a sender (step 3) |
| `Granted` | May send | Go to the other fields below |
| `UnsupportedDestination` | The destination is not an Astelon store for this signal | Fix `destination` in `iclens.yaml`; check it is the Astelon's ID |
| `NamespaceRequired` (logs) | Granted in several log connections, none named | Set `logs_namespace` on the canister in `iclens.yaml`, rebuild, deploy |
| `ScopeRequired` (traces) | Granted in several trace scopes, none named | Set `traces_scope`, rebuild, deploy |
| `SessionExhausted` (logs) | The grant has no unused session left | An Admin revokes and grants again |
| `Fenced` (traces) | Refused as stale or unauthorized; rechecked on backoff | If it persists, an Admin rotates the grant |

Then check the other fields:

| Field | Means |
| --- | --- |
| metrics `lifecycle: Unconfigured` | No stream is set up yet. Normal before the first grant check. |
| metrics `lifecycle: Revoked` | The Astelon revoked this writer. An Admin grants the sender again. |
| metrics `lifecycle: Fenced` | The Astelon saw another writer or lost history for this sender (see SeriesWriterActive). |
| `last_refusal` / `last_diagnostic` not `None` | The Astelon refused the last batch. The text names why. |
| `quarantined: true` or non-zero | A batch was refused as never admissible and set aside. |
| `lost_observations`, `lost_records`, `lost_spans` above 0 | Data was dropped (buffer full or too old). Shorten `flush_seconds` or reduce volume. |
| `platform` list | Which platform groups run (`ok`) or are `disabled`. |
| traces `recording: false`, `start_rejected` rising | Spans are refused until the trace grant exists. |

Before an upgrade that changes a sender:

```bash
icp canister call <name> __iclens_drained '()'   # (true) = nothing queued
```

### Step 3: read the Astelon side

In the Astelon, under **Observability › Data connections**, open the
connection for the signal. Each sender shows a state:

| State | Points at | Usual cause |
| --- | --- | --- |
| **Receiving** | Nothing wrong | Data is being stored |
| **Waiting for first data** | The canister | Not deployed instrumented, no update calls yet, wrong destination, or a different network |
| **Stale** | The canister | Redeployed without instrumentation, out of cycles, stopped, or no longer doing the work |
| **Not checked** | Nobody yet | The Astelon has not read this sender's status. Wait. |

No row for the canister means there is no grant. An Admin chooses **Add a
sender** with the canister's principal. Metrics grants take a scope, logs the
connection's namespace, and traces the connection's scope. A grant gives the
Astelon no access to the canister, and it is reviewed and audited. Set limits
on the grant when adding it.

### SeriesWriterActive

A cold restart of a sender can report `SeriesWriterActive` when an older SDK
epoch still owns the writer for a series. Usually a Rust canister was
upgraded without a checkpoint.

- Rust: set `rust_checkpoint: true` and wire `iclens_store_checkpoint` and
  `iclens_load_checkpoint` (see instrument-rust-canister), so later upgrades
  keep the epoch.
- To start fresh on purpose: an Admin revokes and re-adds the sender grant.

### Cycles

Every flush is a call, and it wakes the canister. A canister that is frozen
or low on cycles cannot make it (`IC0207` on calls to it is the sign). Check
the balance with `icp canister status <name>` and top it up before anything
else. A `flush_seconds` of 300 costs less than 60. For more than about 1,000 log
records a second, use 15 seconds: the log buffer holds 65,536 records.

## Verify It Works

1. Make one update call to the canister.
2. Wait one flush (`flush_seconds`, 60 by default).
3. `iclens status` shows `Granted` for each signal, with no new
   `last_refusal`, and the lost counters stay flat.
4. The Astelon shows the sender as **Receiving**, and **Metrics** has a series
   for the canister labelled `source="sdk"`.

For an outside check that does not depend on the sender, set
`health_query: true` in `iclens.yaml`, rebuild, deploy, and point an
availability check at the public `__iclens_health` query.
