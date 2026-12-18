---
name: instrument-motoko-canister
description: "Add metrics, logs and traces to a Motoko canister with the icLens CLI and send them to an icLens Astelon. Covers the mops.toml and actor shape the CLI needs (moc 2.0.0, named persistent actor, shared updates with named result types), iclens init, doctor and build, deploying the instrumented Wasm with icp-cli, __iclensContext metrics and spans, and upgrades that change a sender (motoko_replace_senders). Use when a user wants observability, monitoring, telemetry, metrics, logs or traces for a Motoko canister, or mentions icLens, Astelon, iclens.yaml or __iclensContext. Do NOT use for Rust canisters (use instrument-rust-canister), for a sender that is built but not delivering (use check-telemetry-sender), or for general Motoko development (use the motoko and icp-cli skills)."
license: Apache-2.0
compatibility: "@iclens/cli >= 0.1.2, icp-cli >= 1.8.0, mops with moc 2.0.0, Node >= 24.22.2, macOS on Apple silicon or Linux x64"
metadata:
  title: "Instrument a Motoko Canister"
  category: Observability
  summary: "Add metrics, logs and traces to a Motoko canister and send them to your icLens Astelon."
  keywords: "observability, monitoring, telemetry, metrics, logs, traces, spans, icLens, Astelon, iclens.yaml, __iclensContext, instrument, Motoko canister, mops, persistent actor"
---

# Instrument a Motoko Canister with icLens

## What This Is

The icLens CLI (`@iclens/cli` on npm) builds an instrumented copy of a Motoko
canister. Your source files are not edited. The copy records every shared
update (calls, errors, instructions, latency), the canister's own status and
cycles, and any custom metrics, events and spans you add. It sends them to an
**Astelon**: an icLens observability canister that the user's team runs.

The build adds a set of `__iclens_*` methods to the canister's interface. A
sender only delivers after an Astelon Admin grants it.

## Prerequisites

- macOS on Apple silicon or Linux x64, Node 24.22.2 or newer
- Mops, with `moc = "2.0.0"` in `[toolchain]`
- icp-cli 1.8.0 or newer
- The Astelon's canister ID (the destination). Ask the user for it; it is shown
  in their Astelon. Never invent one.
- To see data arrive: an Astelon Admin who can add the canister as a sender

## Mistakes That Break Your Build

The `icp new` Motoko template needs four changes before it builds (pitfalls 1
to 4).

1. **The short `[canisters]` form in `mops.toml`.** `name = "src/main.mo"` is
   skipped, and `init` says
   `no supported Cargo or Mops canisters found`. Use the table form:
   `[canisters.<name>]` with `main = "src/main.mo"`.

2. **An anonymous actor.** `actor { … }` fails with
   `supported Motoko profile requires a named persistent actor`. Write
   `persistent actor Main { … }`. moc 2.0.0 warns that `persistent` is
   redundant. Keep it anyway, because the CLI requires it.

3. **An older moc.** With moc 1.x the bundled SDK does not parse
   (`syntax error [M0001]` in `iclens-sdk/src/Platform.mo`). Set
   `moc = "2.0.0"`.

4. **Keeping `--default-persistent-actors`.** moc 2.0.0 rejects that flag and
   prints its help text. Remove it from `[moc] args` before running `init`.
   If `init` already ran, it copied the flag into `iclens.yaml` as
   `moc_args`, so clear it there too. Re-running `init` refuses with
   `iclens.yaml already contains different setup`: edit the file, or delete
   it and run `init` again.

5. **Updates written as `public func`.** Only `public shared func` methods are
   instrumented. With none, the build stops with
   `no supported public shared Motoko updates found`.

6. **An unnamed result type.** `async ()` fails with
   `use a named Motoko result type for <method>`. Name it:
   `type Done = ();` and then `async Done`. `async Nat` and other named types
   work.

7. **Building `__iclensContext` code with mops or the `@dfinity/motoko`
   recipe.** The context exists only inside the CLI's build copy, so every
   build goes through `iclens build`. The same applies to the default recipe
   in `icp.yaml`, which installs an uninstrumented module and sends nothing.

8. **Changing a sender in an upgrade without draining it.** Changing a
   destination, or turning a signal on or off, traps the upgrade:
   `icLens sender configuration changed. Drain the affected senders or approve
   dropping their queues with motoko_replace_senders before upgrading.` Check
   `__iclens_drained` first.

9. **Expecting local data to reach a mainnet Astelon.** A canister on a local
   `icp` network cannot call a mainnet canister. Delivery needs both on the
   same network.

10. **Granting the wrong principal.** The sender grant names the
    **canister's** principal, not the developer's identity.

## Implementation

### 1. Shape the project

The examples call the canister `backend`. `icp new` names it after the
project, so use your canister's own name everywhere: `mops.toml`, `icp.yaml`,
`iclens build <name>` and `icp canister call <name>`.

`mops.toml`:

```toml
[toolchain]
moc = "2.0.0"

[canisters.backend]
main = "src/main.mo"
```

`src/main.mo`:

```motoko
persistent actor Main {
  var visits : Nat = 0;

  public query func greet(name : Text) : async Text {
    "Hello, " # name # "!"
  };

  public shared func recordVisit(name : Text) : async Nat {
    visits += 1;
    visits
  };
};
```

### 2. Install, initialise, check, build

```bash
npm install --save-dev @iclens/cli
npm exec -- iclens init --destination <astelon-canister-id>
npm exec -- iclens doctor
npm exec -- iclens build backend
```

`npm install` creates a `package.json` if the project has none. Add
`node_modules/` and `.iclens/` to `.gitignore`. `init`
prints nothing when it succeeds: open `iclens.yaml` to check it. The file is
JSON, which is valid YAML. Defaults: all three signals,
`flush_seconds: 60`, `min_severity: 13` (warnings and above),
`sample_rate_ppm: 100000` (10% of root traces). `doctor` lists the
instrumented updates and the added `__iclens_*` methods. Output goes to
`.iclens/artifacts/backend/`: `canister.wasm`, `canister.did`,
`canister.most` (stable signature) and `coverage.json`.

The build prints moc warnings with line numbers past the end of your file
(M0236 dot notation, M0239 unit binding, M0217 redundant `persistent`). They
come from the generated build copy. Ignore them; only errors matter.

### 3. Custom metrics, events and spans (optional)

`__iclensContext` is available inside every instrumented shared update. It
stays tied to the same request across an `await`, and you can pass it to a
helper:

```motoko
public shared func recordVisit(name : Text) : async Nat {
  visits += 1;
  __iclensContext.increment("visits_recorded", 1);
  let span = __iclensContext.startSpan("count");
  span.tag("visitor", name);
  span.end(false);
  visits
};
```

- `gauge(name, Int)` sets a level. `observe(name, Float, [Nat64])` takes at
  most 64 bounds.
- `emit(name, severity)` records an event: 17 and above is ERROR, 13 to 16
  WARN, below 13 INFO.
- `span.end(true)` marks the span rejected. A span ends once.
- Code outside a shared update, with `runtime_only: true`, uses
  `let op = iclensTelemetry.begin("operation")`, then `op.context`, and
  finally `op.end(#ok)` or `op.end(#rejected)`.

## Deploy & Test

In `icp.yaml`, delete the canister's `recipe:` block and put a script build
step in its place. Keep the schema comment at the top. icp-cli sets
`ICP_WASM_OUTPUT_PATH`, and `iclens build` writes the instrumented Wasm there,
with its Candid embedded:

```yaml
canisters:
  - name: backend
    build:
      steps:
        - type: script
          commands:
            - npm exec -- iclens build backend
```

```bash
icp network start -d
icp deploy
icp canister call backend recordVisit '("ada")'
```

### Upgrades

The persistent actor keeps application state, senders and queues across
upgrades. Before a deploy that changes a destination or a signal:

```bash
icp canister call backend __iclens_drained '()'   # (true) = nothing queued
```

If it returns `(true)`, or the user accepts losing what is queued, add the
key to the canister's entry in `iclens.yaml` for that deploy (it is not there
by default, and `doctor` does not show it):

```json
"canisters": [
  {
    "name": "backend",
    "language": "motoko",
    "motoko_replace_senders": true,
    ...
  }
]
```

The flag discards the old queue of each changed sender. Set it back to
`false` afterwards, so later changes are caught again. Unchanged senders keep
their queues and grants.

## Verify It Works

```bash
icp canister call backend __iclens_ready '()'
icp canister status backend          # copy the "Canister Id"
npm exec -- iclens status <canister-id> -- --network local
```

- `__iclens_ready` answers: the instrumented module is installed. `(false)`
  only means no sender is ready yet.
- `iclens status` takes a principal, not a name, and must run as a controller
  (add `--identity NAME` after `--` if needed). It prints one Candid line
  with three unlabelled records, in order: metrics, logs, traces. Before a
  grant, a mix is normal: `grant = #unknown` with `lifecycle =
  #unconfigured` for metrics and logs, and `#waitingForGrant` for traces.
  Spans are refused until the trace grant exists (`startRejected` rises), so
  custom spans do not appear yet.
- Upgrade check: change a method body, run `icp deploy`, and confirm the state
  was kept (a counter keeps counting).
- Delivery check, on the Astelon's network: an Admin adds the canister's
  principal under **Observability › Data connections › Add a sender**. After
  one flush (60 s by default) and an update call, the sender shows
  **Receiving**, and **Metrics** has series for the canister labelled
  `source="sdk"`. A successful deploy is not proof; that series is.

If delivery does not start, use the check-telemetry-sender skill.
