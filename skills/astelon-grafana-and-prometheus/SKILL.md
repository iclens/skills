---
name: astelon-grafana-and-prometheus
description: "Chart icLens Performance data in Grafana or any Prometheus-compatible client, and scrape one instrumented canister's own metrics with Prometheus. Covers the read-only Prometheus query API of an Astelon (<id>.raw.icp0.io/metrics) and of a separate Performance store (no /metrics), the Grafana data source and its bearer credential, why the normal address returns 503, which /api/v1 routes exist, the label names the Astelon stores (canister_id, source, rpc_method, error_type), the supported PromQL subset and its limits, and a canister's certified /metrics route or signed loopback exporter. Use when a user wants Grafana dashboards, a Prometheus data source, PromQL against their Astelon or store, or Prometheus scraping of a canister. Do NOT use for alert rules inside the Astelon (use astelon-alert-rules), for questions an assistant answers over ICP MCP (use investigate-with-astelon), or to instrument a canister (use instrument-icp-canister)."
license: Apache-2.0
compatibility: "icLens Astelon with Metrics enabled, or a separate Performance store; Grafana with the built-in Prometheus data source; @iclens/cli >= 0.2.0 for canister scraping"
metadata:
  title: "Astelon in Grafana and Prometheus"
  category: Observability
  summary: "Chart an Astelon's metrics in Grafana, query them with PromQL, and scrape a canister's own metrics."
  keywords: "Grafana, Prometheus, data source, PromQL, /api/v1/query, raw.icp0.io, 503, bearer token, metrics endpoint, scrape, exporter, dashboard, icLens, Astelon, observability"
---

# Astelon in Grafana and Prometheus

## What This Is

An icLens Astelon stores Performance data and serves it through a read-only
**Prometheus query API**. So does a separate Performance store. Grafana's stock Prometheus data source
reads it unchanged. It is a query API, not a scrape target: Prometheus itself
cannot scrape an Astelon's history, and nothing can write through it.

Separately, an **instrumented canister** keeps its own registry of metrics.
Prometheus can scrape that registry directly, without the Astelon.

| Goal | Read from | Section |
| --- | --- | --- |
| Grafana dashboards over the Astelon's history | Astelon query API | 1–3 |
| PromQL from a script or another tool | Astelon query API | 3 |
| The same for data kept outside an Astelon | the separate store | [Separate store](#a-separate-store) |
| Prometheus scraping one canister live | the canister itself | 4 |

## Prerequisites

- The Astelon's **canister ID**. Ask the user; never invent one.
- Metrics enabled on the Astelon.
- An Astelon **Admin** to issue the reader credential. An agent cannot issue
  it: the person does it in the console.
- For canister scraping: the canister instrumented with `@iclens/cli`, and a
  controller identity for it.

## Mistakes That Break It

1. **Using the normal address.** `https://<id>.icp0.io/metrics` returns
   **503** with `backend_response_verification`: the answers are not
   certified, so the boundary node refuses them. Use
   `https://<id>.raw.icp0.io/metrics`. On the raw address, 503 with
   `Prometheus HTTP is disabled` means no credential is active: an Admin
   issues one in **Integrations › Grafana data source**.

2. **Leaving `/metrics` off the URL.** The API lives under `/metrics/`.
   Grafana appends `/api/v1/...` to the URL you give it, so the data source URL
   ends in `/metrics`, with no trailing `/api/v1`.

3. **Sending the credential any other way.** The only accepted form is the
   header `Authorization: Bearer <credential>`. Anything else returns 401 with
   `reader authentication failed`. Never put the credential in a URL, a
   committed file or a dashboard JSON.

4. **Using the names from before CLI 0.2.0.** Requests are now
   **`rpc_server_call_duration_seconds`** (received) and
   **`rpc_client_call_duration_seconds`** (made), with `rpc_method`, and with
   `error_type` only on a rejected call. `iclens_rpc_requests_total`,
   `iclens_rpc_duration_seconds`, `rpc_kind` and `rpc_outcome` still arrive
   beside them, but are due to go from CLI releases in June 2027. Such a query
   then returns an empty result, not an error. A canister built before 0.2.0 has
   only the old names: rebuild it.

5. **Assuming full Prometheus.** The Astelon runs a bounded PromQL subset (see
   PromQL below). Composite durations such as `1h30m` are rejected. Long
   windows over many canisters can exhaust one query's budget and return 503
   with `errorType: "timeout"`.

6. **Expecting Logs or Request details.** The credential reads Performance
   only. The rest is read in icLens, which exports nothing over OTLP or Loki.

7. **Scraping an Astelon with Prometheus.** There is no `/federate` and no
   exposition endpoint on the Astelon. Use Grafana (or a PromQL client)
   against it, and scrape canisters directly when you need Prometheus.

## Implementation

### 1. The credential (a person does this)

In the console: **Astelon › Integrations › Grafana data source › Issue &
enable**, then confirm. The credential and header are shown once. **Rotate**
issues a new one and retires the old. Ask the user to paste the credential
into Grafana or a local secret file themselves.

### 2. Grafana data source

**Connections › Data sources › Add data source › Prometheus**:

| Field | Value |
| --- | --- |
| Prometheus server URL | `https://<astelon-id>.raw.icp0.io/metrics` |
| HTTP headers | `Authorization` = `Bearer <credential>` |
| Scrape interval | `60s`, the default sender flush, so `$__rate_interval` spans at least four samples |
| HTTP method | `POST` or `GET`. Both work for queries |

Select **Save & test**. Provisioned as code:

```yaml
apiVersion: 1
datasources:
  - name: Astelon
    type: prometheus
    access: proxy
    url: https://<astelon-id>.raw.icp0.io/metrics
    jsonData:
      timeInterval: 60s
      httpHeaderName1: Authorization
    secureJsonData:
      httpHeaderValue1: Bearer ${ASTELON_READER_CREDENTIAL}
```

Keep the credential in an environment variable or secret store, not in the
file.

On a local `icp` network the address is
`http://<astelon-id>.raw.localhost:<gateway-port>/metrics`.

### 3. Query it

Routes under `/metrics`:

| Route | Methods |
| --- | --- |
| `/api/v1/query`, `/api/v1/query_range` | GET, POST |
| `/api/v1/labels`, `/api/v1/series` | GET, POST |
| `/api/v1/label/<name>/values` | GET |
| `/api/v1/metadata`, `/api/v1/status/buildinfo` | GET |

Test from a shell, reading the credential from a file the user created:

```bash
curl -sS -H "Authorization: Bearer $(cat ~/.config/astelon-reader)" \
  "https://<astelon-id>.raw.icp0.io/metrics/api/v1/query" \
  --data-urlencode 'query=count by (source) (iclens_canister_balance_cycles)'
```

Discover before you write queries: `/api/v1/labels`, then
`/api/v1/label/__name__/values`.

**Labels on every series**

| Label | Values |
| --- | --- |
| `canister_id` | The canister's principal |
| `source` | `monitor` when the Astelon polled it; `sdk` when the canister sent it |

**Series worth knowing**

| Series | Unit | From |
| --- | --- | --- |
| `iclens_canister_balance_cycles` | cycles | Monitor polling, or the SDK's `platform_status` |
| `iclens_canister_estimated_freeze_seconds` | seconds | the same |
| `iclens_canister_idle_burn_cycles_per_day` | cycles/day | the same |
| `iclens_canister_memory_bytes`, `iclens_canister_memory_stable_bytes`, `iclens_canister_memory_wasm_bytes` | bytes | the same |
| `iclens_canister_status_code` | 0 running, 1 stopping, 2 stopped | the same |
| `iclens_canister_query_calls_total` | count | the same |
| `iclens_canister_consumed_cycles_total` for the total, and `iclens_canister_consumed_*_cycles_total` for each kind | cycles | SDK, when `cycle_consumption` is on |
| `rpc_server_call_duration_seconds_count{rpc_method, error_type}` | calls received; `error_type` is there only if the call was rejected | SDK |
| `rpc_server_call_duration_seconds_bucket`, `_sum` | seconds | SDK |
| `rpc_client_call_duration_seconds_bucket`, `_count`, `_sum` | the same for calls it makes | SDK |
| `iclens_canister_availability_up`, `iclens_canister_availability_round_trip_milliseconds` | 1/0, ms | availability checks |
| `iclens_canister_last_report_timestamp_seconds` | Unix seconds | the Astelon's sender-health sweep |
| Custom metrics | as named in code | SDK |

Names follow Prometheus conventions: the unit is a suffix, counters end in
`_total`, histograms add `_bucket`, `_count` and `_sum`.

**Panels that work**

```promql
# Error ratio per method, last 5 minutes
sum by (canister_id, rpc_method) (rate(rpc_server_call_duration_seconds_count{error_type!=""}[5m]))
  / sum by (canister_id, rpc_method) (rate(rpc_server_call_duration_seconds_count[5m]))

# p95 latency per method
histogram_quantile(0.95, sum by (le, rpc_method) (rate(rpc_server_call_duration_seconds_bucket{canister_id="<id>"}[5m])))

# Days of runway at idle burn
iclens_canister_estimated_freeze_seconds / 86400

# Cycles burned per hour, from the SDK
sum by (canister_id) (increase(iclens_canister_consumed_cycles_total[1h]))
```

**PromQL support.** Advertised: selectors with `=`, `!=`, `=~`, `!~`;
arithmetic and comparisons (`bool` for scalar comparisons); single-unit range
windows (`ms s m h d w y`); `sum min max avg count group` with `by` or
`without`, `topk`, `bottomk`; `rate`, `increase`, `resets`, `delta`,
`changes`; the `*_over_time` family (`sum avg min max count last present`);
`absent`, `absent_over_time`; `histogram_quantile` over `_bucket` series.
Also implemented, but not yet advertised: `and`, `or`, `unless`, `on`,
`ignoring`, `group_left`, `group_right`, `offset`, `@`, `irate`, `idelta`,
`time`, `timestamp`, `scalar`, `vector`, math functions, `sort`,
`label_join`, a restricted `label_replace`, and subqueries. Prefer the
advertised forms. Limits: 16 KiB per expression, 1,024 syntax nodes, a
`timeout` of at most 30 s (a longer value counts as 30 s), and the query's
instruction budget. Narrow selectors with `canister_id` before widening the
time range.

### A separate store

A Performance store outside an Astelon, on a subnet or a Cloud Engine, answers
the same API. Two things differ:

- The URL is `https://<store-id>.raw.icp0.io`, **without** `/metrics`.
- The console does not issue its credential. An Owner or Admin of the store
  creates it as https://docs.iclens.io/concepts/opentelemetry/ describes. Only
  its SHA-256 digest goes to the store, never the credential itself. Do not
  create it for them or ask to see it.

### 4. Scrape one canister with Prometheus

Two routes, both from the canister's own registry. Choose with the user.

**A. A certified HTTP route** (the canister serves `/metrics`). In
`iclens.yaml`:

```yaml
metrics:
  scrape:
    path: /metrics
    certified: true
```

Rebuild and deploy with `iclens build`. Then a controller sets
`http_token_digest` in the canister's policy to the 32-byte SHA-256 of the
full header value `Bearer <token>` (with `certified: false`, the digest of the
token alone). Prometheus:

```yaml
scrape_configs:
  - job_name: iclens-canister
    scheme: https
    metrics_path: /metrics
    authorization:
      type: Bearer
      credentials_file: /etc/prometheus/secrets/iclens-metrics
    static_configs:
      - targets: ["<canister-id>.icp0.io"]
```

The build refuses this route if the canister already has its own HTTP handler
or writes certified data. Use B then. HTTP scrapes read the last certified
snapshot, written every `metrics.scrape.snapshot_seconds` (15 by default).

**B. A signed query through a loopback exporter**, with no canister changes:

```bash
npm exec -- iclens metrics export <canister-id> 9109 /path/to/token
```

It serves `http://127.0.0.1:9109` for Prometheus, signs each read with the
user's dedicated reader identity, and expects the token file to hold a
high-entropy token readable only by its owner. For a one-off look:
`npm exec -- iclens metrics read <canister-id>`.

Scraping and pushing are independent: `metrics.push.enabled: false` keeps the
endpoint without sending to an Astelon; `metrics.scrape.enabled: false` keeps
the push and removes private reads.

## Verify It Works

1. `curl` with the credential to `/metrics/api/v1/status/buildinfo` returns
   HTTP 200 with JSON. 401 means a wrong or missing header. 503 with
   `backend_response_verification` means the non-raw address; 503 with
   `Prometheus HTTP is disabled` means no credential is active.
2. Grafana's **Save & test** succeeds, and **Explore** returns
   `iclens_canister_balance_cycles` for a canister the Astelon watches.
3. A canister that sends telemetry shows `source="sdk"` series, for example
   `rpc_server_call_duration_seconds_count{canister_id="<id>"}` after one update call and
   one flush (60 s by default).
4. For canister scraping: Prometheus shows the target **up**, and
   `iclens_metrics_snapshot_timestamp_seconds` advances.
