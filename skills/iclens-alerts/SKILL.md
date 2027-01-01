---
name: iclens-alerts
description: "Use for icLens alert conditions, including which presets work with Performance data alone. Draft notification thresholds, PromQL alerts and recording rules for an application or Astelon. Troubleshoot rules that never fire and check Email, Slack and webhook delivery. Use investigate-with-astelon for read-only OQL evidence or an existing rule inventory."
license: Apache-2.0
compatibility: "Performance data arriving in icLens, in a separate store, on a Cloud Engine or in an Astelon. submitAssistantRule needs an Astelon and the ICP MCP connector in Actions & questions mode"
metadata:
  title: "icLens Alerts"
  category: Observability
  summary: "Choose or draft an alert for an application, with or without an Astelon, and hand it to a person to save."
  keywords: "alert, alert rule, alert service, threshold, PromQL, recording rule, pending duration, receiver, notification, Slack, email, webhook, cycles alert, error rate, submitAssistantRule, icLens, Astelon, Cloud Engine, observability"
---

# icLens Alerts

## What This Is

A rule compares a value with a threshold on a schedule, with no browser open.
It runs in one of two places:

| Where | What runs it | Where the person manages it |
| --- | --- | --- |
| **This browser** | An **alert service**: a canister of its own beside the Performance store. No Astelon is needed | The application's **Turn on alerts**, or **Alerts › What you watch** |
| **An Astelon** | The team's Astelon | **Alerts › What you watch** |

Draft only the requested change. A person saves the rule, selects recipients
and approves any cost. A partial read, OQL result or redacted export cannot
reconstruct a configuration. Never turn it into a replacement rule set,
recipient list or import. Report missing information and seek the complete
current configuration through an authorized review.

## Step 1: Find out where the data is

Confirm the selected workspace, application, canister, receiving store and
reader. Compare the current deployment with `icp.yaml` and its reviewed
source setup journal. A team workspace may read a separate store. Determine management
access from the workspace and producer labels from the actual query endpoint.
If uncertain, ask where the rule will run and which store holds the signal.

| Data is in | Select a canister with |
| --- | --- |
| A separate store, or a store on a Cloud Engine | `metra_protected_ic_canister_id="<id>"` |
| An Astelon | `canister_id="<id>"` |

With the wrong label the query is valid and returns nothing, so the rule never
fires. `CANISTER` below stands for the right one of the two.

Data must already be arriving. If it is not, use `check-telemetry-sender` first.

## Step 2: Try a ready-made alert first

Open the application and use **Turn on alerts** when offered. Check existing
rules first. Choose only conditions offered for this application's signals.
An enabled condition may still be visible without current data.

For latency and failures with Performance alone, use **Gets slow** and
**Requests fail**. Leave store placement unknown until confirmed. There
is no preset for matching error text in logs. Explain all three prerequisites
for the other signals. **Crashes** needs crash collection, **Requests fail
in its code** needs Requests, and **The website has a new error** needs
website data. Confirm each before recommending it.

| Choice | Evidence to check |
| --- | --- |
| **Requests fail** | Failed share of measured server calls over five minutes |
| **Gets slow** | Server p95 in seconds over five minutes |
| **Crashes** | Traps per minute from collected canister logs |
| **Goes quiet** | Missing or stale metrics for the producer as a whole. Other series can keep it active when an individual gauge disappears |
| **Requests fail in its code** | Failed server steps over five minutes, scoped to the Requests store |
| **The website has a new error** | An issue in this website release absent from the previous release |

For **Requests fail**, Motoko throws and instrumented Rust traps after an
`await` can count. A normal decline or `Err` needs an appropriate failure
rule to count. For business declines prefer an explicit outcome counter.

Check which canisters, store or site each selection covers. When prompted
with **Let them**, the owner reviews the exact reader, data and store before
granting access. Choose at least one recipient under **Who hears**. Review
costs and scope before the person saves. Never ask for a secret address.

## Step 3: Draft a custom rule

| Goal | Expression | Condition |
| --- | --- | --- |
| Cycles low (not on a Cloud Engine) | `iclens_canister_balance_cycles{CANISTER="<id>"}` | below `1000000000000` (1 TC) |
| Runway short (not on a Cloud Engine) | `iclens_canister_estimated_freeze_seconds{CANISTER="<id>"}` | below `604800` (7 days) |
| Memory high | `iclens_canister_memory_bytes{CANISTER="<id>"}` | above, in bytes |
| Canister not running (Astelon polling only) | `iclens_canister_status_code{canister_id="<id>",source="monitor"}` | above `0` |
| Rejected calls, % | `100 * sum by (CANISTER) (rate(rpc_server_call_duration_seconds_count{CANISTER="<id>",error_type!=""}[5m])) / sum by (CANISTER) (rate(rpc_server_call_duration_seconds_count{CANISTER="<id>"}[5m]))` | above `5.0` |
| One slow method, ms | `1000 * histogram_quantile(0.95, sum by (CANISTER, le) (rate(rpc_server_call_duration_seconds_bucket{CANISTER="<id>",rpc_method="<method>"}[5m])))` | above `2000.0` |
| A custom counter stalled | `increase(orders_created_total{CANISTER="<id>"}[5m])` | below `1.0` |
| Availability check failing (Astelon only) | `iclens_canister_availability_up{canister_id="<id>"}` | below `1` |

For a fractional result in the Astelon editor, choose base units and keep
the decimal point in the threshold. An integer such as `5` discards a
sample of 7.3. Use `5.0` for the percentage above. The assistant suggestion
below takes a whole number and handles this in its expression.

A stopped sender cannot report its own downtime. Verify independent polling.
Otherwise use **Goes quiet** for missing telemetry and leave the cause open.
When both SDK and Monitor report a gauge, select one source. A custom counter
needs an initial observation and subsequent samples. Before reporting a
five-minute stall, verify that observations span that interval. A `[5m]`
selector alone cannot establish this.

Give the person the query with the real label and ID in it, never the word
`CANISTER`.

Rules that hold in both places:

1. **Base units.** Cycles (1 TC = 1,000,000,000,000), bytes and seconds.
2. **One current value for each canister or label group.** `rate(x[5m])` is
   fine; `x[5m]` alone is refused.
3. **Set how long it must hold**, 3 to 5 times the evaluation interval for a
   noisy value. Without it, every short spike sends a message.
4. **No cycles or runway alert for a canister on a Cloud Engine.** The engine
   pays, so its own balance can be zero and the alert always fires. Leave those
   canisters out of a rule over many, and offer rejected calls, response time
   or a business counter instead.
5. **Exact names.** Calls received are `rpc_server_call_duration_seconds` and
   calls made are `rpc_client_call_duration_seconds`. Only a failed call has an
   `error_type`. A rule on a name no canister sends stays quiet without an
   error.
6. **Distinguish silence from success.** Test the expression against recent
   samples. With measured calls but no failed series, a raw numerator can
   be absent. Use the preset or a measured zero fallback on the same labels.
   With no calls the ratio is undefined. With no series investigate collection.
   An empty result proves neither health nor recovery.

## Step 4a: This browser

Open **Alerts › What you watch › New** for a configured alert service.
If missing, check access before adding an existing service or reviewing the
cost of creating one through the application. Confirm that the evaluator
can read the selected store. A service on the same engine can go down
with the app.

Provide a name, expression, comparison, threshold, evaluation frequency,
pending duration and recipient. Preview a current value before saving.
Keep rule queries within 4,096 UTF-8 bytes. Avoid `offset`, `@` and subqueries
in both places even where charts support them. The standalone preview
allows windows of up to five minutes.
Treat missing data as unknown. Check the label, ID, metric, traffic and reader.

## Step 4b: An Astelon

Use **Alerts › What you watch › New › Write the query**. A Viewer can review
evidence. An Admin checks scope, expression, pending duration, evidence age
and delivery before saving. For a fixed subject use the same ID in the query.
A result identity does not filter the expression. For a tag, use the guided
list. It freezes the matching IDs. Later tag changes require a scope review.
In a custom query filter the IDs explicitly and verify grouped output.
Keep each range within the rule’s maximum evidence age. For example, a
`[5m]` range needs at least five minutes of evidence age. Allow for both
collection and evaluation intervals.

Inspect existing default rules for a sender that never reported, a sender that
stopped and storage pressure. Check enablement and last evaluation before
drafting another. For uptime, use **Answering** where supported. A failed
probe, missing metrics and a failed notification are separate conditions.

### Submit the draft over ICP MCP

For instructions or a draft, stop at the proposed argument. Submitting
requires **Actions & questions** plus an active Editor or Admin. Check the
`workspace` role first. The wire value for Editor is `Read-write`. Show the
exact target and draft and obtain explicit submission approval before
`submitAssistantRule`. This creates a suggestion only. No evaluation or
notification starts until an Admin configures and activates it.

```candid
record {
  name = "checkout: rejected calls above 5%";           // 1..160 bytes
  native_query = "ceil(100 * sum by (canister_id) (rate(rpc_server_call_duration_seconds_count{canister_id=\"<id>\",error_type!=\"\"}[5m])) / sum by (canister_id) (rate(rpc_server_call_duration_seconds_count{canister_id=\"<id>\"}[5m])))";  // <= 4096 bytes
  comparator = variant { above };                       // below | atMost | above | atLeast | equal
  threshold = 5 : nat;
  subject = opt "<canister-id>";                        // an active registry canister, or null; same id as the query
  every_nanos = 60_000_000_000 : nat64;
  pending_for_nanos = 300_000_000_000 : nat64;
  max_age_nanos = 600_000_000_000 : nat64;              // > 0
  description = "Why this rule exists and what to do when it fires.";  // <= 1024 bytes
}
```

An integer condition discards fractional samples. For this strict `above 5`
comparison only, `ceil` maps 7.3 to 8 and 5 to 5. Keep the unrounded query
for charts. For other comparisons verify the threshold type and boundary
separately. Never round a missing result into zero.

It returns an ID such as `external-3`. An Admin opens **Ask AI › Alerts suggested to you**, verifies the author and draft, then uses **Check it and turn it on** for review.

| Refusal | Fix |
| --- | --- |
| `Dismiss the previous suggestion before submitting another` | Each caller has one open suggestion for 24 hours. An identical submission returns its existing ID. To replace it, verify the ID and corrected draft and obtain approval for both dismissal and submission. Only then use `dismissAssistantRule`, check success and submit once. |
| `Read-write membership required` | The agent is a Viewer. The person enters it |
| `expression is not valid bounded Metra PromQL` | Fix the functions, labels or window |
| `rule expressions must return a scalar or instant vector` | Wrap the range in `rate` or `max_over_time` |
| `Use an active registry principal` | `subject` must be in the registry, or null |
| `rule evaluation interval and evidence age must be positive` | Set both above 0 |
| `rule name must contain 1..160 UTF-8 bytes` | Shorten the name |
| `Metrics is not enabled` | There is nothing to evaluate. Tell the person |
| `Review queue full` | 16 are waiting. An Admin clears some |

### Recording rules

Use **Save a figure** in the shared workspace when a recurring calculation
needs its own series. Review the query, labels, output name, cadence and
evidence age. Keep `fleet:` reserved. Saving a figure alone sends no alert.

## Confirm delivery

Pausing a rule stops evaluation. An enabled rule can keep checking
without notifying anyone. Review recipients separately. Check the evaluated state under
**Alerts › Now** in an Astelon. In **This browser**, inspect the rule under
**Alerts › What you watch**. Check the recipient and delivery history.
Verify Email confirmation,
Slack or **Your own service** with the person who manages it. Keep URLs and
tokens out of examples, logs and chat. An enabled rule can still be silent.

Prefer a local simulation with a fake receiver. Test no data, healthy
traffic, a spike shorter than the hold, a sustained crossing and recovery.
Compare observed deliveries with the episode and notification history.
Never promise exactly one message. A live test requires separate approval. Never lower a production threshold
just to force a notification.
