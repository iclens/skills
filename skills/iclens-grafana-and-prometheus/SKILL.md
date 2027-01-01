---
name: iclens-grafana-and-prometheus
description: "Use for Prometheus scrapes of ICP canisters, including saved exporter responses, up and iclens_target_read_success. Check target reads and sample freshness. Connect Grafana to the icLens Prometheus query API, choose PromQL and labels, or diagnose a 401, 503 or empty panel. For alert rules use iclens-alerts."
license: Apache-2.0
compatibility: "Requires a Performance store, a reader credential and the built-in Grafana Prometheus data source. Direct scrapes require an independently configured endpoint."
metadata:
  title: "icLens in Grafana and Prometheus"
  category: Observability
  summary: "Chart Performance data in Grafana, query it with PromQL and check scrape freshness."
  keywords: "Grafana, Prometheus, data source, PromQL, /api/v1/query, raw.icp0.io, 503, bearer token, metrics endpoint, scrape, exporter, dashboard, icLens, Astelon, observability"
---

# icLens in Grafana and Prometheus

## What This Is

icLens keeps Performance data in a **store**: a canister of its own, one on a
Cloud Engine, or the one inside an Astelon. Each serves a read-only **Prometheus
query API**, which Grafana's stock Prometheus data source reads unchanged. It is
a query API, not a scrape target: Prometheus cannot scrape a store, and nothing
can write through it.

A direct Prometheus scrape requires a separate application endpoint or
exporter. The in-code SDK sends measurements to receivers. It does not
install a scrape handler. For a saved exporter response, `up` only proves
the scrape succeeded. If `iclens_target_read_success` is 0, the upstream
read failed. Confirm the target canister ID and network, authorized reader,
metrics policy and freshness before drawing a conclusion.

**Find out where the data is first. Never assume an Astelon.** Three things
depend on it:

| | Separate store, or on a Cloud Engine | Inside an Astelon |
| --- | --- | --- |
| Data source URL | `https://<store-id>.raw.icp0.io` | `https://<astelon-id>.raw.icp0.io/metrics` |
| Label that selects a canister | `metra_protected_ic_canister_id` | `canister_id` |
| Who makes the credential | The store's Owner or Admin, [by hand](#a-separate-store) | An Admin, in the console |

With the wrong label a query is valid and returns nothing.

## Prerequisites

- Confirm the store ID from the console, the installed destination query
  and the reviewed `.iclens-source.json` journal. Never invent an ID.
- The owner creates and stores the reader credential. Keep the value out
  of chat, Git, URLs, logs and screenshots.

## Mistakes That Break It

1. **Using the normal address.** `https://<id>.icp0.io` returns
   **503** with `backend_response_verification`: the answers are not
   certified, so the boundary node refuses them. Use
   `https://<id>.raw.icp0.io`, with `/metrics` for an Astelon. On the raw
   address, 503 with `Prometheus HTTP is disabled` means no credential is active.

2. **The wrong end of the URL.** An Astelon's API lives under `/metrics`, a
   separate store's does not. Grafana appends `/api/v1/...` itself, so never
   add that.

3. **Sending the credential any other way.** The only accepted form is the
   header `Authorization: Bearer <credential>`. Anything else returns 401 with
   `reader authentication failed`. Never put the credential in a URL, a
   committed file or a dashboard JSON.

4. **Guessing a metric name.** Requests are
   **`rpc_server_call_duration_seconds`** (received) and
   **`rpc_client_call_duration_seconds`** (made), with `rpc_method`, and with
   `error_type` only on a rejected call. A query on a name nothing sends returns
   an empty result, not an error.

5. **Assuming full Prometheus.** A store runs a bounded PromQL subset (see
   PromQL below). Composite durations such as `1h30m` are rejected. Long
   windows over many canisters can exhaust one query's budget and return 422
   with `errorType: "execution"`. Confirm budget exhaustion in the message.
   Other execution errors can also return 422. Unsupported expressions
   return 400 `bad_data`. A client timeout can yield 503 `timeout`.

6. **Expecting Logs or Requests.** The credential reads Performance
   only. The rest is read in icLens, which exports nothing over OTLP or Loki.

7. **Scraping a store with Prometheus.** There is no `/federate` and no
   exposition endpoint, on an Astelon or a separate store. Use Grafana (or a
   PromQL client) against it, and scrape canisters directly when you need Prometheus.

## Implementation

### 1. The credential (a person does this)

Ask the user to paste the credential into Grafana or a local secret file
themselves.

#### An Astelon

An Admin opens **Settings › Outside tools › Grafana › Make a key**.
Save the key once in the intended secret store. For an existing reader use
**How to connect**. **Make a new key** retires the previous key immediately.
Plan the client update first. Never rotate or disable it for diagnosis.

#### A separate store

The console does not issue this one. An Owner or Admin of the store creates it
as https://docs.iclens.io/concepts/opentelemetry/ describes. Only its SHA-256
digest goes to the store, never the credential itself. Do not create it for them
or ask to see it.

### 2. Grafana data source

**Connections › Data sources › Add data source › Prometheus**:

| Field | Value |
| --- | --- |
| Prometheus server URL | From the table at the top |
| HTTP headers | `Authorization` = `Bearer <credential>` |
| Scrape interval | `60s` for a default sender. Use a fixed `[5m]` rate window. Grafana macros can expand to unsupported durations such as `4m0s` |
| HTTP method | `POST` or `GET`. Both work for queries |

Select **Save & test**. Provisioned as code:

```yaml
apiVersion: 1
datasources:
  - name: icLens
    type: prometheus
    access: proxy
    url: https://<astelon-id>.raw.icp0.io/metrics # a separate store: no /metrics
    jsonData:
      timeInterval: 60s
      httpHeaderName1: Authorization
    secureJsonData:
      httpHeaderValue1: Bearer ${ICLENS_READER_CREDENTIAL}
```

Keep the credential in an environment variable or secret store, not in the
file.

On a local `icp` network the address is
`http://<id>.raw.localhost:<gateway-port>`, with `/metrics` for an Astelon.

### 3. Query it

Routes, after the data source URL:

| Route | Methods |
| --- | --- |
| `/api/v1/query`, `/api/v1/query_range` | GET, POST |
| `/api/v1/labels`, `/api/v1/series` | GET, POST |
| `/api/v1/label/<name>/values` | GET |
| `/api/v1/metadata`, `/api/v1/status/buildinfo` | GET |

For a local test have the owner supply the full Authorization header in a
private curl header file. Keep the token out of command arguments and logs.

```bash
curl -sS -H "@$HOME/.config/iclens-reader.header" \
  "https://<astelon-id>.raw.icp0.io/metrics/api/v1/query" \
  --data-urlencode 'query=count(iclens_canister_balance_cycles)'
```

Discover before you write queries: `/api/v1/labels`, then
`/api/v1/label/__name__/values`.

**Labels**

| Label | Where | Value |
| --- | --- | --- |
| `metra_protected_ic_canister_id` | Data a canister sent, in any store | The canister's principal |
| `canister_id` | An Astelon only | The same |
| `source` | An Astelon only | `monitor` when the Astelon polled it, `sdk` when the canister sent it |

**Series worth knowing**

| Series | Unit | From |
| --- | --- | --- |
| `iclens_canister_balance_cycles` | cycles | Astelon polling |
| `iclens_canister_estimated_freeze_seconds` | seconds | the same |
| `iclens_canister_idle_burn_cycles_per_day` | cycles/day | the same |
| `iclens_canister_memory_bytes`, `iclens_canister_memory_stable_bytes`, `iclens_canister_memory_wasm_bytes` | bytes | the same |
| `iclens_canister_status_code` | 0 running, 1 stopping, 2 stopped | use independent polling for downtime |
| `iclens_canister_query_calls_total` | count | the same |
| `rpc_server_call_duration_seconds_count{rpc_method, error_type}` | calls received; `error_type` is there only for a recorded failure | SDK |
| `rpc_server_call_duration_seconds_bucket`, `_sum` | seconds | SDK |
| `rpc_client_call_duration_seconds_bucket`, `_count`, `_sum` | the same for calls it makes | SDK |
| `iclens_canister_availability_up`, `iclens_canister_availability_round_trip_milliseconds` | 1/0, ms | an Astelon's availability checks |
| `iclens_canister_last_report_timestamp_seconds` | Unix seconds | the Astelon's sender-health sweep |
| Custom metrics | as named in code | SDK |

Names follow Prometheus conventions: the unit is a suffix, counters end in
`_total`, histograms add `_bucket`, `_count` and `_sum`.

**Dashboard panels.** The first two queries read SDK data in a separate
store. In Astelon, replace `metra_protected_ic_canister_id` with `canister_id`.
The last two depend on Astelon polling. Use them only when those platform
samples are available and the canister pays its own cycles.

```promql
# Error ratio per method, last 5 minutes
sum by (metra_protected_ic_canister_id, rpc_method) (rate(rpc_server_call_duration_seconds_count{error_type!=""}[5m]))
  / sum by (metra_protected_ic_canister_id, rpc_method) (rate(rpc_server_call_duration_seconds_count[5m]))

# p95 latency per method
histogram_quantile(0.95, sum by (le, rpc_method) (rate(rpc_server_call_duration_seconds_bucket{metra_protected_ic_canister_id="<id>"}[5m])))

# Days of runway from Astelon polling
iclens_canister_estimated_freeze_seconds{canister_id="<id>",source="monitor"} / 86400

# Cycles consumed in the past hour from Astelon polling
sum by (canister_id) (increase(iclens_canister_consumed_cycles_total{canister_id="<id>",source="monitor"}[1h]))
```

**PromQL support.** Metra supports single-unit windows, aggregations,
`rate`, `increase`, `irate`, `delta`, `idelta`, over-time functions,
`histogram_quantile`, `offset`, `@`, subqueries and vector matching with
`on`, `ignoring`, `group_left` and `group_right`. See the
[query reference](https://docs.iclens.io/components/metra/query/).
Keep queries bounded by producer and time. A chart using `offset` or a
subquery can still fail the standalone alert preview, which excludes
both, excludes `@` and caps ranges at five minutes.

For a specific panel filter the same principal on both sides of the
ratio. Separate measured zero failures from an absent rejection series.
Require a positive request denominator for a percentage. Missing samples,
no traffic and a failed read need different explanations. Preserve `le`
for percentiles and `rpc_method` for per-method aggregation.

### 4. Check a Prometheus scrape

Use only a scrape endpoint the application already serves. Confirm its
authentication and path with the owner. For an existing exporter, compare
the target ID and read identity with the deployment. Inspect the most
recent successful upstream read and the sample timestamp. A successful
HTTP scrape with stale data cannot confirm application health.

For a service that already exposes an authorized HTTPS scrape endpoint,
configure the reader through a credential file. Substitute the endpoint
owned by the application. Do not use the store's query API as this target.

```yaml
scrape_configs:
  - job_name: application
    scheme: https
    metrics_path: /metrics
    authorization:
      credentials_file: /run/secrets/prometheus-reader
    static_configs:
      - targets: ["metrics.example.org"]
```

## Verify It Works

1. `curl` with the credential to `/api/v1/status/buildinfo` after the URL returns
   HTTP 200 with JSON. 401 means a wrong or missing header. 503 with
   `backend_response_verification` means the non-raw address; 503 with
   `Prometheus HTTP is disabled` means no credential is active.
2. Grafana's **Save & test** succeeds, and **Explore** returns
   the measured method's call count for a canister with recent traffic.
3. Wait for ordinary traffic and a successful report. Check
   `rpc_server_call_duration_seconds_count` with the store's label. Other
   metric groups can arrive independently. Never place an order or make
   a payment to test a chart. Before suggesting a synthetic update, verify
   the test environment and method are harmless and get explicit approval.
4. For a separate exporter, check each target's read result and freshness.
   A failed upstream read leaves the current application state unknown.
