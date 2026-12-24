---
name: instrument-icp-canister
description: "Make icLens instrumentation a lasting part of a Rust or Motoko canister: keep the setup from iclens connect or start one with iclens init, build with iclens build on every release, turn typed replies into business outcomes with reply rules, add hooks for internal steps and committed results, keep attributes bounded, check Cloud Engine compatibility, and guard coverage in CI with iclens check. Works wherever the data is stored: an Astelon, stores on a Cloud Engine or separate stores. Use when a user wants lasting monitoring, custom metrics, logs, events or spans in a canister, mentions iclens.yaml, iclens_sdk, __iclensContext or rust_checkpoint, or asks to keep a connect build. Do NOT use for a first look from an ic1_ setup code (use connect-iclens-application), for a website (use instrument-icp-frontend), or when a build is deployed and data is missing (use check-telemetry-sender)."
license: Apache-2.0
compatibility: "The latest @iclens/cli, Node 24, icp-cli >= 1.8.0; Rust with wasm32-unknown-unknown, or Mops with moc 2.0.0"
metadata:
  title: "Instrument an ICP Canister"
  category: Observability
  summary: "Build icLens into a Rust or Motoko canister's normal release, record business outcomes, and keep coverage from slipping."
  keywords: "observability, monitoring, telemetry, metrics, logs, traces, spans, reply rules, icLens, Astelon, Cloud Engine, iclens.yaml, iclens_sdk, __iclensContext, rust_checkpoint, Rust canister, Motoko canister"
---

# Instrument an ICP Canister

## What This Is

`iclens build` compiles an instrumented copy of a canister, as `iclens.yaml`
says. Without any source change it records every supported update call: how
often and how long. Work through the steps in order.

It does not see every failure, so say this to the user:

- **An update that throws** is recorded as rejected. Only Motoko can do this.
- **A trap** is recorded as rejected in Rust when it comes after an `await`. An
  earlier trap, and any trap in Motoko, leaves no record. Read
  `icp canister logs`, or turn on `platform_logs`.
- **A reply such as `Err`, `#err` or `declined`** counts as replied in both
  languages, until a reply rule says otherwise (step 2).
- **A failed call to another canister** is recorded in both languages.

In JSON and configuration the signals are `metrics`, `logs` and `traces`. Tell
the user **Performance**, **Logs** and **Request details**.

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

Compare it with `npm view @iclens/cli version`. If it is missing or older, ask to
run `npm install --save-dev @iclens/cli@latest`, then check
again.

**After `iclens connect`**, keep the setup the user already reviewed. Use the
highest N in `.iclens/`:

```bash
npm exec -- iclens init --from .iclens/connect-N/iclens.yaml --json
```

This copies the file unchanged to `iclens.yaml`, with its destinations, logs
namespace, trace scope and sampling. If it says
`iclens.yaml already contains different setup`, nothing was written. Show the
user the differences and let them choose. Do not delete either file.

**Without a connect folder**, use the `iclens.yaml` that is there. If there is
none, ask for a setup code from the console and use
`connect-iclens-application`. It works for every destination. If they already
have the ID of one store or Astelon for everything, this works too:

```bash
npm exec -- iclens init --destination CANISTER_ID --json
```

If it says `cannot discover NAME`, as it does for `src/NAME`, run it in that
folder, move `iclens.yaml` to the project root and set `project` to `src/NAME`.

Commit `iclens.yaml`, and add `.iclens/` and `node_modules/` to `.gitignore`.
Each destination must also grant the canister access as a sender. A setup code
arranges that. Otherwise the user adds it in the console.

Then make `iclens build NAME` the canister's build step in `icp.yaml`, in place
of its `recipe` or old steps. Keep its other settings:

```yaml
canisters:
  - name: shop
    build:
      steps:
        - type: script
          commands:
            - npm exec -- iclens build shop
```

The Wasm goes to `ICP_WASM_OUTPUT_PATH`, which ICP CLI sets. Each step builds
one name. A step in a separate `canister.yaml` runs in that folder, so go to
the project root first:
`sh -c 'cd ../.. && npm exec -- iclens build shop'`. If the old steps did more
than compile, such as optimising or adding metadata, ask before dropping them.

Check it with `npm exec -- iclens doctor` and then `icp build NAME`.

## Step 2: Record business outcomes from replies

By default a declined payment counts as a successful call, because the canister
replied. Read the reply type of **every** update `doctor` lists. For each
variant that is a business refusal, add a rule. Add one for a success only if
the user needs that number. No source change is needed:

```json
"reply_rules": [
  {
    "method": "pay",
    "variant": "declined",
    "counter": "payments_declined",
    "event": "payment.declined",
    "severity": 13,
    "span_attributes": { "payment.outcome": "declined" }
  },
  {
    "method": "pay",
    "variant": "accepted",
    "counter": "payments_accepted_cents",
    "field": "total_cents"
  }
]
```

This goes in the canister's entry under `canisters`.

- `variant` is the name in the Candid interface.
- `counter` adds 1, or the value of `field`, a `Nat64` in the variant's record.
  It is stored with `_total` at the end.
- `event` is a log entry linked to the request. `severity` 9 is information,
  13 a warning, 17 an error. Below `min_severity` it is not sent, and
  `init --destination` sets that to 13.
- `span_attributes` are fixed texts of letters, digits, `.`, `-` and `_`.
- One rule for each method and variant, 32 for each canister.

`doctor` lists each rule it accepted. The reference explains its refusals.

**Then choose which `Err` replies are failures.** For a method that returns
`Err` or `#err`, one rule makes such a call count as rejected:

```json
{ "method": "pay", "variant": "Err", "failed": true }
```

It turns on the "Rejected requests" alert and adds an error to Logs, so ask of
each method: would someone want to be woken by this?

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
change, after any `await` it depends on. A trap then undoes both.

A canister may have 64 metric names of its own.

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
npm exec -- iclens engine check
```

Exit 0 means nothing found, 1 invalid input, 2 review and 3 a blocker. Explain
each finding. `Review` often means the check could not follow the code: read
that line yourself.

The engine pays for its canisters, so their own balance can be zero. Never add
an alarm on cycles or runway for them. It would always fire. Use response time,
a business counter or, for Motoko, rejected calls.

## Step 6: Keep the coverage

```bash
npm exec -- iclens check --write
```

Read `iclens.coverage.json` with the user, above all `uncovered_updates`: those
methods are not recorded. Commit the file, and add this to CI after the package
install. It needs no compiler and does not build:

```bash
npm exec -- iclens check
```

It fails when a covered method, reply rule, signal or trace link was lost, a
destination changed, or `icp.yaml` or `dfx.json` no longer builds the canister
with `iclens build` (`build_not_instrumented`). For that last one, restore the
build step from step 1. If a change was intended, run `--write` again and commit
the difference. Never do that only to make CI pass.

`build_unknown` is not a pass. The check cannot see what a script, a Makefile or
an own recipe runs. Read the file it names, and tell the user whether it runs
`iclens build` for that canister.

## Step 7: Tell the next agent

Append this to the project's `AGENTS.md` or `CLAUDE.md`, whichever it has. If
it has neither, create `AGENTS.md`. Leave out the site if there is none.

```markdown
## icLens

This project is instrumented with icLens. Canisters are built with
`iclens build`, from `iclens.yaml`. The site's names are in
`iclens.catalog.json`.

- Use the `instrument-icp-canister` skill for canisters and
  `instrument-icp-frontend` for the site.
- To find out why it is slow or failing, use the
  `investigate-iclens-application` skill.
- Run `npm exec -- iclens check` after changing canister methods, build steps
  or `iclens.yaml`. After changing `iclens.catalog.json`, run the catalog check
  that the site's skill describes.
- Never put personal data or a caller's text in a name, attribute or log.
```

## Release and confirm

Test an upgrade on a local network first: the application's state must survive
it. Then show the user what changed and let them deploy as they normally do. A
deployment does not prove that data arrives. Use `check-telemetry-sender`.

## Collectors, Grafana and Prometheus

- icLens does not accept OTLP yet, so an OpenTelemetry Collector cannot send it
  any signal. Keep the Collector for other services.
- Performance can be read from Grafana or Prometheus. Use
  `iclens-grafana-and-prometheus`. Read Logs and Request details in icLens.
