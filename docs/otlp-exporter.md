# Using the OTLP Metrics Exporter

The Node Express server starts with the OpenTelemetry instrumentation module
loaded before the application. OpenTelemetry automatically observes incoming
HTTP and Express requests, aggregates measurements such as request count and
duration, and periodically pushes those metrics directly to Prometheus using
OTLP over HTTP.

## Metrics collection architecture

```mermaid
flowchart LR
    Client["Client / traffic generator"]

    subgraph NodeContainer["node-express-server container"]
        Express["Express application<br/>HTTP :3000"]
        AutoInstrumentation["OpenTelemetry auto-instrumentation<br/>HTTP and Express instruments"]
        MetricsSDK["OpenTelemetry Metrics SDK<br/>aggregates counters and histograms"]
        Reader["Periodic metric reader<br/>collect every 5 seconds"]
        Exporter["OTLP metric exporter<br/>OTLP/HTTP JSON"]

        Express -->|"request lifecycle observations"| AutoInstrumentation
        AutoInstrumentation -->|"metric measurements"| MetricsSDK
        MetricsSDK -->|"collect"| Reader
        Reader -->|"export"| Exporter
    end

    subgraph PrometheusContainer["prometheus container"]
        Receiver["Prometheus OTLP receiver<br/>POST /api/v1/otlp/v1/metrics"]
        TSDB["Prometheus time-series database"]
        Rules["Recording rules<br/>request rate, error rate, p95 latency"]

        Receiver -->|"store samples"| TSDB
        TSDB -->|"evaluate every 15 seconds"| Rules
        Rules -->|"store derived time series"| TSDB
    end

    Client -->|"HTTP requests"| Express
    Exporter -->|"POST every 5 seconds"| Receiver
```

## How metrics are collected and exported

1. The application starts with `node-express-server/otel/instrumentation.ts` loaded through Node's
   `--import` option. This registers OpenTelemetry before Express is loaded.
2. The Node auto-instrumentations observe incoming HTTP and Express request
   lifecycles without requiring metrics code in each route.
3. The OpenTelemetry Metrics SDK aggregates those observations into counters,
   gauges, and duration histograms.
4. `PeriodicExportingMetricReader` collects the current metrics every five
   seconds.
5. `OTLPMetricExporter` serializes the batch as OTLP/HTTP JSON and sends an HTTP
   `POST` to:

   ```text
   http://prometheus:9090/api/v1/otlp/v1/metrics
   ```

The hostname `prometheus` is the Prometheus service name in
`docker-compose.yml`. Docker's shared `monitoring` network resolves that name
from the `node-express-server` container. Using `localhost` here would point
back to the Node container rather than to Prometheus.

## How Prometheus receives metrics

Prometheus's OTLP receiver is disabled by default. The Prometheus service enables
it with this command-line flag in `docker-compose.yml`:

```text
--web.enable-otlp-receiver
```

This is a push path, so `prometheus/prometheus.yml` does not need a scrape job
for the Node service. Prometheus receives each OTLP batch, translates the
OpenTelemetry metric and attribute names into Prometheus names and labels, and
stores the resulting samples in its time-series database.

For example, the OpenTelemetry histogram `http.server.duration` has the unit
`ms`. Prometheus's default OTLP translation exposes its histogram series with
names such as:

```text
http_server_duration_milliseconds_bucket
http_server_duration_milliseconds_count
http_server_duration_milliseconds_sum
```

The rules in `prometheus/prometheus.rules.yml` use those translated series to
produce request-count, request-rate, error-rate, and p95-latency metrics every
15 seconds.

## Why there is no application `/metrics` endpoint

`OTLPMetricExporter` pushes metrics; it does not start an HTTP server in the
Node process. Therefore, these endpoints do not exist in this setup:

```text
http://localhost:3000/metrics
http://localhost:9464/metrics
```

The Prometheus OTLP receiver endpoint is also not a human-readable metrics page.
It accepts OTLP `POST` requests, so opening it with a browser or sending a `GET`
request returns `405 Method Not Allowed`.

Prometheus itself exposes `http://localhost:9090/metrics`, but that endpoint
contains Prometheus server metrics, not the Node application's stored metrics.

## Run and inspect the metrics

Build and start the containers:

```bash
docker compose up -d --build
```

Generate some application traffic:

```bash
curl http://localhost:3000/
curl http://localhost:3000/greet/hello
curl http://localhost:3000/v1/users
```

Wait at least five seconds for an export, then open the Prometheus query UI at
<http://localhost:9090/query>. This query lists the HTTP metrics received from
OpenTelemetry:

```promql
{__name__=~"http_.*"}
```

To inspect request counts by route and status code, query:

```promql
sum by (http_route, http_status_code) (
  http_server_duration_milliseconds_count{net_host_port="3000"}
)
```

The same query can be sent through the Prometheus HTTP API:

```bash
curl -G 'http://localhost:9090/api/v1/query' \
  --data-urlencode 'query={__name__=~"http_.*"}'
```
