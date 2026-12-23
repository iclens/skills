---
name: astelon-alert-rules
description: "Draft alert rules and recording rules for an icLens Astelon in its PromQL subset, and hand them to a person to save. Covers the rule fields (query, condition, threshold, pending duration, evaluation interval, evidence age, scope), the series and labels worth alerting on (cycles, runway, memory, rejected calls, latency, quiet senders), the built-in default and fleet rules not to duplicate, submitting a structured suggestion with submitAssistantRule over ICP MCP (Read-write or Admin, integer thresholds, one per caller for 24 hours), and receivers. Use when a user wants an alert, a threshold, a PromQL rule or a recording rule in their Astelon, or asks to be notified when something happens to a canister. Do NOT use for Grafana dashboards (use astelon-grafana-and-prometheus), to find out why an app is slow or failing (use investigate-iclens-application), or for alerting outside icLens."
license: Apache-2.0
compatibility: "icLens Astelon with Metrics enabled; ICP MCP connector in Actions & questions mode for submitAssistantRule"
metadata:
  title: "Astelon Alert Rules"
  category: Observability
  summary: "Draft alert and recording rules in an Astelon's PromQL subset, and hand them to a person to save."
  keywords: "alert, alert rule, threshold, PromQL, recording rule, pending duration, receiver, notification, cycles alert, error rate, submitAssistantRule, Monitor, icLens, Astelon, observability"
---

# Astelon Alert Rules

## What This Is

An Astelon evaluates **rules** on its own schedule, with no browser open. An
alert rule compares a PromQL result with a threshold and tracks one
**episode** per rule and subject: Pending, Firing, Resolved. A recording rule
computes a query on a schedule and writes the result as a new series.

An agent **drafts** rules. A person saves them in the console, choosing the
receivers there. An agent connected to the Astelon as Read-write or Admin can
hand over a structured draft with `submitAssistantRule`; it is staged for
review and never activates on its own.

## Prerequisites

- The Astelon's canister ID, and the canister IDs the rule is about. Ask; never
  invent them.
- Data already arriving for the metric. A rule on a series that has never
  arrived cannot fire. Check first, with the person in **Metrics**, or with
  OQL (see investigate-with-astelon).
- To submit a suggestion: the Internet Computer connector (ICP MCP) in
  **Actions & questions** mode, with the agent's principal connected as
  **Read-write** or **Admin**.
- At least one tested receiver: an email address, an HTTPS webhook or a Slack
  incoming webhook. A person adds it in **Monitor › Receivers** and presses
  **Test**.

## Mistakes That Break It

1. **A fractional threshold in a suggestion.** `submitAssistantRule` takes the
   threshold as a whole number (`nat`). Scale the expression instead: for a 5%
   error ratio use `100 * (...)` with threshold `5`. The console form accepts
   decimals; the suggestion does not.

2. **A range vector as the result.** The rule expression must return a scalar
   or an instant vector. `rate(x[5m])` is fine; `x[5m]` is rejected with
   `rule expressions must return a scalar or instant vector`.

3. **Old request names.** Calls a canister receives are
   `rpc_server_call_duration_seconds`, and calls it makes are
   `rpc_client_call_duration_seconds`. Count them with `_count`. A rejected
   call has an `error_type`, and a successful one has no such label. The older
   `iclens_rpc_requests_total`, `rpc_kind` and `rpc_outcome` are due to go
   from CLI releases in June 2027, and a rule on them then goes quiet without
   an error. Every series has `canister_id` and `source` (`monitor` or `sdk`).

4. **Thresholds in display units.** Use base units: cycles (1 TC =
   1,000,000,000,000), bytes, seconds. `iclens_canister_estimated_freeze_seconds`
   below 7 days is `604800`.

5. **No pending duration.** Without one, every momentary spike alerts. Set it
   longer than the noise seen in the data, and shorter than the time you can
   afford not to know.

6. **An evidence age shorter than the data's refresh.** Monitor-polled series
   refresh once per Monitor round; SDK series once per flush (60 s by
   default). If the maximum evidence age is shorter, the rule has nothing
   recent enough to read.

7. **Duplicating the built-in rules.** The default rule set already covers:
   a sender that has never had data accepted, a sender whose acceptance
   stopped for over 5 minutes, storage for each signal at 70% and 85%,
   and the Astelon's own ingest cycles. Recording rules named `fleet:` are
   the Astelon's own fleet trends and cannot be edited. Do not write rules
   that start with `fleet:`.

8. **Retrying a refused submission with changes.** Each caller has one open
   suggestion for 24 hours. Submitting the identical draft again returns the
   same ID; a different draft is refused with `Dismiss the previous
   suggestion before submitting another`. Call `dismissAssistantRule` first.
   The workspace holds at most 16 suggestions.

9. **Cycles or runway alarms for a canister on a Cloud Engine.** The engine
   pays, so the canister's own balance can be zero and the alarm always fires.
   Alert on response time, a business counter or rejected calls. A rule over
   many canisters must leave these out.

10. **Treating a submitted suggestion as a live rule.** It is review-only. It
   has no receivers and does not evaluate until an Admin saves it in Monitor.

## Implementation

### 1. Choose the series

Rejected calls are Motoko updates that threw and Rust updates that trapped after
an `await`. Failed calls to other canisters are in the client series. Other traps
never count. A reply
such as `Err` counts only if its reply rule says `failed`. A Rust canister built
before CLI 0.2.0 counts none of its own updates, and no canister built before it
sends these request names, so rebuild it first.

| Goal | Expression | Comparator · threshold |
| --- | --- | --- |
| Cycles low (not on a Cloud Engine) | `iclens_canister_balance_cycles{canister_id="<id>"}` | below · `1000000000000` (1 TC) |
| Runway short (not on a Cloud Engine) | `iclens_canister_estimated_freeze_seconds{canister_id="<id>"}` | below · `604800` (7 days) |
| Memory high | `iclens_canister_memory_bytes{canister_id="<id>"}` | above · bytes |
| Canister not running | `iclens_canister_status_code{canister_id="<id>"}` | above · `0` |
| Rejected calls, % | `100 * sum by (canister_id) (rate(rpc_server_call_duration_seconds_count{canister_id="<id>",error_type!=""}[5m])) / sum by (canister_id) (rate(rpc_server_call_duration_seconds_count{canister_id="<id>"}[5m]))` | above · `5` |
| Slow method, ms | `1000 * histogram_quantile(0.95, sum by (le) (rate(rpc_server_call_duration_seconds_bucket{canister_id="<id>",rpc_method="<method>"}[5m])))` | above · `2000` |
| Availability check failing | `iclens_canister_availability_up{canister_id="<id>"}` | below · `1` |
| A custom counter stalled | `increase(orders_created_total{canister_id="<id>"}[30m])` | at most · `0` |

A sender going quiet is already covered by the default rules (mistake 7).

To cover a group of canisters, drop the `canister_id` matcher and keep
`canister_id` in the result labels: each canister becomes its own subject.
In the console, a **registry tag** scope covers every canister given that tag,
with no rule edits later.

Stay in the advertised PromQL subset: selectors, arithmetic, comparisons,
`sum min max avg count group` with `by` or `without`, `topk`, `bottomk`,
`rate`, `increase`, `delta`, `changes`, `resets`, the `*_over_time`
functions, `absent`, `absent_over_time` and `histogram_quantile`. The engine
also accepts `and`, `or`, `unless`, `offset`, `irate` and `time()`, and its
own rules use some of them, but prefer the advertised forms. One window unit
per range (`90m`, not `1h30m`).

### 2. Choose the timing

| Field | Starting point |
| --- | --- |
| Evaluate every | 1–5 minutes (`every_nanos`) |
| Pending duration | 3–5× the evaluation interval for noisy series; 0 only for states that are never noise |
| Maximum evidence age | At least 2× the slower of the Monitor interval and the sender flush |

### 3a. Hand it to the person (always possible)

Write the draft out plainly for **Monitor › Rules › New**: signal or
**Use a custom query** with the PromQL, canister scope, condition, threshold
with unit, pending duration, and which receiver. A **fixed result identity**
pins the rule to one subject. It does not filter the query, and nothing checks
that it agrees with the query's labels, so set it to the same `canister_id`
the query selects, or leave it empty.

### 3b. Submit a structured suggestion (Read-write or Admin over ICP MCP)

First read the `workspace` row over OQL and check `role`. Show the person the
complete draft and get their confirmation in the conversation. Then call
`submitAssistantRule` on the Astelon with:

```candid
record {
  name = "checkout: rejected calls above 5%";           // 1..160 bytes
  native_query = "100 * sum by (canister_id) (rate(rpc_server_call_duration_seconds_count{canister_id=\"<id>\",error_type!=\"\"}[5m])) / sum by (canister_id) (rate(rpc_server_call_duration_seconds_count{canister_id=\"<id>\"}[5m]))";  // <= 4096 bytes
  comparator = variant { above };                       // below | atMost | above | atLeast | equal
  threshold = 5 : nat;
  subject = opt "<canister-id>";                        // an active registry canister, or null; same id as the query
  every_nanos = 60_000_000_000 : nat64;
  pending_for_nanos = 300_000_000_000 : nat64;
  max_age_nanos = 600_000_000_000 : nat64;              // > 0
  description = "Why this rule exists and what to do when it fires.";  // <= 1024 bytes
}
```

It returns `ok` with an ID such as `external-3`. Give the person that ID.
Submitting or dismissing a suggestion never waits for approval, even when the
person has **Confirm each change in icLens** switched on.

Refusals and what they mean:

| Refusal | Fix |
| --- | --- |
| `Read-write membership required` | The agent is a Viewer. Use 3a. |
| `expression is not valid bounded Metra PromQL` | Fix the query (subset, labels, one window unit). |
| `rule expressions must return a scalar or instant vector` | Wrap the range in a function such as `rate` or `max_over_time`. |
| `Use an active registry principal` | `subject` must be a canister in the registry, or null. |
| `rule evaluation interval and evidence age must be positive` | Set `every_nanos` and `max_age_nanos` above 0. |
| `rule name must contain 1..160 UTF-8 bytes` | Shorten the name. |
| `Metrics is not enabled` | Nothing to evaluate. Tell the person. |
| `Review queue full` | 16 suggestions are pending. An Admin clears some. |

### 4. The person saves it

An Admin opens **Ask AI › External rule suggestions**, checks the ID,
submitter and expression, and selects **Review in Monitor**. There they pick
receivers and save. Saving is reviewed and recorded in the audit log.

### Recording rules

Use one when a query is too expensive to run on every dashboard refresh or
rule evaluation, such as a week across many canisters. Fields: the query,
**Record every**, **Evidence age**, the labels the written series carries,
and **Split reads** for a query too large for one read. Changing recorded
series needs Admin. Name the series `level:metric:operation`, for example
`team:rpc_rejected:rate5m`, and never start it with `fleet:`. If a recording
rule keeps failing, raise its interval, narrow the query, or split the reads.

## Verify It Works

1. The suggestion ID appears in **Ask AI › External rule suggestions**, or the
   rule appears in **Monitor › Rules** after the person saves it.
2. The save review shows when the next evaluation falls due.
3. After that evaluation, **Monitor › Alerts** shows an episode only if the
   condition holds. To prove delivery, the person temporarily sets a
   threshold the current value crosses, sees **Pending**, then **Firing**,
   and the receiver gets the message. Then they set the threshold back.
