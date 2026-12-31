---
name: instrument-icp-canister
description: "Use for icLens instrumentation and coverage checks in Rust and Motoko canisters. Make a temporary connect build permanent, compare and import iclens.yaml files, diagnose iclens check after a method rename or add reply_rules to count business outcomes. Covers iclens init, iclens build, iclens_sdk, __iclensContext and rust_checkpoint. For diagnosis of existing calls use investigate-iclens-application. Exclude general builds and stable memory programming."
license: Apache-2.0
compatibility: "Source setup requires @iclens/cli 0.6.0. Older build examples use 0.4.0. Node 24.22.2, icp-cli 1.8.0 and Rust with wasm32-unknown-unknown or Mops with moc 2.0.0."
metadata:
  title: "Instrument an ICP Canister"
  category: Observability
  summary: "Build icLens into a Rust or Motoko canister's normal release, record business outcomes, and keep coverage from slipping."
  keywords: "observability, monitoring, telemetry, metrics, logs, traces, spans, reply rules, icLens, Astelon, Cloud Engine, iclens.yaml, iclens_sdk, __iclensContext, rust_checkpoint, Rust canister, Motoko canister"
---

# Instrument an ICP Canister

## Start with embedded collection

For new work, confirm CLI 0.6 support and `iclens_report` on each receiver.
Use `iclens setup CODE --preview`, review the exact edits,
then apply the approved setup and run `iclens check`. The project's own
build now includes the iclens-report package. Look for `.iclens-source.json`.
Keep the normal build and deployment commands. Check the environment in
`icp.yaml`. A shared `ICLENS_COLLECTOR` may point to Astelon. The
`ICLENS_METRICS`, `ICLENS_LOGS` and `ICLENS_TRACES` overrides can name
standalone stores. Use `off` for an individual signal. Keep permissions at
the receiving store. A console pause can be undone by deployment.

- Refresh checked-in Candid interfaces and bindings after adding or removing
  the `__iclens_destinations` query. Use the project's own generation task.
- Build with the application's chosen Cargo features. If the installed CLI
  supports it, run `iclens check --wasm api=out/api.wasm` using the actual
  canister name and uncompressed project-relative file. Check the digest
  and exports. Review `update_not_exported` against the intended feature set.
  Keep compiler and timer entries in `runtime_updates` separate from business
  methods. Never enable local fault drills for a public build.
- Rust uses `iclens_report::start` at init and post-upgrade, the
  `destinations!` query and `#[iclens_report::update]`. For a Result,
  `#[iclens_report::update(count_errors)]` records an Err as a failure.
- Motoko includes the transient `IcLens` mixin and wraps updates in
  `await* measure`, or uses `Telemetry` with explicit finish on older compilers.
  Count returned error variants explicitly where the business outcome matters.
- Use `increment` and `gauge` for bounded business measures, `log` for safe
  events, `context` and `span` for explicit relationships, and `begin` and
  `finish` for outgoing call timing. Avoid customer data, credentials and
  unbounded labels. A trap can roll back observations. Queries are excluded.
- To link calls in the in-code SDK, agree on a trailing optional carrier and
  verify the receiving Candid and generated bindings first. Authorize the
  caller separately. Extract the parent with `Trace.extract` in Motoko or
  `Context::extract` in Rust. Create a server context, then a child client
  context for the next hop. Send `Trace.inject(client)` or `client.inject()`.
  Keep the contexts local across the await. Use `finishWithContext` or
  `finish_with_context` once per measured RPC with its immediate parent ID.
  Omit the automatic wrapper on that method to avoid duplicate measurements.
  Verify stored IDs, one log per completed RPC, and an unsampled control.
  Business events may add separate logs. Never use trace IDs as permissions.
- Start `iclens verify` before sending safe traffic after deployment. An upgrade
  discards unsent buffers. Confirm the next accepted batch. The lightweight
  sender has no checkpoint or reply-rule file.

The following build-copy instructions apply to projects that explicitly
use the older direct SDK.

## Direct build compatibility

`iclens build` compiles an instrumented copy of a canister, as `iclens.yaml`
says. Without any source change it records every supported update call: how
often and how long. Work through the steps in order.

It does not see every failure, so say this to the user:

- **An update that throws** is recorded as rejected. Only Motoko can do this.
- **A trap** is recorded as rejected in Rust when it comes after an `await`. An
  earlier trap, and any trap in Motoko, rolls back the call's own record.
  Separately, `platform_logs` can report aggregate trap counts. Read
  `icp canister logs` with permission for the trap text.
- **A reply such as `Err`, `#err` or `declined`** counts as replied in both
  languages. Only an error selector (`Err` or `err`) can use `failed: true`.
  Other variants can have counters without becoming rejections.
- **Failed downstream calls** need instrumentation. In Motoko only calls
  selected by `outgoing` or `reuse_outgoing` are covered.
- **Update coverage and reply rules differ.** A Motoko update returning
  unit can be covered without a named variant. Only add a variant rule
  when the method has the corresponding result type.

In JSON and configuration the signals are `metrics`, `logs` and `traces`. Tell
the user **Performance**, **Logs** and **Requests**.

Before step 1, read the file for the canister's language:
[Rust](references/rust.md) or [Motoko](references/motoko.md).

## Rules

1. **Reply rules before source changes.** Most business outcomes need no code.
2. **Never record secrets or personal data**, in any name, attribute or log.
3. **Only values from a short list you wrote yourself** may be attributes.
   Anyone can call a public method and choose its arguments.
4. **Never reinstall** a canister to fix an upgrade. It erases its state.
5. **Ask before deploying**, and never edit where data is sent without asking.

Read the project and the CLI's output before asking anything.

## Step 1: Make it part of the normal build

```bash
npm exec --no -- iclens --version
```

Check the project lock and supported version. Ask before changing packages.
After `iclens connect` identify the folder used for the approved release.
The largest N may belong to another environment. Check the target IDs,
network and destinations against the reviewed manifest first. Read `network`
from the manifest. The CLI rejects this field in `iclens.yaml`.

```bash
npm exec --no -- iclens init --from .iclens/connect-N/iclens.yaml --json
```

This imports a parsed setup. Compare targets, destinations per signal,
sampling, exclusions, reply rules and trace links by value. Formatting may
change. On `iclens.yaml already contains different setup` show the differences
and preserve both files until the user chooses. Stop on legacy storage
selectors and request a fresh compatible setup. Never transplant them.

**Without a connect folder**, use the `iclens.yaml` that is there. If there is
none, ask for a setup code from the console and use
`connect-iclens-application`. It works for every destination. If they already
have the ID of one store or Astelon for everything, this works too:

```bash
npm exec --no -- iclens init --destination CANISTER_ID --json
```

On discovery failure inspect workspace membership, package paths, entry
files and the selected project root before suggesting changes. Keep
`iclens.yaml` under version control and ignore `.iclens/` and `node_modules/`.
Only edit project-wide settings or commit when in scope. Confirm that each
destination grants the deployed producer access.

Then make `iclens build NAME` the canister's build step in `icp.yaml`, in place
of its `recipe` or old steps. Keep its other settings:

```yaml
canisters:
  - name: shop
    build:
      steps:
        - type: script
          commands:
            - npm exec --no -- iclens build shop
```

The Wasm goes to `ICP_WASM_OUTPUT_PATH`, which ICP CLI sets. Each step builds
one name. A step in a separate `canister.yaml` runs in that folder, so go to
the project root first:
`sh -c 'cd ../.. && npm exec --no -- iclens build shop'`. If the old steps did more
than compile, such as optimising or adding metadata, preserve them and their order. Review any incompatible step with the owner.

Check it with `npm exec --no -- iclens doctor` and then `icp build NAME`. Verify
the artifact selected for release contains the expected update exports and
sender methods. Compare the original build's Cargo features and conditional
exports with the actual Wasm. Source coverage can include a method compiled
out of the release. Stop on a mismatch. Keep test-only methods out of production.

## Step 2: Record business outcomes from replies

Performance counts successful and rejected calls. A decline returned as
a normal reply contributes to successful calls by default. This says how
that outcome is counted. Never infer that a method cannot fail or that
all traps are recorded. Use Performance counters for business totals.
Sampled Requests can illustrate a case but cannot establish a total.

Read the reply type of every update `doctor` lists. Count each business
refusal and only the successes the user needs. Set `reply_rules` on the
canister's entry under `canisters` for supported variants. Rust requires a
unit variant or one unnamed payload. For inline named fields such as
`Paid { amount: u64 }`, use a hook at the confirmed outcome. Preserve the
public reply type.

```json
[
  {
    "method": "pay",
    "variant": "declined",
    "counter": "payments_declined"
  },
  {
    "method": "pay",
    "variant": "accepted",
    "counter": "payments_accepted_cents",
    "field": "total_cents"
  }
]
```

For counts alone, omit events and attributes. If requested, add an
`event` such as `payment.declined` with `severity` 13 or a fixed span
attribute such as `{"payment.outcome": "declined"}`. Never record the
free-text reason.

- `variant` is the name in the Candid interface. For Motoko `#err`, write
  `"variant": "err"`. The CLI rejects the leading `#`.
- `counter` adds 1, or the value of `field`, a `Nat64` in the variant's record.
  It is stored with `_total` at the end.
- `event` is a log entry linked to the request. `severity` 9 is information,
  13 a warning, 17 an error. Below `min_severity` it is not sent, and
  `init --destination` sets that to 13.
- `span_attributes` are fixed texts of letters, digits, `.`, `-` and `_`.
- One rule for each method and variant, 32 for each canister.

`doctor` lists each rule it accepted. The reference explains its refusals.

**Then choose which `Err` replies are failures.** For a method that returns
`Err` or `#err`, this rule makes that reply count as rejected. The CLI
refuses `failed: true` on other selectors such as `declined`:

```json
{ "method": "pay", "variant": "Err", "failed": true }
```

This contributes to **Requests fail** if that alert is configured. It does
not enable an alert. Ask whether this outcome should wake someone up.

- **Yes, set `failed`:** the canister could not do its job, for example a ledger
  call failed or storage is full.
- **No, use `counter` or `event`:** the caller was told no in everyday use, for
  example not found, wrong input or too little balance.
- **Both kinds in one `Err`:** the rule cannot tell them apart. Leave `failed`
  off and record the real failures with a hook (step 3).

Show the user the list of methods with your reason for each, and let them
decide. In Rust the record keeps the name of the error's variant, if the error
is an enum in the entry file. Otherwise, and in Motoko, it says `_OTHER`. The
error's text is never recorded.

## Step 3: Add hooks only for what replies cannot show

Use the hooks in the reference for:

- **an internal step** whose time or failure matters: open a span around it
- **a committed outcome** that no reply shows, such as work in a loop or a
  batch: add a counter where the state change is final

**Count each outcome once, at one authoritative place.** If a reply rule counts
accepted payments, do not also count them in the code. Count beside the state
change, after any `await` it depends on. A trap rolls back only the current
message segment. Earlier commits across an `await` can survive.

A canister may have 64 metric names of its own. The Rust and Motoko
counter and gauge hooks take no custom labels. For a few distinct
outcomes, choose fixed metric names within that budget.

For a traced call, pair `outgoing: ["stock.reserve"]` on the caller with
`incoming: ["reserve"]` on exactly one receiving canister. Match the actual
binding and method. Check caller and receiver together before changing a
public signature or a context already in use. Upgrade the receiver first.
It starts its own trace unless a controller authorizes this caller for the
method. The controller reads the receiver's current policy with
`npm exec --no -- iclens trace-access get RECEIVER_ID -- --network NETWORK --identity CONTROLLER`.
Use the deployed principal. Preserve the revision and unrelated grants in
the replacement file. Only after explicit approval of the network, receiver,
method, caller and complete policy should the controller run
`npm exec --no -- iclens trace-access set RECEIVER_ID FILE -- --network NETWORK --identity CONTROLLER`.
Read back the allowlist after every upgrade. A Rust receiver without an SDK
checkpoint can lose these grants. Before generating a test request, have a
controller check `__iclens_ready` on each instrumented canister. Even at 100%
sampling, a sender still waiting for its trace grant can miss the first call.
If readiness stays false, use `check-telemetry-sender`. In Requests, open a
sampled call. Match the client step to its server child in the same trace.
Receiving all signals or sampling every root cannot join independent traces.
If a request appears only under All applications, check whether several
canisters report the same service name. Use distinct service names for
separate instances sharing a store. Verify the target and artifact mapping
before rebuilding. A shared name alone cannot identify the sender.

A stopped receiver cannot report a server step. Look for the caller's
rejected step even if it returned a normal reply such as `pending`. On
recovery check the original operation ID and committed effects before any
retry. A missing reply alone cannot tell you whether the write committed.
Keep an uncertain operation unresolved until the application confirms its
outcome. Reuse an ID for a retry only if the application guarantees idempotency.

## Step 4: Keep values bounded

Attributes, event names and metric names must come from a fixed set in the
code. Turn a caller's value into a category before you record it:

```motoko
span.tag("transfer.size", if (amount < 100) "small" else "large");
```

Never use names, principals, account or order numbers, free text or another
canister's error messages. Each new value costs storage, and a stranger can
send as many as they like. The same goes for text the canister prints, because
it may be collected as logs.

## Step 5: Check Cloud Engine compatibility

Run this if the canister, or a canister it calls, is on a Cloud Engine or may
move to one. It is offline and changes nothing:

```bash
npm exec --no -- iclens engine check
```

Exit 0 means nothing found, 1 invalid input, 2 review and 3 a blocker. Explain
each finding. `Review` often means the check could not follow the code: read
that line yourself. A clear source check cannot confirm placement or a
migration. Use `prepare-iclens-cloud-engine` for placement preflight and
reviewed adaptations. Keep instrumentation on the selected release artifact.

The engine pays for its canisters, so their own balance can be zero. Never add
an alarm on cycles or runway for them. It would always fire. Use response time,
a business counter or, for Motoko, rejected calls.

## Step 6: Keep the coverage

If a baseline exists, run `npm exec --no -- iclens check` first. On
`lost_coverage` compare the former method with the current source, including
possible renames. Keep the baseline until the change is explicitly accepted.
For a new or approved baseline use

```bash
npm exec --no -- iclens check --write
```

Read `iclens.coverage.json` with the user, above all `uncovered_updates`: those
methods are not recorded. Review its diff and propose this CI step after the package
install. It needs no compiler and does not build:

```bash
npm exec --no -- iclens check
```

It fails when a covered method, reply rule, signal or trace link was lost, a
destination changed, or `icp.yaml` or `dfx.json` no longer builds the canister
with `iclens build` (`build_not_instrumented`). For that last one, restore the
build step from step 1. If a change was intended, review the revised baseline with the owner. Never overwrite it only to make CI pass.

Verify the build step before writing the baseline. A pre-existing
`build_not_instrumented` can be grandfathered in. `build_unknown` is only
a note with exit 0. Check what the script, Makefile or custom recipe runs. Read the file it names, and tell the user whether it runs
`iclens build` for that canister.

## Project notes

If asked to document this in project instructions, record the normal build,
coverage command and data limits in the existing guide. Avoid creating a
second guide or changing unrelated instructions.

## Release and confirm

Test an upgrade on a local network first: the application's state must survive
it. Check pending telemetry and configuration compatibility as well. Then show the user what changed and let them deploy as they normally do. A
deployment does not prove that data arrives. Use `check-telemetry-sender`.

## External observability tools are optional

The instrumented canister sends metrics, logs and traces directly to the
configured icLens stores or Astelon. The standard setup needs no external
collector or OTLP. Read Performance, Logs and Requests in icLens.

Only configure external tools if the developer asks. For Grafana dashboards
or Prometheus scrapes, see `iclens-grafana-and-prometheus`. If the developer
already runs an OpenTelemetry Collector, leave it in place for their other
services. The standard icLens setup does not accept OTLP from it.
