---
name: instrument-icp-canister
description: "Use for automatic, manual or mixed icLens instrumentation in Rust and Motoko canisters. Check built Wasm, link cross-canister traces and record business outcomes. Diagnose iclens check after a method rename. For diagnosis of existing calls use investigate-iclens-application. Exclude general builds and stable memory programming."
license: Apache-2.0
compatibility: "Source setup requires @iclens/cli 0.6.0. Node 24.22.2, icp-cli 1.8.0 and Rust with wasm32-unknown-unknown or Mops. Motoko examples use moc 2.3.1. Setup also supports moc 2.0.0."
metadata:
  title: "Instrument an ICP Canister"
  category: Observability
  summary: "Build icLens into a Rust or Motoko canister's normal release, record business outcomes, and keep coverage from slipping."
  keywords: "icLens, traces, metrics, logs, iclens-report, Rust, Motoko, context propagation, service instrumentation, SDK, Astelon"
---

# Instrument an ICP Canister

## Start with embedded collection

Confirm CLI 0.6 support and `iclens_report` on each receiver.
For automatic setup use `iclens setup CODE --preview`, review the exact
edits, then apply the approved setup and run `iclens check`. The project's
own build now includes iclens-report. Look for `.iclens-source.json`.
For fully manual instrumentation, start with the language guide below.
Keep the normal build and deployment commands. Check the environment in
`icp.yaml`. A shared `ICLENS_COLLECTOR` may point to Astelon. The
`ICLENS_METRICS`, `ICLENS_LOGS` and `ICLENS_TRACES` overrides can name
standalone stores. Use `off` for an individual signal. Keep permissions at
the receiving store. A console pause can be undone by deployment.

- Refresh checked-in Candid interfaces and bindings after adding or removing
  the `__iclens_destinations` query. Use the project's own generation task.
- Build with the application's chosen Cargo features. Run `iclens check --wasm api=out/api.wasm` using the actual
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
- Automatic timing measures updates independently. To link calls,
  agree on a trailing optional carrier and
  verify the receiving Candid and generated bindings first. Authorize the
  caller separately. Extract the parent with `Trace.extract` in Motoko or
  `Context::extract` in Rust. Create a server context, then a child client
  context for the next hop. Send `Trace.inject(client)` or `client.inject()`.
  Keep the contexts local across the await. Use `finishWithContext` or
  `finish_with_context` once per measured RPC with its immediate parent ID.
  Omit the automatic wrapper on that method to avoid duplicate measurements.
  With logs and traces enabled, test a sampled call on a disposable replica.
  Verify a shared trace ID, each immediate parent ID and one completion log
  per RPC. Business events may add separate logs. An unsampled call can
  still produce unlinked logs. Never use trace IDs as permissions.
- After deployment, start `iclens verify` before sending safe traffic for
  targets in the journal. An upgrade discards unsent buffers. Confirm the
  next accepted batch and verify application state independently.

## Choose automatic, manual or mixed coverage

- **Automatic.** Preview setup at the application root. Confirm every
  canister, method and destination before applying. Review generated
  locks, bindings and lifecycle hooks, then test the normal build.
- **Manual.** Use the [Rust](references/rust.md) or
  [Motoko](references/motoko.md) package from the project-local CLI.
  Add one measurement for each desired update. Preserve existing
  initialization, upgrade behavior, authorization and reply types.
- **Mixed.** Use automatic timing on the covered methods. Add bounded
  business counters at the point where a result is decided. Record only
  once for a committed outcome. For explicit RPC propagation, use one
  manual completion per call. The CLI checks for automatic wrappers on
  journaled targets. Plan fully manual canisters separately and verify
  them directly. Never add duplicate timing to make a source check pass.
  A source check can pass after adding counters while removal still
  refuses the changed file. Preserve manual work, review the journal
  and get approval before reconciling files or removing setup.

A transport success can contain a declined payment. Count declines
separately. Increment the settled amount once for an accepted transfer,
using a fixed unit and bounded values. Exercise a successful call, a
decline and a replay on a disposable replica. Verify the total stays
unchanged after the replay. Never record the account, amount as a label,
raw arguments or exception text.

For a review, this example describes two counters to implement in source.
It is a measurement plan. Never pass it to the CLI or insert it into a manifest.

```json
[
  { "method": "pay", "variant": "declined", "counter": "payments_declined" },
  { "method": "pay", "variant": "accepted", "field": "total_cents", "counter": "payments_accepted_cents" }
]
```

## Choose the routes

Set durable routes under the intended environment in `icp.yaml`. Replace
both placeholders with verified receiver principals. This example sends
metrics to Astelon, logs to Lumera and disables traces for this canister.

```yaml
environments:
  - name: local
    network: local
    settings:
      shop:
        environment_variables:
          ICLENS_COLLECTOR: "WORKSPACE_ID"
          ICLENS_LOGS: "LUMERA_ID"
          ICLENS_TRACES: "off"
          OTEL_SERVICE_NAME: "shop"
```

If a signal has no valid destination it stays off. Changing the destination
discards its pending batch. An in-flight report can complete. Pause all
three with `OTEL_SDK_DISABLED=true`. Check the installed environment after
redeploying. Grant only the sending principal the intended write permission.

## Check the result

Run the project's tests and ordinary release build. Compare the public
interface and module size, verify exports and confirm the installed hash.
The CLI checks a setup journal. For a fully manual integration without
a journal, inspect the built module and query receiver arrivals directly.
Start from a baseline and generate approved synthetic activity. Read back
the exact values and look for duplicates. Verify sampled traces and log
links with controlled sampling locally. Confirm that an unsampled request
does not create sampled spans. Report any remaining gap by signal and
canister. Use the Cloud Engine preparation skill before a placement change.
