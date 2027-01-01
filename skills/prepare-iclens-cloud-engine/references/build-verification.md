# Build one reviewed target

For an explicitly requested adaptation, set the reviewed
`read_timeout_seconds` in the snapshot (1–300, default 30). Run the plan
over **all** project targets, including the callers staying behind.

```bash
npm exec --no -- iclens engine plan --environment staging --network pocketic --placement placement.json --json
```

Use [Call review](call-review.md) for every proposal. Rerun after human
review. If exit 2 has no approvable ID, the reviewed build is unavailable.
Stop with the manual assessment. Otherwise require exit 0, the intended
target and the reviewed change list.
Original-source preflight can still block the unbounded call. Its result
continues to apply to an unchanged deployment.

Only on trusted source with authorized local build steps, use the exact
reviewed plan `digest` as `REVIEWED_DIGEST` and replace `api` with the requested
target. If set, `ICP_WASM_OUTPUT_PATH` receives a copy and can overwrite
a normal build output. Verify the resolved destination first and stop on
a conflict. Never switch targets or drop the digest on failure.

```bash
npm exec --no -- iclens engine build api --environment staging --network pocketic --placement placement.json --expect-digest "$REVIEWED_DIGEST" --json
```

1. Require success. Read `manifest` and `deployable` from this build's JSON.
   Verify the manifest target, environment, network and `input_digest`.
   Check any telemetry hooks in the source and verify the actual Wasm
   exports. The `calls` list contains all call findings, including
   unchanged calls. Read `changes` directly as an integer count of
   adaptations. It has no length.
2. Hash the file at `result.deployable`. Its hash must equal both
   `result.sha256` and `manifest.artifacts[manifest.deployable]`. The
   manifest key is the filename alone. Resolve it beside the manifest
   and confirm it identifies the same file. Verify the other files too.
3. `baseline_sha256` records the uncompressed baseline hash. The temporary
   baseline is not a published artifact. The CLI compares exports,
   `canister.did` and either `resolved.Cargo.lock` or `canister.most` between
   staged builds. For changed calls it also requires changed bytes and the
   bounded-wait import. Verify source and normal build outputs are intact.
4. Refresh routing before release. The digest covers scanned files, selected
   manifests, placement and pinned artifacts. It excludes approval lists and
   cannot attest to every dependency, environment value or release step.
   Keep the independent interface and release checks.
