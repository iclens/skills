# Snapshots and recovery

## Protect the current state

Use **Code › Go back to**. Verify snapshot ID, source, timestamp, version,
size, origin and relationship to the intended recovery point. Check available
memory, total storage, the ten-snapshot limit and ongoing cost. An open slot
alone cannot establish headroom. Never remove an older snapshot for space.
For a consistent recovery point, plan how the operator would quiesce writes.

**Go back** loads the chosen code and memory and can discard later local
writes. Account for downtime. Check the original running state and any
reviewed stop and restart steps. A snapshot cannot restore a removed
controller, reverse external transfers or refund spent cycles. Reconcile
post-snapshot ledger receipts, remote effects and local records before
resuming writes. Guard against duplicate payment processing.

## An interrupted copy

**Copy it into another canister** requires the workspace to control both
targets and permission to read the source snapshot and write the destination.
Check the destination's slots, memory and both cost estimates. A completed
copy adds a snapshot. Loading it is a separate destructive decision.

Match the saved operation, actor, source, destination and snapshot. Use
**Check its copy** evidence for an unknown piece. **Go on with its copy**
requires evidence that the same transfer is resumable and the uncertain
piece is resolved. If still running, complete, ambiguous or missing a
verified next step, stop. A saved transfer ID alone never authorizes retry.
Do not start a second copy, assume a lost piece failed or load a partial one.

## Verify the outcome

Use the original browser record or the workspace's **Activity** receipt and
job. Pending work may continue after a tab closes. **No answer yet** means
the effect is uncertain. **Accepted, not checked yet** requires readback.
Neither permits a second submission. Distinguish an explicit failure from
an unresolved result and check which earlier steps completed.

After the operator acts, verify the expected module and version, lifecycle,
application invariants, reconciled external effects, controllers, dependent
calls and fresh telemetry. Record discrepancies before any further action.
