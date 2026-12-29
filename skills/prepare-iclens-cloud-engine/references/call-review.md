# Review each call

Identify the actual caller, callee and direction. Check both legs if a peer
calls back. Confirm fees, caller identity, timeout and behavior after a lost
response from the implementation, including any wrapper.

| Route | Payment and wait |
| --- | --- |
| Ordinary to ordinary | Preserve valid payments and wait behavior. |
| Within one Cloud Engine | Zero attached cycles, even locally. The boundary wait rule does not apply. |
| Into or out of an engine, including two distinct engines | Zero cycles and bounded wait in both directions. |

A positive or unknown payment on a restricted path blocks preflight.
Investigate paid services, balance assumptions and HTTPS helpers explicitly.
Never discard a payment. A bounded call can return **SYS_UNKNOWN** after the
receiver has committed. Propagate uncertainty, check authoritative state or
the operation record by its original key, then assess idempotency, locks,
retry policy and compensation. Never replay a write to discover its outcome.

## Two different reviews

- Existing bounded crossing, `unknown_outcome`. A human who verified outcome
  handling can record that finding's `review_id` in `reviewed_unknown`.
- Proposed bounded read, `review_read`. Verify the resolved CDK builder or
  shared actor, every peer, read-only semantics on both sides of the await,
  timeout and error handling. A method name cannot establish safety.
  Only the reviewed `transformation.read_id` belongs in `reviewed_reads`.

Leave both lists to the reviewer. Reject blanket approval, uncertain effects
and stale IDs. A changed input requires fresh analysis and renewed review.
