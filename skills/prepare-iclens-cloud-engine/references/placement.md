# Placement

Use a private schema 1 JSON snapshot. The CLI compares supplied facts
offline. Verify the network, ownership, permissions and current routing
separately. Check `ICP_CLI_ENVIRONMENT` for conflicts.

- `environment` and `network` must match the arguments exactly.
- `subnets` maps canonical subnet principals to `Application` or `CloudEngine`.
- `targets` must match the complete set of project canisters, including
  stationary callers. Each has a `subnet`, optional `canister_id` and `peers`.
- `observed` records current `canister_id` and `subnet` by name, including
  external destinations. Existing targets must match both. A null or omitted
  target ID declares creation and requires no existing mapping. Recheck
  after allocation. Creation flags cannot relocate an allocated ID. A separate
  `icp canister migrate-id` workflow can move an ID under specific conditions.
  Refer to DFINITY's Cloud Engine migration guidance for an eligibility review.
  Do not initiate migration during preparation.
  Never erase a real observation or clear an existing ID to silence a
  mismatch. Model a replacement separately and keep the original mapping.
- `peers` maps a source receiver expression to a target or observed name.
  For example, `"peers":{"inventory":"stock"}` asserts that every use of
  `inventory` in that caller reaches `stock`. Confirm the binding from the
  actual code. Leave a variable with multiple possible destinations unresolved.
- An optional target `artifact` takes a project-relative `path` and `sha256`
  for uncompressed Wasm. Check the provenance of those bytes separately.

## Check the inventory

An existing `iclens.yaml` selects the canisters scanned. Otherwise the CLI
discovers Cargo cdylib and Mops projects at the root, in immediate children
and under `canisters/*`, including supported Cargo workspaces via metadata.
Compare that set with deployment configuration and incoming callers.

The scanner follows selected Rust syntax, modules and direct awaits, plus
Motoko tokens, local imports and call attributes. Review generated code,
conditional paths, dependencies, imported helpers, external callers and
dynamic receivers separately. An unresolved binding or stale observation
leaves compatibility open even if the scanner reports no issue.
