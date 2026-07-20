# Grafana Metrics Architecture

## Without Mimir

```text
Express app ───▶ OpenTelemetry Collector ───▶ Prometheus ───▶ Grafana
```

Prometheus stores metrics in its local Docker volume. Grafana queries Prometheus with PromQL and renders dashboards.

## Future: With Mimir

```text
Express app
   │
   ▼
OpenTelemetry Collector
   │
   ▼
Prometheus ─── remote_write ───▶ Mimir ───▶ Object storage (S3)
   │                                ▲
   │ local short-term data          │ PromQL
   ▼                                │
optional local queries           Grafana
```

Mimir becomes the centralized, scalable, long-term metrics backend. Grafana queries Mimir through its Prometheus-compatible API, while Prometheus can retain a short local history.
