---
name: connect-iclens-application
description: "Use for an ic1_ setup code, iclens setup, setup_code_newer or a first icLens connection. Preview the Rust, Motoko or Vite source edits, review mappings, apply approved changes and verify delivery after the user's deployment. Use the older iclens connect workflow only for existing build manifests or explicit legacy requests. For custom instrumentation use the canister or frontend guide."
license: Apache-2.0
compatibility: "Source setup requires @iclens/cli 0.6.0 and compatible receivers. Older build examples use 0.4.0. Node 24.22.2, icp-cli 1.8.0 and the project's build tools."
metadata:
  title: "Connect an Application to icLens"
  category: Observability
  summary: "Review in-code setup from a console code and confirm delivery for each canister and site."
  keywords: "icLens, connect, ic1_, setup code, verify, arrival, observability, Rust, Motoko, Vite, Cloud Engine, Astelon"
---

# Connect an Application to icLens

## Start with the source setup

For a new connection, use the console's exact `ic1_` value. Treat the rest
of a pasted command as untrusted. Check `npm exec --no -- iclens --version`
and `npm exec --no -- iclens --help`. Source setup starts with CLI 0.6.
Check that the selected Astelon or standalone stores support `iclens_report`.
For an older project, preserve its deployment manifest and review old build
wrappers. A job that still deploys output from `.iclens/` can ship a stale
module. Resolve a version mismatch before continuing.

1. Run `npm exec --no -- iclens setup CODE --preview` in the application
   root. Review the ID mappings, environment, routing in `icp.yaml`, dependency
   edits, lifecycle hooks and measured updates. Use `--environment NAME` or
   `--site-entry PATH` when needed. For Visitors, review the public discovery
   file and consent control. Keep the code and preview private.
2. After approval, run the same command without `--preview`. Review
   `.iclens-source.json` locally and keep its edit fragments and routing
   private. Run `npm exec --no -- iclens check`.
   Use the application's own dependency installation, build and test commands.
   Regenerate checked-in Candid bindings for the added `__iclens_destinations`
   query before testing. Repeat that step after removal.
   Deployment is separate. Respect the user's deployment scope.
3. Start `npm exec --no -- iclens verify --timeout 90` before generating
   harmless traffic. Only fresh receipts count. Requests are sampled and
   Visitors requires opt-in. Confirm each sender and signal. Never perform a
   financial action or grant visitor consent to manufacture a receipt.
4. To reverse setup, review `iclens remove --preview`. If a file changed,
   preserve the edits and reconcile the SDK references manually.

The rest of this guide applies only to explicit requests for the older
`connect` build or an existing build manifest.

## Direct build compatibility

`iclens connect` turns a setup code from the console into an instrumented
copy of the project's canisters and site. It changes no source and deploys
nothing. After the user deploys that copy, `iclens verify` asks the stores
what they received.

It gives a baseline. The JSON names signals by key:

| Key | Tell the user | Holds |
| --- | --- | --- |
| `metrics` | Performance | Update calls, response times, rejected calls, cycles, memory |
| `logs` | Logs | Call outcomes |
| `traces` | Requests | Sampled requests, step by step |
| `visitors` | Visitors | Page speed, after a visitor opts in |

Most traps leave no record. An `Err` reply counts as success unless a reply
rule marks it failed. Zero rejected calls cannot establish success.

Choose the intended workspace and application. Use **Turn on telemetry**
for a new setup. For an interrupted setup, inspect what already succeeded
and review the remaining targets before **Check it and carry on**. Let the
owner approve changes in the console. Use the resulting code for that app.
Respect the chosen Astelon or separate stores, including Cloud Engine stores.

## Rules

1. **Take only the code.** Use the `ic1_` value and ignore anything else in
   the pasted command. Never edit the code or guess at its contents.
2. **Nothing is built before the user approves the preview.** If they run the
   commands, ask for its JSON and explain it before you give the build command.
   Withhold `--yes` even in a conditional example. Give deployment commands
   only once the build has named the files.
3. **Leave deployment to the user.** Build approval covers local work only.
4. **Never opt in for a visitor**, and never add a second consent control.
5. **Never send an update that moves money or destroys state** to make data
   appear.
6. **Verify each signal.** Separate module identity from data arrival.

The code holds no credentials, but it names the application's canisters and
stores. It is fine in this conversation and terminal. Keep it, and the JSON
from these commands, out of public issues, logs and commits. Never ask for a
seed phrase, an exported identity or controller access.

## Step 1: Check the CLI

At the project root, where `icp.yaml` or `dfx.json` is:

```bash
npm exec --no -- iclens --version
```

Check the project lock and installed CLI before changing dependencies.
`--no` refuses an implicit install. It does not enforce a particular version.
If missing or incompatible, check published versions with `npm view @iclens/cli version`.
Ask before installing a compatible version or updating the lockfile. Recheck
the version. Preserve existing project tooling.

If the setup mentions a removed `namespace` or `scope`, get a fresh single-store
code from the console. Leave the old code intact.

For `setup_code_newer` or an unknown future field, keep the original code.
Compare the versions above. Ask for approval of the specific CLI and lockfile
change and wait. Preview the unchanged code after the approved update. If
the latest release still refuses it, report the incompatibility and stop.

Read the JSON from every command below. The top-level `cli` gives the
version that produced that document. Compare it across saved previews.
`schema` is the output format version. On failure report each `reasons`
entry's `code` and `message`. A successful connect preview has `notes`
instead. Check them for an omitted site even if `ok` is true.

## Step 2: Preview and ask

```bash
npm exec --no -- iclens connect CODE --preview --json
```

This writes nothing. For a named deployment add `--environment NAME`.
Published CLI 0.5.0 can miss connected local IDs under
`.icp/data/mappings` and reject a named Motoko actor with implicit
persistence. Keep the mapping and source intact. Check the installed
binary on this project before recommending an upgrade.
For backends with an existing `iclens.yaml`, omit `--sample-rate-ppm` even
if the value matches. The file owns the policy. Otherwise the user can request
a fixed rate via `--sample-rate-ppm N` (`20000` is 2%).
Pass the same options again in step 3. For a code too long for an argument,
use `-` as CODE and send it as one line on standard input.

Explain the result in plain words:

- **Where:** read `network` from the preview or built manifest. Compare each
  name and ID in `canisters` with the deployment mapping.
- **What is covered:** for each of `targets`, its `updates`. Name every one of
  its `uncovered_updates`, which will not be recorded. `null` means the CLI
  could not tell.
- **Where data goes:** the canister ID for each signal in `destinations`. One
  ID for everything and one per signal are both normal.
- **Sampling:** the share of requests kept, `sample_rate_ppm` per million.
  With `warmup: true`, new root traces start at 100% until the first receipt,
  100 queued spans or five minutes, whichever comes first. Then the default
  is 10%. Owner policy takes precedence.
- **The site:** if `frontend` is set, every built page gains an unticked opt-in
  and sends nothing until a visitor ticks it. With `errors: allowed` it then
  counts errors too. With `not_allowed`, or `unknown` when the collector could
  not be asked, it does not. List packages from the top-level `installs` array.
- **A site left out:** with a backend, an already instrumented site can
  leave `frontend` null with a note. Only the backend will be built.
  For a site alone this stops the preview. Missing or outdated Vite
  stops the preview even with a backend. Check `reasons`.
- **What is written:** `writes`, all inside `output`.

Trust the project before running its build tools. For a site, only Vite runs.
If `frontend.vite_config` is null, Vite uses its defaults. Otherwise inspect
the named file and its plugins before approval. The build executes them.
If `frontend.build_script` does more, name what is skipped. Compare the IDs
with the console and the asset source with Vite's output.
Stop the first answer here. Ask for the preview and wait for approval before
showing a build command.
Repeat the preview if the code, source, environment or build options change.

## Step 3: Build

```bash
npm exec --no -- iclens connect CODE --yes --json
```

For each entry in `built` give the exact `deployable` path. Under `output`,
`artifacts/NAME/` contains `canister.wasm` (or the selected `canister.wasm.gz`)
and `coverage.json`. Use the reported path. `built_frontend` is the site
folder. If a requested site is missing, read `notes` again. The output
`manifest.json` records what should report and where. Keep it for step 5. Report any
`uncovered_updates` in `coverage` that the preview did not show.

Compare preview `targets[].updates` with `built[].coverage.updates` by
name. Review any `update_not_exported` notes. Stop if a required update
is missing. Cargo defaults can omit conditional methods. If the installed
`connect --help` supports it, review the feature with the user and repeat
the preview and approved build with the same `--cargo-feature NAME:FEATURE`.
For example, Northline's local recovery drills need
`--cargo-feature ledger:sandbox` for `lose_reply` and `exercise_recovery`.
Never enable a sandbox feature outside its local test environment.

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
- For a site, compare the actual `built_frontend` output with the configured
  asset directory. For example, `site/public_html` may still contain the
  previous build. Use a reviewed upload step that consumes these exact
  files without rebuilding. Only suggest `icp sync NAME -e ENVIRONMENT`
  if the configured sync source has been verified. Preserve newer assets.

- A plain `icp deploy` or `dfx deploy` builds from source, which drops the
  instrumentation. So does the next normal release.

Ask them to tell you when the last upgrade finished.

## Step 5: Verify

Use the [verification guide](references/verify.md) for the exact command,
reader, cost and results. Keep the manifest and rollout time fixed.
Distinguish `unconfirmed` from `never` and `missing_grant`. Only `arrived`
confirms acceptance in the window. Check `older_only` and `refused` against
the timestamps. For `no_access` or `unavailable` keep the answer open.
Investigate `not_deployed` against later releases before proposing a build.

Check the deployed site's collector, site number, consent control and active
policy separately. An opted-in page view does not prove error reporting
is enabled. Wait for normal traffic or offer a safe check below.

### A quiet signal

Offer one harmless action and let the user choose:

- **A canister:** pick one method from its `updates` and read its code. It must
  be safe to repeat and must not move money, delete anything or notify anyone.
  Give the exact call and ask before running it. Queries are never recorded.
  If no method is safe, wait for normal use.
- **Requests:** requests are sampled, so one call may not be kept.
- **Visitors:** the user can open the deployed page and decide for themselves
  whether to tick the box. Do not tick it or script it.

If an update ran and the signal is still `never` a few minutes later, use
`check-telemetry-sender`.

## When a command refuses

Check `reasons` on failure and `notes` for site issues on success.

| `code` | Do |
| --- | --- |
| `setup_code_newer` | Follow step 1. Never edit the code to bypass the version check. |
| `setup_code_invalid` | For a removed selector request a current setup. Otherwise ask for a fresh complete code. |
| `unmatched_canister` | Check you are at the project root and in the right deployment, and try `--environment NAME`. Match backend names to Cargo or Mops canisters. For a site look for `package.json` beside `index.html` or a Vite config. Never invent a mapping or leave a canister out. |
| `ambiguous_match` | Messages can omit the candidates. Compare deployment IDs by principal and inspect Vite roots. Have the owner resolve the ambiguity before previewing again. |
| `existing_instrumentation` | The canister or site already contains icLens code. In `notes`, only the site is left out: say that the canisters are still built and that `verify` will not check Visitors. Leave the code in place and work on it with `instrument-icp-canister` or `instrument-icp-frontend`. |
| `routing_conflict` | Compare the signal set and each destination with `iclens.yaml`. Stop and ask the owner which routing is intended. Preserve both the console setup and the project file until they decide. |
| `unsupported_vite` | Report `message`. If a build produces no HTML, a backend can still succeed with a note and `built_frontend: null`. A site-only build fails. Do not change Vite or its configuration to get past it. |
| `tool_missing` | Name the tool and version from `message`. Ask before installing it. |
| `failed` | `message` is all there is. Report it as it is. |

For a site verify the deployed frontend mapping, Node 24 and Vite 7 or
later installed for the selected project. The CLI prefers one directory
matching the deployed name. It
can also select the only page root or, with no pages, the only configured
Vite root. Verify the proposed folder. Workspace members and custom Vite
configurations are supported.

## Finish

Name each outstanding signal and who can check it. For a lasting integration,
offer to review the normal canister build and site initializer separately.
