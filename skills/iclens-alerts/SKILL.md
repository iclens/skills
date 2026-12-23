---
name: iclens-alerts
description: "Set up icLens alerts for an Internet Computer application, with or without an Astelon: pick a ready-made condition (rejected requests, slow responses, traps, missing metrics, error logs, new website issues), or draft a custom PromQL rule with the right canister label, threshold, unit and timing, and hand it to a person to save. Covers alert services in This browser, rules in an Astelon, recording rules, Email, Slack and webhook receivers, and submitAssistantRule over ICP MCP. Use when a user wants an alert, a threshold, a PromQL rule or a recording rule, asks to be notified when an app or canister fails, slows down, stops reporting or runs low on cycles, or has an alert that never fires. Do NOT use for Grafana dashboards (use iclens-grafana-and-prometheus), to find out why an app is slow or failing (use investigate-iclens-application), or for alerting outside icLens."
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
| **This browser** | An **alert service**: a canister of its own beside the Performance store. No Astelon is needed | The application's **Turn on alerts**, or **Observability › Rules** |
| **An Astelon** | The team's Astelon | **Operations › Monitoring › Rules** |

You draft. A person saves the rule, chooses who is told and pays for anything
that has to be created.

## Step 1: Find out where the data is

**Never assume an Astelon.** Take the answer from what the user said, from
`iclens.yaml`, or from the stores in the newest
`.iclens/connect-N/manifest.json`. If it is still open, ask: "Is this in an
Astelon workspace, or in This browser?" If you cannot ask, give the
ready-made alert first, because it is the same in both, and label the rest.

It also decides the label that selects a canister:

| Data is in | Select a canister with |
| --- | --- |
| A separate store, or a store on a Cloud Engine | `metra_protected_ic_canister_id="<id>"` |
| An Astelon | `canister_id="<id>"` |

With the wrong label the query is valid and returns nothing, so the rule never
fires. `CANISTER` below stands for the right one of the two.

Data must already be arriving. If it is not, use `check-telemetry-sender` first.

## Step 2: Try a ready-made alert first

In the application, the person chooses **Turn on alerts**, picks conditions and
at least one recipient, and confirms with **Review changes**. It writes the
right queries for every canister, in both places.

| Condition | Fires on |
| --- | --- |
| **Rejected requests** | The share of requests recorded as failed, over 5 minutes |
| **Slow responses** | The 95th percentile of response time, over 5 minutes |
| **Canister traps** | Traps for each minute. The canister's own log must be collected |
| **Missing metrics** | 5 minutes without metrics |
| **Error logs** | Error and fatal entries in the last 5 minutes |
| **Server span errors** | Failed server steps in the last full 5 minutes |
| **New frontend issues** | Issues that are new in the website's latest release |

The last three watch a whole log namespace, trace scope or website, including
other applications that share it. The connection's owner must choose **Allow**.

**Say what Rejected requests misses.** It counts Motoko updates that throw and
Rust updates that trap after an `await`. No other trap counts. A reply such as
`Err` counts only if its reply rule says `failed`, which `instrument-icp-canister`
sets up. A Rust canister built with an older CLI counts no failures
until it is rebuilt.

Write a custom rule only for something this list does not cover.

## Step 3: Draft a custom rule

| Goal | Expression | Condition |
| --- | --- | --- |
| Cycles low (not on a Cloud Engine) | `iclens_canister_balance_cycles{CANISTER="<id>"}` | below `1000000000000` (1 TC) |
| Runway short (not on a Cloud Engine) | `iclens_canister_estimated_freeze_seconds{CANISTER="<id>"}` | below `604800` (7 days) |
| Memory high | `iclens_canister_memory_bytes{CANISTER="<id>"}` | above, in bytes |
| Canister not running | `iclens_canister_status_code{CANISTER="<id>"}` | above `0` |
| Rejected calls, % | `100 * sum by (CANISTER) (rate(rpc_server_call_duration_seconds_count{CANISTER="<id>",error_type!=""}[5m])) / sum by (CANISTER) (rate(rpc_server_call_duration_seconds_count{CANISTER="<id>"}[5m]))` | above `5` |
| One slow method, ms | `1000 * histogram_quantile(0.95, sum by (CANISTER, le) (rate(rpc_server_call_duration_seconds_bucket{CANISTER="<id>",rpc_method="<method>"}[5m])))` | above `2000` |
| A custom counter stalled | `increase(orders_created_total{CANISTER="<id>"}[5m])` | below `1` |
| Availability check failing (Astelon only) | `iclens_canister_availability_up{canister_id="<id>"}` | below `1` |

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
5. **Current names.** Calls received are `rpc_server_call_duration_seconds` and
   calls made are `rpc_client_call_duration_seconds`. Only a failed call has an
   `error_type`. `iclens_rpc_requests_total`, `rpc_kind` and `rpc_outcome` are
   due to go from CLI releases in June 2027, and a rule on them then goes quiet
   without an error. A canister built with an older CLI does not send the new
   names, so update the CLI and rebuild it first.
6. **Plain PromQL.** Selectors, arithmetic, comparisons, `sum min max avg count`
   with `by`, `rate`, `increase`, `delta`, the `*_over_time` functions, `absent`
   and `histogram_quantile`. One unit for a window: `90s`, not `1m30s`.

## Step 4a: This browser

The person opens **Observability › Rules › Create rule**. If there is no alert
service yet, **Turn on alerts** on the application creates one, with its cost in
the review. An existing one is found under **Observability › Alert services**.

| Field | Give them |
| --- | --- |
| **Rule name** | What broke, in a few words |
| **Query** | **PromQL**, then the expression |
| **Condition**, **Threshold** | **Above** or **Below**, and a number. Decimals are fine |
| **Evaluate every (seconds)** | `60` |
| **Sustain for (seconds)** | `300` for a noisy value |
| Receivers | At least one |

They preview the current values, then review and save. Limits here:

- A window of at most **5 minutes**, with no `offset`, `@` or subquery.
- The preview needs a value now. "No current samples" means the label, the ID
  or the metric is wrong, or nothing has arrived.
- The alert service must be allowed to read the Performance store.
- No recording rules, no canister tags and no drafts sent by an agent.

**An alert service on the same Cloud Engine as the application can stop with
it.** Say so when they depend on it. Only an Astelon elsewhere can check from
outside.

## Step 4b: An Astelon

The person opens **Operations › Monitoring › Rules › New** and chooses **Use a
custom query**. Give them the query, canister scope, condition, threshold with
its unit, pending duration and receiver. A **registry tag** scope covers every
canister with that tag. A **fixed result identity** pins the rule to one subject
but does not filter the query: use the same ID as the query, or leave it empty.

- **Maximum evidence age** must be at least twice the slower of the Monitor
  interval and the sender's flush (60 s by default).
- **Do not duplicate the default rules.** They already cover a sender that never
  had data accepted or stopped for over 5 minutes, storage at 70% and 85%, and
  the Astelon's own ingest cycles.

### Submit the draft over ICP MCP

An agent connected as **Read-write** or **Admin**, in **Actions & questions**
mode, can hand over the draft itself. It stays a suggestion: no receivers, and
no evaluation until an Admin saves it. Without that access, use the steps above.

Read the `workspace` row and check `role`. Show the person the whole draft and
wait for their yes. Then call `submitAssistantRule`:

```candid
record {
  name = "checkout: rejected calls above 5%";           // 1..160 bytes
  native_query = "100 * sum by (canister_id) (rate(rpc_server_call_duration_seconds_count{canister_id=\"<id>\",error_type!=\"\"}[5m])) / sum by (canister_id) (rate(rpc_server_call_duration_seconds_count{canister_id=\"<id>\"}[5m]))";  // <= 4096 bytes
  comparator = variant { above };                       // below | atMost | above | atLeast | equal
  threshold = 5 : nat;                                  // whole numbers only: scale the query instead
  subject = opt "<canister-id>";                        // an active registry canister, or null; same id as the query
  every_nanos = 60_000_000_000 : nat64;
  pending_for_nanos = 300_000_000_000 : nat64;
  max_age_nanos = 600_000_000_000 : nat64;              // > 0
  description = "Why this rule exists and what to do when it fires.";  // <= 1024 bytes
}
```

It returns an ID such as `external-3`. An Admin opens **Ask AI › External rule
suggestions**, checks that ID and selects **Review in Monitor**.

| Refusal | Fix |
| --- | --- |
| `Dismiss the previous suggestion before submitting another` | Each caller has one open suggestion for 24 hours. Call `dismissAssistantRule` with its ID, then submit. The identical draft just returns the same ID |
| `Read-write membership required` | The agent is a Viewer. The person enters it |
| `expression is not valid bounded Metra PromQL` | Fix the functions, labels or window |
| `rule expressions must return a scalar or instant vector` | Wrap the range in `rate` or `max_over_time` |
| `Use an active registry principal` | `subject` must be in the registry, or null |
| `rule evaluation interval and evidence age must be positive` | Set both above 0 |
| `rule name must contain 1..160 UTF-8 bytes` | Shorten the name |
| `Metrics is not enabled` | There is nothing to evaluate. Tell the person |
| `Review queue full` | 16 are waiting. An Admin clears some |

### Recording rules

Only an Astelon has them. Use one when a query is too expensive for every
refresh, such as a week across many canisters. It needs the query, **Record
every**, **Evidence age**, the labels to write, and **Split reads** for a query
too large for one read. An Admin saves it. Name the series
`level:metric:operation`, such as `team:rpc_rejected:rate5m`. Names starting
with `fleet:` belong to the Astelon. If it keeps failing, raise the interval or
narrow the query.

## Receivers

Email, Slack or an HTTPS webhook. The person adds one under **Receivers** and
sends a test. An email address must be confirmed from the message it gets first.
A Slack or webhook address is a secret: never ask to see it.

## Verify It Works

1. The receiver's test arrived. A saved receiver proves nothing.
2. The rule was evaluated: in **Observability › Alerts** its state is no longer
   **Awaiting evaluation**, or in an Astelon the review showed the next
   evaluation and it has passed. **Waiting for data** means the query found nothing.
3. To prove the whole path, the person sets a threshold that the current value
   crosses, waits for the message, and sets it back.
