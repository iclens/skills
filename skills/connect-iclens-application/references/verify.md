# Verify fresh receipts

Check the installed canister principal and module hash against the approved
build. Read the selected network, target IDs and destinations from the
private `.iclens-source.json` journal. Keep the journal out of public reports.
The reader needs access to every selected destination. A sender's permission
to write does not confer access to read.

```bash
npm exec --no -- iclens verify --timeout 90 -- --identity NAME
```

Start verification **before** the test activity. Replace `NAME` with an
approved reader. Use a synchronized clock. If the read policy requires
strict reads, set `ICLENS_STRICT_READS=true` for this invocation. List
standalone store principals, separated by commas, in
`ICLENS_STANDALONE_STORES`. Strict reads may cost cycles.

- Exercise a safe update for each selected backend. Use only a designated
  synthetic workload. Keep real funds, messages and account actions out
  of this check. Default backend sampling selects about 10% of root
  requests. A few calls can produce no trace. For a controlled replica
  test, `OTEL_TRACES_SAMPLER=parentbased_always_on` samples new roots
  while respecting an explicit unsampled parent.
- For website measurements, let the user opt in. Confirm a fresh site
  receipt before reloading. The generated checkbox starts unchecked on
  each load. Check the consent state again after reload. A site receipt
  does not establish backend delivery from the same canister.
- A receipt must be new since verification began with no newer refusal.
  Earlier history cannot establish this. A cumulative metric can refresh
  while idle. Confirm event values and method counts independently.
- If the CLI reports missing receipts, check each named pair separately.
  Review read access, sender grant, selected routes, sampling and disabled
  signals. Retry an entire fresh window after an approved repair. Distinguish
  a read error from a successful read showing no new data.
- A build or receipt alone cannot establish the running release. Record
  the reviewed and installed module hashes separately. Confirm routing
  again after changing environment settings or deploying a fresh build.
