import { NodeSDK } from '@opentelemetry/sdk-node';
import { ConsoleSpanExporter } from '@opentelemetry/sdk-trace-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';

const sdk = new NodeSDK({
    traceExporter: new ConsoleSpanExporter(),
    metricReader: new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({
            url: 'http://prometheus:9090/api/v1/otlp/v1/metrics',
        }),
        // Five seconds is convenient for learning.
        // The normal default is much longer.
        exportIntervalMillis: 5_000
    }),
    instrumentations: [getNodeAutoInstrumentations()],
});

console.log('Starting OpenTelemetry SDK...');
sdk.start();
