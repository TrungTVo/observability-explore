# Using Prometheus Exporter

The Node Express server is started with the OpenTelemetry instrumentation module
loaded before the application. OpenTelemetry automatically instruments incoming
HTTP and Express requests, aggregates measurements such as request count and
duration, and exposes them in Prometheus format through the Prometheus exporter.

## Metrics collection architecture

```mermaid
flowchart LR
    Client["Client / traffic generator"]

    subgraph NodeContainer["node-express-server container"]
        Express["Express application<br/>HTTP :3000"]
        AutoInstrumentation["OpenTelemetry auto-instrumentation<br/>HTTP and Express instruments"]
        MetricsSDK["OpenTelemetry Metrics SDK<br/>aggregates counters and histograms"]
        Exporter["Prometheus exporter<br/>GET /metrics on :9464"]

        Express -->|"request lifecycle observations"| AutoInstrumentation
        AutoInstrumentation -->|"metric measurements"| MetricsSDK
        MetricsSDK -->|"collect on scrape"| Exporter
    end

    subgraph PrometheusContainer["prometheus container"]
        Scraper["Prometheus scraper<br/>job: node-express-server"]
        TSDB["Prometheus time-series database"]
        Rules["Recording rules<br/>request rate, error rate, p95 latency"]

        Scraper -->|"store samples"| TSDB
        TSDB -->|"evaluate every 15 seconds"| Rules
        Rules -->|"store derived time series"| TSDB
    end

    Client -->|"HTTP requests"| Express
    Scraper -->|"HTTP GET node-express-server:9464/metrics<br/>every 15 seconds"| Exporter
    Exporter -->|"Prometheus text exposition response"| Scraper
```

## How metrics are collected

1. The application starts with `node-express-server/otel/instrumentation.ts` loaded by Node's
   `--import` option, so instrumentation is registered before Express is loaded.
2. OpenTelemetry's Node auto-instrumentations observe the incoming HTTP and
   Express request lifecycle without requiring metrics code in each route.
3. The OpenTelemetry Metrics SDK aggregates those observations into metric data,
   including counters and duration histograms.
4. `PrometheusExporter` starts an HTTP metrics endpoint on port `9464`. The
   Express application continues to serve application traffic separately on port
   `3000`.

## How Prometheus pulls metrics

Prometheus uses a pull model: the exporter does not send metrics to Prometheus.
The `node-express-server` scrape job in `prometheus/prometheus.yml` resolves the
Express container through the shared Docker network and requests:

```text
http://node-express-server:9464/metrics
```

The global scrape interval is `15s`. For each successful scrape, Prometheus
parses the exporter response, adds scrape-target labels such as
`job="node-express-server"` and `app="node-express-server"`, and stores the
samples in its time-series database. It also evaluates the recording rules in
`prometheus/prometheus.rules.yml` every 15 seconds to produce request-count,
request-rate, error-rate, and p95-latency series.
