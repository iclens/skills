# Read connection receipts

Use the manifest from the release under review. CLI 0.4.0 writes a **schema 2**
connect manifest. A schema 1 project file or JSON response is valid in its own
context. A schema 1 manifest needs a fresh, reviewed build. Never edit its
version or transplant fields.

Record the deployment completion time with zone, manifest path, network,
producer ID, signal, destination and reader. Match the environment to the
deployment. A mainnet manifest selects `ic` unless an ICP environment or
network overrides it. For local work explicitly select the intended network.
Use an existing authorized identity. Replace the example time and placeholders.

```bash
npm exec --no -- iclens verify MANIFEST --since 2026-01-31T14:05:00Z --json -- --network ic --identity NAME
```

An omitted manifest selects the latest numbered connection with a manifest.
An earlier time can count old data. Keep the original bounds on every retry.
Check inherited environment settings before reading.

- Ordinary reads can lag. Retry later, or explain that a replicated store
  check can cost cycles. Only after explicit approval set
  `ICLENS_STRICT_READS=true` for that invocation with the same arguments.
  The website uses a separate collector summary query.
- Use `ICLENS_STANDALONE_STORES` only for confirmed standalone destinations,
  as comma-separated store principals. Leave embedded stores out. A refusal
  does not establish topology.

Read `producers` even on exit 1. Report one result per role, ID and signal.
A site and backend can share a principal. Compare expected and deployed
module hashes independently of the receipt timestamps.

| State | What to tell the user |
| --- | --- |
| `arrived` | Accepted at or after the cutoff. Give the time. A receipt alone cannot identify the sending build, especially for a site. |
| `older_only` | Acceptance predates the cutoff. Keep the rollout time and check for eligible traffic since then. |
| `unconfirmed` | An ordinary read could not confirm a receipt or grant. Allow for lag. Leave access and deployment alone. |
| `never` | No acceptance in the strict-mode result. Check the Performance status timer, eligible updates, sampling or a consenting visit. |
| `missing_grant` | A strict check found no sender grant. Ask the authorized manager to review that producer and destination. |
| `refused` | A refusal exists and is newer than any acceptance. Without either timestamp, check `unconfirmed` or `never`. Compare times and inspect sender status before more traffic. |
| `no_access` | This reader cannot see the answer. Ask for an authorized reader or a console check. Arrival remains unknown. |
| `unavailable` | Report which read or module check failed. Preserve any visible receipts and the uncertainty. |
| `not_deployed` | The module differs. Check the release history and any later fixes. Rebuild current source after approval when needed. Never roll back to make the check pass. |

Give a count of confirmed targets, remaining signals and one safe next check.
Do not declare the whole app connected while any signal remains open.
