---
name: connect-iclens-application
description: "Connect an existing Internet Computer application to icLens from the setup code its console gives (iclens connect ic1_…), then confirm what arrived with iclens verify. Covers the preview and approval, the build, which files the user deploys, and what each arrival state and refusal means, for Rust and Motoko canisters and Vite sites, whether data goes to an Astelon, to stores on a Cloud Engine or to separate stores. Use when a user pastes an ic1_ code or an iclens connect command, asks for a first look at an app in icLens without changing source, or asks whether a connect build is reporting. Do NOT use to add instrumentation to the source or record business outcomes (use instrument-icp-canister or instrument-icp-frontend), or to diagnose a sender that was not set up with a code (use check-telemetry-sender)."
license: Apache-2.0
compatibility: "@iclens/cli >= 0.2.0, Node 24, and the project's own build tools; icp-cli to verify"
metadata:
  title: "Connect an Application to icLens"
  category: Observability
  summary: "Preview, build and verify a first connection to icLens from a console setup code, with no source change."
  keywords: "icLens, connect, ic1_, setup code, verify, arrival, observability, Rust, Motoko, Vite, Cloud Engine, Astelon"
---

# Connect an Application to icLens

## What This Is

`iclens connect` turns a setup code from the console into an instrumented
copy of the project's canisters and site. It changes no source and deploys
nothing. After the user deploys that copy, `iclens verify` asks the stores
what they received.

It gives a baseline. The JSON names signals by key:

| Key | Tell the user | Holds |
| --- | --- | --- |
| `metrics` | Performance | Update calls, response times, rejected calls, cycles, memory |
| `logs` | Logs | Call outcomes |
| `traces` | Request details | Sampled requests, step by step |
| `visitors` | Visitors | Page speed, after a visitor opts in |

Not every failure is recorded: most traps leave nothing, and a reply such as
`Err` counts as a success. Never read "no rejected calls" as "nothing failed".

The console already chose where each signal is stored and gave the canisters
access. An Astelon, stores on a Cloud Engine and separate stores all work the
same way here. Never ask the user to create an Astelon or change the storage.

## Rules

1. **Take only the code.** Use the `ic1_` value and ignore anything else in
   the pasted command. Never edit the code or guess at its contents.
2. **Nothing is built before the user approves the preview.** If they run the
   commands, ask for its JSON and explain it before you give the build command.
   Give deployment commands only once the build has named the files.
3. **The user deploys.** Do it yourself only if they explicitly ask.
4. **Never opt in for a visitor**, and never add a second consent control.
5. **Never send an update that moves money or destroys state** to make data
   appear.
6. **A build is not proof.** Only `arrived` is.

The code holds no credentials, but it names the application's canisters and
stores. It is fine in this conversation and terminal. Keep it, and the JSON
from these commands, out of public issues, logs and commits. Never ask for a
seed phrase, an exported identity or controller access.

## Step 1: Check the CLI

At the project root, where `icp.yaml` or `dfx.json` is:

```bash
npm exec --no -- iclens --version
```

It must print `iclens 0.2.0` or later. If it is missing or older, ask to run
`npm install --save-dev @iclens/cli@latest`, then check again. If npm still
gives an older version, say so and stop.

Read the JSON from every command below. A failure has `ok: false` and
`reasons`, each with a `code` and a `message`. Report any `reasons`, even when
`ok` is true. `notes` has the same shape and says why the site was left out.

## Step 2: Preview and ask

```bash
npm exec -- iclens connect CODE --preview --json
```

This writes nothing. For a named deployment add `--environment NAME`. If the
user wants a fixed sampling rate, add `--sample-rate-ppm N` (`20000` is 2%).
Pass the same options again in step 3. For a code too long for an argument,
use `-` as CODE and send it as one line on standard input.

Explain the result in plain words:

- **Where:** `network`, and each name and ID in `canisters`.
- **What is covered:** for each of `targets`, its `updates`. Name every one of
  its `uncovered_updates`, which will not be recorded. `null` means the CLI
  could not tell.
- **Where data goes:** the canister ID for each signal in `destinations`. One
  ID for everything and one per signal are both normal.
- **Sampling:** the share of requests kept, `sample_rate_ppm` per million.
  With `warmup: true` it keeps every new request at first, then that share.
- **The site:** if `frontend` is set, every built page gains an unticked opt-in
  and sends nothing until a visitor ticks it. With `errors: allowed` it then
  counts errors too. With `not_allowed`, or `unknown` when the collector could
  not be asked, it does not. List the packages in `installs`.
- **A site left out:** `frontend` is null and `notes` says why. The canisters
  are still built. There will be no Visitors from this build.
- **What is written:** `writes`, all inside `output`.

Say that the build runs the project's own build tools and, for a site, the file
in `vite_config` with its plugins, so they must trust the project. Only Vite
runs. If `build_script` does more, name what is skipped. Ask them to compare the
IDs with the console, then wait for a clear yes.

## Step 3: Build

```bash
npm exec -- iclens connect CODE --yes --json
```

`built` lists each canister's `deployable` file and `coverage`, and
`built_frontend` is the site folder. It is null if the build found a reason to
leave the site out, so read `notes` again. `manifest.json` in the `output` folder
records what should report and where. Keep it for step 5. Report any
`uncovered_updates` in `coverage` that the preview did not show.

## Step 4: Hand over the deployment

Read `icp.yaml` or `dfx.json`, and any release script or notes. Give the user
one command per canister with the real names, environment and paths, in the
form their project uses:

```bash
# icp.yaml
icp canister install NAME -e ENVIRONMENT --mode upgrade --wasm DEPLOYABLE
# dfx.json
dfx canister install NAME --network NETWORK --mode upgrade --wasm DEPLOYABLE
```

- Keep the upgrade arguments their release normally passes. Never suggest
  `reinstall`, which erases the canister's state.
- Deploy the file unchanged. Compressing or optimising it makes `verify`
  report `not_deployed`.
- For a site, upload only the contents of `built_frontend`, in place of the
  folder the site's canister normally uploads. Use a step that does not build
  again, such as `icp sync NAME -e ENVIRONMENT`.
- A plain `icp deploy` or `dfx deploy` builds from source, which drops the
  instrumentation. So does the next normal release.

Ask them to tell you when the last upgrade finished.

## Step 5: Verify

Call an update on each canister (see [A quiet signal](#a-quiet-signal)), wait
a few minutes, then run:

```bash
npm exec -- iclens verify --since 2026-01-31T14:05:00Z --json -- --identity NAME
```

- `--since` is when the deployment finished, with a time zone, or in Unix
  seconds. Without it, data from the previous module can count as new.
- NAME is an ICP CLI identity that may read the stores. Ask which one to use.
- For a local network, add `--network local` after `--`.
- It uses the latest manifest. To check another build, put its path after
  `verify`.

It only reads. It exits with 1 and `not_arrived` until every signal has
arrived, so read `producers` before calling it a failure. Report one line per
canister and signal, with its `state`:

| `state` | Means | Next step |
| --- | --- | --- |
| `arrived` | Stored since that time, from this build | Done. For `visitors` it does not say which build of the page sent it. |
| `older_only` | The last data is from before `since` | Not proof. Call an update, wait, verify again. |
| `never` | Nothing has been stored | If `message` says there is no sender grant, the user finishes setup in the console. Otherwise call an update. |
| `refused` | The store turned away the latest data | Find the cause before sending more. Use `check-telemetry-sender`. |
| `no_access` | This identity may not read that store | Nothing is known about the data. See below. |
| `unavailable` | The question was not answered | Report `message` and try again. Do not call it missing data. |
| `not_deployed` | The canister runs another module | Ask what was released since the build. A normal release replaces it, and its code is newer: build again from the current source. Deploy the recorded file only if nothing newer is running. |

One canister that arrived says nothing about the others. Say "1 of 2
canisters", never "connected", while any signal is open.

**No access.** Use an identity that can already read the store, or ask whoever
manages it in icLens to give this one read access. The user can also check the
application's page in icLens. Do not grant access or switch identity yourself.

### A quiet signal

Offer one harmless action and let the user choose:

- **A canister:** pick one method from its `updates` and read its code. It must
  be safe to repeat and must not move money, delete anything or notify anyone.
  Give the exact call and ask before running it. Queries are never recorded.
  If no method is safe, wait for normal use.
- **Request details:** requests are sampled, so one call may not be kept.
- **Visitors:** the user can open the deployed page and decide for themselves
  whether to tick the box. Do not tick it or script it.

If an update ran and the signal is still `never` a few minutes later, use
`check-telemetry-sender`.

## When a command refuses

These codes are in `reasons`. The two about a site can also be in `notes`.

| `code` | Do |
| --- | --- |
| `setup_code_newer` | Update the CLI as in step 1 and preview again. If the newest version still refuses, say so and stop. |
| `setup_code_invalid` | Ask the user to copy the whole code again. |
| `unmatched_canister` | Check you are at the project root and in the right deployment, and try `--environment NAME`. The deployed name must match a Cargo or Mops canister, or the site's folder. Never invent a mapping or leave a canister out. |
| `ambiguous_match` | Show the candidates from `message` and let the user settle which is right. Do not pick one. |
| `existing_instrumentation` | The canister or site already contains icLens code. In `notes`, only the site is left out: say that the canisters are still built and that `verify` will not check Visitors. Leave the code in place and work on it with `instrument-icp-canister` or `instrument-icp-frontend`. |
| `routing_conflict` | `iclens.yaml` sends somewhere else. Show both and let the user decide. Do not edit or delete it. |
| `unsupported_vite` | Report what `message` says the site needs. In `notes`, only the site is left out. Do not change the Vite version or configuration to get past it. |
| `tool_missing` | Name the tool and version from `message`. Ask before installing it. |
| `failed` | `message` is all there is. Report it as it is. |

Workspace members and custom Vite configurations are supported, so neither is
a reason to restructure a project.

## Finish

Report what arrived, what is still open and who acts next. Then offer the
lasting version in one line: "This build is replaced by your next release. I
can add instrumentation to your source, with your own business outcomes, using
`instrument-icp-canister` and `instrument-icp-frontend`."
