# Observability and Monitoring

## Branches

- [`prometheus-exporter`](https://github.com/TrungTVo/observability-explore/tree/prometheus-exporter): A Node Express server with OpenTelemetry auto-instrumentation and Prometheus exporter. The application is instrumented to collect metrics such as request count, duration, and error rate, which are exposed in Prometheus format. Prometheus scrapes the metrics endpoint and stores the data in its time-series database. Recording rules are defined to compute derived metrics such as request rate, error rate, and p95 latency.

- [`otlp-exporter`](https://github.com/TrungTVo/observability-explore/tree/otlp-exporter): A Node Express server with OpenTelemetry auto-instrumentation and OTLP metric exporter. The application is instrumented to collect metrics such as request count, duration, and error rate, which are exported to Prometheus using OTLP over HTTP. Prometheus receives the metrics through its OTLP receiver and stores the data in its time-series database. Recording rules are defined to compute derived metrics such as request rate, error rate, and p95 latency.