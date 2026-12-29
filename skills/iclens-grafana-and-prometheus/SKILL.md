---
name: iclens-grafana-and-prometheus
description: "Use for Prometheus scrapes of ICP canisters, including saved exporter responses, up and iclens_target_read_success. Check target reads and sample freshness. Connect Grafana to the icLens Prometheus query API, choose PromQL and labels, or diagnose a 401, 503 or empty panel. For alert rules use iclens-alerts."
license: Apache-2.0
compatibility: "Performance data in a separate store, on a Cloud Engine or in an Astelon; Grafana with the built-in Prometheus data source; the latest @iclens/cli for canister scraping"
metadata:
  title: "icLens in Grafana and Prometheus"
  category: Observability
  summary: "Chart icLens Performance data in Grafana, query it with PromQL, and scrape a canister's own metrics."
  keywords: "Grafana, Prometheus, data source, PromQL, /api/v1/query, raw.icp0.io, 503, bearer token, metrics endpoint, scrape, exporter, dashboard, icLens, Astelon, observability"
---

# icLens in Grafana and Prometheus

## What This Is

icLens keeps Performance data in a **store**: a canister of its own, one on a
Cloud Engine, or the one inside an Astelon. Each serves a read-only **Prometheus
query API**, which Grafana's stock Prometheus data source reads unchanged. It is
a query API, not a scrape target: Prometheus cannot scrape a store, and nothing
can write through it.

Separately, Prometheus can scrape an **instrumented canister**. For a saved
exporter response, `up` only confirms the scrape. If
`iclens_target_read_success` is 0, the upstream read failed. This gauge is
specific to the exporter. For a direct scrape check the response and fresh
canister samples instead. For exporter failures, check the
authorized reader, metrics policy, target canister ID and network. Require
a successful read and fresh samples before assessing application health.
Verify the producer ID against the deployment or its matching connect
manifest. A local `iclens.yaml` name alone cannot identify the deployment.

**Find out where the data is first. Never assume an Astelon.** Three things
depend on it:

| | Separate store, or on a Cloud Engine | Inside an Astelon |
| --- | --- | --- |
| Data source URL | `https://<store-id>.raw.icp0.io` | `https://<astelon-id>.raw.icp0.io/metrics` |
| Label that selects a canister | `metra_protected_ic_canister_id` | `canister_id` |
| Who makes the credential | The store's Owner or Admin, [by hand](#a-separate-store) | An Admin, in the console |

With the wrong label a query is valid and returns nothing.

## Prerequisites

- The store's or Astelon's **canister ID**. Ask the user, or read it from
  `iclens.yaml` or `.iclens/connect-N/manifest.json`. Never invent one.
- A person to make the reader credential. An agent never makes it or sees it.
- For canister scraping: the canister instrumented with `@iclens/cli`, and a
  controller identity for it.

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
| `iclens_canister_balance_cycles` | cycles | the SDK's `platform_status`, or an Astelon's polling |
| `iclens_canister_estimated_freeze_seconds` | seconds | the same |
| `iclens_canister_idle_burn_cycles_per_day` | cycles/day | the same |
| `iclens_canister_memory_bytes`, `iclens_canister_memory_stable_bytes`, `iclens_canister_memory_wasm_bytes` | bytes | the same |
| `iclens_canister_status_code` | 0 running, 1 stopping, 2 stopped | use independent polling for downtime |
| `iclens_canister_query_calls_total` | count | the same |
| `iclens_canister_consumed_cycles_total` for the total, and `iclens_canister_consumed_*_cycles_total` for each kind | cycles | SDK, with `cycle_consumption` enabled and the canister already its own controller. Do not change controllers to collect a metric. |
| `rpc_server_call_duration_seconds_count{rpc_method, error_type}` | calls received; `error_type` is there only if the call was rejected | SDK |
| `rpc_server_call_duration_seconds_bucket`, `_sum` | seconds | SDK |
| `rpc_client_call_duration_seconds_bucket`, `_count`, `_sum` | the same for calls it makes | SDK |
| `iclens_canister_availability_up`, `iclens_canister_availability_round_trip_milliseconds` | 1/0, ms | an Astelon's availability checks |
| `iclens_canister_last_report_timestamp_seconds` | Unix seconds | the Astelon's sender-health sweep |
| Custom metrics | as named in code | SDK |

Names follow Prometheus conventions: the unit is a suffix, counters end in
`_total`, histograms add `_bucket`, `_count` and `_sum`.

**Panels that work.** These are for a separate store. In an Astelon, write
`canister_id` for `metra_protected_ic_canister_id`.

```promql
# Error ratio per method, last 5 minutes
sum by (metra_protected_ic_canister_id, rpc_method) (rate(rpc_server_call_duration_seconds_count{error_type!=""}[5m]))
  / sum by (metra_protected_ic_canister_id, rpc_method) (rate(rpc_server_call_duration_seconds_count[5m]))

# p95 latency per method
histogram_quantile(0.95, sum by (le, rpc_method) (rate(rpc_server_call_duration_seconds_bucket{metra_protected_ic_canister_id="<id>"}[5m])))

# Days of runway at idle burn
iclens_canister_estimated_freeze_seconds / 86400

# Cycles burned per hour, from the SDK
sum by (metra_protected_ic_canister_id) (increase(iclens_canister_consumed_cycles_total[1h]))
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

### 4. Scrape one canister with Prometheus

Both routes read the canister's own registry. Verify freshness using the
snapshot timestamp for A. Only B exposes `iclens_target_read_success`.

**A. A certified HTTP route** (the canister serves `/metrics`). In
`iclens.yaml`:

```yaml
metrics:
  scrape:
    path: /metrics
    certified: true
```

Review the instrumented build and its HTTP and certification behavior with
the owner. After their release a controller sets
`http_token_digest` in the canister's policy to the 32-byte SHA-256 of the
full header value `Bearer <token>` (with `certified: false`, the digest of the
token alone). With certification off, an authorized HTTP query requests
an upgrade to an update. Budget for those calls. For the certified
example configure Prometheus as follows.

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
or writes certified data. Use B then. Certified scrapes read the last
snapshot, written every `metrics.scrape.snapshot_seconds` (15 by default).

**B. A signed query through a loopback exporter**, with no canister changes:

```bash
npm exec --no -- iclens metrics export CANISTER_ID 9109 /path/to/token -- --network ic --identity READER
```

It serves `http://127.0.0.1:9109/metrics` for Prometheus, signs each read with the
user's dedicated reader identity, and expects the token file to hold a
private token of 32–256 printable ASCII bytes, readable only by its owner.
Choose an authorized metrics identity and the correct network explicitly.
For a one-off mainnet read use
`npm exec --no -- iclens metrics read CANISTER_ID -- --network ic --identity READER`.

Scraping and pushing are independent: `metrics.push.enabled: false` keeps the
endpoint without sending to a store; `metrics.scrape.enabled: false` keeps
the push and removes private reads.

## Verify It Works

1. `curl` with the credential to `/api/v1/status/buildinfo` after the URL returns
   HTTP 200 with JSON. 401 means a wrong or missing header. 503 with
   `backend_response_verification` means the non-raw address; 503 with
   `Prometheus HTTP is disabled` means no credential is active.
2. Grafana's **Save & test** succeeds, and **Explore** returns
   `iclens_canister_balance_cycles` for a canister that sends data.
3. Wait for normal traffic and a flush (60 s by default). Check
   `rpc_server_call_duration_seconds_count` with the store's label. Other
   metric groups can arrive independently. Never place an order or make
   a payment to test a chart. Before suggesting a synthetic update, verify
   the test environment and method are harmless and get explicit approval.
4. On the loopback exporter, confirm `iclens_target_read_success 1` and
   fresh samples for the intended target. On the certified route check whether
   `iclens_metrics_snapshot_timestamp_seconds` advances at the configured interval.
