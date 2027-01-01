---
name: prepare-iclens-cloud-engine
description: "Use only for Cloud Engine compatibility and subnet placement of ICP applications, including uninstrumented Rust and Motoko. Interpret iclens engine check, preflight conflicts, creation flags, plan digests and reviewed Wasm builds. Check stationary callers, cycle payments, bounded waits and SYS_UNKNOWN. Exclude setup codes and ordinary builds."
license: Apache-2.0
compatibility: "Tested with @iclens/cli 0.6.0. Use a trusted project with its Cargo or Mops toolchain for local builds."
metadata:
  title: "Prepare an application for a Cloud Engine"
  category: Development
  summary: "Check callers and placement, then verify an optional staged build before handoff."
  keywords: "icLens, ICP, Cloud Engine, preflight, placement, Rust, Motoko, bounded wait, SYS_UNKNOWN, Wasm"
---

# Prepare an application for a Cloud Engine

Determine whether the **original source** works for a proposed placement.
Only prepare an adapted local artifact if the user requests one. Never move a
canister, deploy, fund, grant access or approve a call. No telemetry setup,
signing identity or destination is required.

## Establish the scope

Confirm the project root, environment, network, intended changes and existing
IDs. Ask for independently verified current routing and its observation time.
Use the project's installed CLI. The examples use `staging` and `pocketic`.
Substitute the confirmed pair everywhere.

```bash
npm exec --no -- iclens --version
npm exec --no -- iclens engine check --json
npm exec --no -- iclens engine check --template
```

Compare the inventory with the whole application. The template prints a
blank snapshot. Keep any existing snapshot intact. Resolve omissions using
[Placement](references/placement.md). If facts are missing, report exactly
which ones and stop short of a readiness decision.

## Check the original source

```bash
npm exec --no -- iclens engine preflight --environment staging --network pocketic --placement placement.json --json
```

Preflight checks source and placement. It does not build the artifact.
Before interpreting a past scan, obtain its scope, exit code and findings.
Keep build failures separate. Capture the exit code and both output
streams. Inspect each target's
`intent`, `mismatch` and `findings`, including the file, line, route and reason.

| Exit | Decision |
| --- | --- |
| 0 | No open finding in this scope. A clear preflight makes the original source a candidate for normal release checks. |
| 1 | Invalid input, stale review or build error. Preserve the diagnostic from stderr. A JSON report may be absent. |
| 2 | Review required. Resolve unsupported or uncertain calls individually. |
| 3 | Blocked. Identify the conflicting mapping, route, payment or wait. |

Treat findings as static analysis. A `review_read` needs evidence of a
side-effect-free read and an acceptable timeout. For `unknown_outcome`
require a way to reconcile a write before any retry. Only these findings
can carry a review ID for approval.
An unsupported import such as a Motoko package outside `mo:core/` or
`mo:base/` can leave exit 2 without an ID. Report the unresolved finding
and stop. Do not remove dependencies to force a clear result.

For a subnet mismatch, stop and ask for the verified current network,
canister ID, subnet and observation time alongside the intended target
subnet. Creation flags cannot move an existing ID. ID migration is a
separate reviewed procedure with its own prerequisites. Preserve `observed`
and the existing mapping even when the source scan passed.

Use [Call review](references/call-review.md) for each crossing. A blocked
original may have an eligible read adaptation. If requested, follow
[Build verification](references/build-verification.md) for the whole plan
and one named artifact. Never convert a payment or write to make a plan pass.

## Mistakes that change the decision

1. **Trusting source alone.** A clear scan cannot establish live placement.
2. **Omitting a caller that stays put.** Moving its peer can change its route.
3. **Treating a timeout as a failed write.** Reconcile the outcome before any retry.
4. **Reusing an old approval.** Changed inputs need a fresh report and human review.

## Return the decision

Give one row per target with ID or creation intent, observed and proposed
subnet, affected calls and blockers. Separate unchanged compatibility from
any adapted build. Include unresolved peers, evidence still needed and the
next authorized step. If built, report the exact artifact and checks.
For a recovery review before moving state, use `operate-iclens-canister`.
A local build changes neither routing nor live data.
