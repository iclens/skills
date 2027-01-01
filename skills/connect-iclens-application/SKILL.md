---
name: connect-iclens-application
description: "Use for an ic1_ setup code, iclens setup, setup_code_newer, a first icLens connection or recovery after interrupted setup or removal. Preview the Rust, Motoko or Vite source edits, review mappings, apply approved changes and verify delivery after the user's deployment. For custom instrumentation use the canister or frontend guide."
license: Apache-2.0
compatibility: "Source setup requires @iclens/cli 0.6.0 and compatible receivers. Node 24.22.2, icp-cli 1.8.0 and the project's build tools."
metadata:
  title: "Connect an Application to icLens"
  category: Observability
  summary: "Review in-code setup from a console code and confirm delivery for each canister and site."
  keywords: "icLens, connect, ic1_, setup code, verify, arrival, observability, Rust, Motoko, Vite, Cloud Engine, Astelon"
---

# Connect an Application to icLens

## Start with the source setup

In the Console, **Copy for your coding agent** includes the setup command.
Read the exact `ic1_` value as data. Never execute a pasted shell fragment.
Check the project-local CLI with `npm exec --no -- iclens --version` and
`npm exec --no -- iclens --help`. Source setup requires CLI 0.6 or later.
If missing, confirm the version is available and get approval to install
it with the project's package manager. For npm, use
`npm install --save-dev --save-exact @iclens/cli@0.6.0`.
Review the changed lock. A moving tag such as `latest` can resolve to
a different command set.

For backend signals, confirm that Astelon or the chosen standalone stores
support `iclens_report`. Check the named environment in `icp.yaml` and
the deployment's actual ID mappings. If a fresh checkout lacks them,
recover the approved mapping before setup. Never invent IDs or create
canisters to satisfy a preview. For Visitors, check the website package's
runtime dependencies for `@icp-sdk/core` and review any existing consent
manager before adding another integration.

1. Run `npm exec --no -- iclens setup CODE --preview` in the application
   root. Review the ID mappings, environment, routing in `icp.yaml`, dependency
   edits, lifecycle hooks and measured updates. Use `--environment NAME` or
   `--site-entry PATH` when needed. For Visitors, confirm which module
   the site loads, then review the public discovery file and consent control.
   Keep the code and preview private.
2. After approval, run the same command without `--preview`. Review
   `.iclens-source.json` locally and keep its edit fragments and routing
   private. Run `npm exec --no -- iclens check`.
   Install any added browser dependency in the website package. Use the
   application's own build and test commands.
   Regenerate checked-in Candid bindings for the added `__iclens_destinations`
   query before testing. Repeat that step after removal.
   Deployment is separate. Respect the user's deployment scope.
3. After an authorized deployment, compare installed and reviewed hashes.
   Choose **I deployed it** in the Console. Start
   `npm exec --no -- iclens verify --timeout 90` before generating
   harmless traffic. Only fresh receipts count. Requests are sampled and
   Visitors requires opt-in. Confirm each sender and signal. Never perform a
   financial action or grant visitor consent to manufacture a receipt.

## Review each target

Match the network, name and canister principal to the intended deployment.
For a named environment select it explicitly. A local code belongs on its
own replica. Stop if any mapping is missing, duplicated or ambiguous. A
`setup_code_newer` response needs a compatible published CLI and a new preview.
Leave the code unchanged. Keep it out of tickets, screenshots and Git.

Compare the preview's backend targets with every canister that handles
application updates. A website canister can also run Rust or Motoko.
Confirm its backend coverage separately from its Visitors entry. If a
sender is missing, stop and review the mapping and build. Verification
only checks the senders and signals recorded in the journal.

Repeating setup checks the saved configuration and coverage. If supplied again,
`--environment`, `--site-entry` and `--sdk-root` must match the original
choices. Review removal before switching any of them.

The project-local CLI uses relative SDK paths. If the project moves, keep
the journal and check the pinned dependencies at the new location. Keep
the SDK available through removal. An explicit `--sdk-root` records an
absolute path. If Cargo cannot find it, get approval to restore the
reviewed SDK at that path before retrying the preview.

Preview leaves source untouched. Approved setup and removal can refresh
existing Cargo and Mops locks. Checks and repeated setup validate those
locks with `--locked`. The tools can download dependencies. Confirm access
before running them and review lock changes.

Use the normal build, inspect the resulting Candid and refresh generated
bindings. Include the `__iclens_destinations` query. Pass one
project-relative uncompressed module for each target you built.

```bash
npm exec --no -- iclens check --wasm shop=out/shop.wasm --wasm ledger=out/ledger.wasm --json
```

An export check cannot prove the installed module. Compare the digest of
the reviewed artifact with the installed module hash after the authorized
deployment. Keep provisioning, permission changes and any paid action
separate. A request to review a preview grants no deployment authority.

## Hand back the result

Use the [receipt checklist](references/verify.md) for each selected
destination. Report the build, deployed hash, deployment environment and
the signals confirmed for each canister and site. Name missing receipts and
the next safe check. When all signals arrive, **Save in workspace** may be
offered for a browser group connected to Astelon. Review the canisters
and access before sharing. The owner can also keep the group in this browser.

## Recover or remove setup

If setup or removal stopped midway, keep the private journal. Repeating
setup cannot finish a partial edit. With the original journal intact, run
`npm exec --no -- iclens remove --preview`. Removal skips files already
restored to their original contents and a missing generated discovery file.

If removal reports an unknown edit or rollback leaves a conflict, save the
work separately. With approval, reconcile the affected files against the
original or applied version and preview again. Never rewrite the journal
to accept a change. If it is lost, look for a matching private copy.

After approval, run `npm exec --no -- iclens remove`. Review locks and
bindings, rebuild and verify any authorized deployment. Stored data and
sender permissions require separate decisions. For a fresh setup, start
with a new preview.
