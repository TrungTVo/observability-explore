import { NodeSDK } from '@opentelemetry/sdk-node';
import { ConsoleSpanExporter } from '@opentelemetry/sdk-trace-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter({
        url: 'http://otlp-collector:4318/v1/traces',
    }),
    metricReader: new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({
            url: 'http://otlp-collector:4318/v1/metrics',
        }),
        // Five seconds is convenient for learning.
        // The normal default is much longer.
        exportIntervalMillis: 5_000
    }),
    instrumentations: [getNodeAutoInstrumentations()],
});

console.log('Starting OpenTelemetry SDK...');
sdk.start();
