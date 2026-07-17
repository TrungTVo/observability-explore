# Using the OTLP Collector

The OpenTelemetry Collector sits between the Node application and
Prometheus. The application sends vendor-neutral OTLP data to the Collector, and
the Collector becomes the central place for debugging, processing, and routing
telemetry to one or more backends.

The Collector does not create application telemetry by itself. The OpenTelemetry
SDK and auto-instrumentations inside the Node process create the spans and
metrics; the Collector receives and forwards them.

```
Node application
    │
    │ POST http://otlp-collector:4318/v1/metrics
    ▼
OpenTelemetry Collector
    │
    │ POST http://prometheus:9090/api/v1/otlp/v1/metrics
    ▼
Prometheus
```

| Component | Runs where? | Responsibility |
|---|---|---|
| OTLP exporter | Inside the Node application | Converts metrics into OTLP and sends them somewhere |
| OpenTelemetry Collector | Separate process/container | Receives, processes, and forwards telemetry |

```
Node application ──OTLP──▶ OpenTelemetry Collector ──▶ Prometheus
        │                          │
   OTLP exporter             OTLP receiver
                             processors
                             backend exporter
```

## Why put a Collector in the middle?

The application could push metrics directly to Prometheus, but using a Collector
decouples application instrumentation from a particular backend. Applications
only need to know how to send OTLP. Backend URLs, credentials, retries, batching,
filtering, enrichment, and routing can then be managed in the Collector.

For this learning project, the Collector also provides two useful ways to see
what is happening:

- The `debug` exporter writes received telemetry to the Collector logs.
- The zPages extension exposes live diagnostic pages for trace activity.

OpenTelemetry recommends a Collector for most service deployments, while direct
export remains reasonable for development and small setups. See the
[OpenTelemetry Collector overview](https://opentelemetry.io/docs/collector/).

## Complete repository architecture

```mermaid
flowchart LR
    Client["Client / traffic generator"]

    subgraph AppContainer["node-express-server container"]
        Express["Express application<br/>HTTP :3000"]
        Instrumentation["OpenTelemetry auto-instrumentation"]
        TraceExporter["OTLP trace exporter"]
        MetricReader["Periodic metric reader<br/>every 5 seconds"]
        MetricExporter["OTLP metric exporter"]

        Express -->|"request lifecycle"| Instrumentation
        Instrumentation -->|"spans"| TraceExporter
        Instrumentation -->|"metric measurements"| MetricReader
        MetricReader --> MetricExporter
    end

    subgraph CollectorContainer["otlp-collector container"]
        HTTPReceiver["OTLP/HTTP receiver<br/>:4318"]
        GRPCReceiver["OTLP/gRPC receiver<br/>:4317"]
        TracePipeline["traces pipeline"]
        MetricPipeline["metrics pipeline"]
        LogPipeline["logs pipeline"]
        DebugExporter["debug exporter"]
        PromExporter["otlphttp/prometheus exporter"]
        InternalTracing["Collector internal tracing"]
        ZPages["zPages<br/>:55679"]

        HTTPReceiver --> TracePipeline
        HTTPReceiver --> MetricPipeline
        HTTPReceiver --> LogPipeline
        GRPCReceiver --> TracePipeline
        GRPCReceiver --> MetricPipeline
        GRPCReceiver --> LogPipeline
        TracePipeline --> DebugExporter
        MetricPipeline --> DebugExporter
        LogPipeline --> DebugExporter
        MetricPipeline --> PromExporter
        InternalTracing -->|"self-export through OTLP/HTTP"| HTTPReceiver
        InternalTracing --> ZPages
    end

    subgraph PrometheusContainer["prometheus container"]
        PromReceiver["Prometheus OTLP receiver<br/>:9090/api/v1/otlp/v1/metrics"]
        TSDB["Prometheus TSDB"]
        Rules["Recording rules"]

        PromReceiver --> TSDB
        TSDB --> Rules
    end

    Client -->|"HTTP request"| Express
    TraceExporter -->|"POST /v1/traces"| HTTPReceiver
    MetricExporter -->|"POST /v1/metrics"| HTTPReceiver
    PromExporter -->|"OTLP/HTTP"| PromReceiver
```

## Signal routing at a glance

| Signal | Source | Collector pipeline | Current exporters | Final result |
|---|---|---|---|---|
| Application metrics | Node OTLP metric exporter | `metrics` | `debug`, `otlphttp/prometheus` | Logged by the Collector and stored in Prometheus |
| Application traces | Node OTLP trace exporter | `traces` | `debug` | Logged by the Collector; not stored in Prometheus |
| Application logs | No SDK log exporter is currently configured | `logs` is ready to receive | `debug` | No application logs arrive yet |
| Collector internal traces | Collector `service.telemetry.traces` | Sent back through the OTLP receiver into `traces` | `debug` | Collector operations appear in its own debug output and zPages |

The three pipelines are independent. Enabling a `logs` pipeline does not make
ordinary `console.log` calls into OTLP logs, and sending traces to the Collector
does not make Prometheus store them. Prometheus is the metric backend in this
repository.

## Configuration walkthrough

The Collector configuration is mounted from
`node-express-server/otel/collector-config.yaml` into the container at
`/etc/otelcol/config.yaml`.

### 1. OTLP receivers

```yaml
receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
      http:
        endpoint: 0.0.0.0:4318
```

One logical `otlp` receiver accepts two transports:

- Port `4317` accepts OTLP over gRPC.
- Port `4318` accepts OTLP over HTTP.

The Node application currently uses HTTP and sends to the signal-specific paths
`/v1/traces` and `/v1/metrics`. Port `4317` is available for learning or for a
future client that uses gRPC.

Both endpoints listen on `0.0.0.0` so they are reachable through the container
network. The Compose service name `otlp-collector` is the hostname used by the
Node container; `localhost` inside the Node container would point back to Node.

### 2. Exporters

```yaml
exporters:
  debug:
    verbosity: detailed
  otlphttp/prometheus:
    metrics_endpoint: http://prometheus:9090/api/v1/otlp/v1/metrics
```

The `debug` exporter prints complete telemetry payloads to the Collector logs.
This is intentionally verbose and useful for learning, but it would be noisy in
a production environment.

`otlphttp/prometheus` is a named instance of the Collector's OTLP/HTTP exporter.
Only the metrics pipeline references it. It pushes metrics to Prometheus's OTLP
receiver using the Docker service hostname `prometheus`.

Prometheus must be started with `--web.enable-otlp-receiver`; this repository
sets that flag in `docker-compose.yml`. Prometheus documents the receiving path
as `/api/v1/otlp/v1/metrics` in its
[OTLP guide](https://prometheus.io/docs/guides/opentelemetry/).

### 3. Service pipelines

```yaml
service:
  pipelines:
    traces:
      receivers: [otlp]
      exporters: [debug]
    metrics:
      receivers: [otlp]
      exporters: [debug, otlphttp/prometheus]
    logs:
      receivers: [otlp]
      exporters: [debug]
```

Defining a component under `receivers`, `exporters`, or `extensions` does not
activate it. A signal pipeline must reference the receiver and exporters under
`service.pipelines`. The Collector connects them according to the receiver,
processor, and exporter stages of that pipeline.

The conceptual diagram near the top includes processors because processors are
one of the Collector's main extension points. The current application pipelines
do not configure any processors: data travels directly from the OTLP receiver to
the exporters. A `batch` or `memory_limiter` processor can be added later when
exploring more production-oriented behavior.

### 4. Collector internal traces

```yaml
service:
  telemetry:
    traces:
      level: basic
      processors:
        - batch:
            exporter:
              otlp:
                protocol: http/protobuf
                endpoint: http://otlp-collector:4318
```

This block is separate from `service.pipelines`. It configures telemetry created
by the Collector about its own operation. Internal traces are batched and sent
back to the Collector's OTLP/HTTP receiver. They then enter the normal `traces`
pipeline and are printed by the `debug` exporter.

Collector internal tracing is currently experimental, so its span names and
attributes may change between Collector versions. The
[internal telemetry documentation](https://opentelemetry.io/docs/collector/internal-telemetry/)
describes this configuration separately from application pipelines.

### 5. zPages

```yaml
extensions:
  zpages:
    endpoint: 0.0.0.0:55679

service:
  extensions: [zpages]
```

The first block defines zPages; `service.extensions` activates it. With the
Compose port mapping, the trace page is available at:

```text
http://localhost:55679/debug/tracez
```

zPages is a live diagnostic tool rather than a durable trace backend. Its trace
view is useful for finding errors, slow spans, and spans that never ended. The
[Collector troubleshooting guide](https://opentelemetry.io/docs/collector/troubleshooting/#zpages)
describes the available diagnostics.

## End-to-end metric flow

For one request to the Express application, the metric path is:

1. A client calls the application on `http://localhost:3000`.
2. HTTP and Express auto-instrumentations record request attributes and duration.
3. `PeriodicExportingMetricReader` collects metrics every five seconds.
4. The Node OTLP exporter posts them to
   `http://otlp-collector:4318/v1/metrics`.
5. The Collector's `metrics` pipeline sends one copy to the detailed `debug`
   exporter and one copy to `otlphttp/prometheus`.
6. The latter posts to
   `http://prometheus:9090/api/v1/otlp/v1/metrics`.
7. Prometheus translates OTLP metric names and attributes, stores the samples,
   and evaluates `prometheus/prometheus.rules.yml` every 15 seconds.

This is a push path. The Node application and Collector do not expose an
application `/metrics` endpoint, and Prometheus does not need a scrape job for
the Node service.

## Run the complete stack

Docker Desktop or another Docker daemon must be running first. From the project
root, build and start the services:

```bash
docker compose up -d --build
docker compose ps
```

Generate application traffic:

```bash
curl http://localhost:3000/
curl http://localhost:3000/greet/hello
curl http://localhost:3000/v1/users
```

The demo routes intentionally add latency and sometimes return HTTP 500, so a
failed request does not necessarily indicate an observability problem.

## Verify each hop

### Application to Collector

Follow the Collector logs while generating traffic:

```bash
docker compose logs -f otlp-collector
```

The detailed `debug` exporter should print resource metrics and spans containing
`service.name: node-express-server`. Seeing them proves that the application can
reach the OTLP receiver and that the relevant pipeline is active.

### Collector traces and zPages

Open <http://localhost:55679/debug/tracez>. Collector internal trace activity
should appear after traffic is generated. zPages helps inspect how the Collector
is operating; use the detailed debug-exporter logs to inspect the application
span payloads passing through the trace pipeline. Neither view is durable trace
storage, and traces are not sent to Prometheus.

### Collector to Prometheus

Wait at least five seconds after generating traffic, then open the Prometheus
query UI at <http://localhost:9090/query> and run:

```promql
{__name__=~"http_.*"}
```

To see request counts by route and status:

```promql
sum by (http_route, http_status_code) (
  http_server_duration_milliseconds_count{net_host_port="3000"}
)
```

If the Collector logs contain metrics but this query is empty, the problem is
between the Collector exporter and Prometheus rather than between the
application and Collector.

## Troubleshooting

| Symptom | Likely cause | What to check |
|---|---|---|
| Node starts, but the Collector logs show no application data | Wrong hostname, port, or signal path | Use `otlp-collector:4318/v1/metrics` and `/v1/traces` from the Node container |
| Connection to `localhost:4318` is refused inside Node | `localhost` refers to the Node container | Use the Compose service name `otlp-collector` |
| Metrics appear in Collector logs but not Prometheus | Prometheus OTLP receiver is disabled or the exporter endpoint is wrong | Check `--web.enable-otlp-receiver` and `/api/v1/otlp/v1/metrics` |
| Traces appear in Collector logs but not Prometheus | Expected behavior | Prometheus is only configured as the metrics backend; add a trace backend for storage and search |
| `/metrics` is missing from the Node service | Expected behavior | OTLP exporters push periodically and do not create a Prometheus scrape endpoint |
| zPages cannot be opened | Extension or port is unavailable | Check `service.extensions`, port `55679`, and `docker compose ps` |
| Collector rejects the configuration | Invalid component name or version mismatch | Run the validation command with Collector `0.156.0` |
| Source changes do not appear in the container | The Node image is stale | Run `docker compose up -d --build` |

## Development versus production

This configuration is intentionally transparent rather than production-ready:

- `debug` with `verbosity: detailed` can produce large logs and may expose
  telemetry attributes.
- OTLP traffic uses plain HTTP without authentication or TLS.
- Receiver and zPages ports are published by Docker. A mapping such as
  `55679:55679` binds beyond loopback on typical Docker installations despite
  the nearby "local access only" comment. Use `127.0.0.1:55679:55679` when the
  diagnostic UI should only be reachable from the host.
- The application pipelines do not yet use batching, memory limiting, filtering,
  or attribute redaction.
- Application traces are printed by the debug exporter, and Collector internal
  traces are visible transiently in zPages. Neither is retained in a trace
  backend such as Jaeger or Tempo.

These omissions keep the data path easy to inspect. They are natural next steps
after the basic receiver-pipeline-exporter model is clear.
