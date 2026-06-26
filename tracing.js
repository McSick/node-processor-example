// tracing.js
//
// Loaded via:  node --require ./tracing.js server.js
// so the SDK is initialized BEFORE any instrumented library is required.

const { NodeSDK } = require('@opentelemetry/sdk-node');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');
const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
const { resourceFromAttributes } = require('@opentelemetry/resources');
const { BatchSpanProcessor } = require('@opentelemetry/sdk-trace-base');
const {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
} = require('@opentelemetry/semantic-conventions');

const { GlobalAttributeSpanProcessor } = require('./GlobalAttributeSpanProcessor');
const { getContextAttributes } = require('./requestContext');

// Exporter config comes from env vars (standard OTLP):
//   OTEL_EXPORTER_OTLP_ENDPOINT   e.g. https://api.honeycomb.io
//   OTEL_EXPORTER_OTLP_HEADERS    e.g. x-honeycomb-team=YOUR_API_KEY
// If unset it defaults to http://localhost:4318 (a local collector).
const exporter = new OTLPTraceExporter();

const sdk = new NodeSDK({
  resource: resourceFromAttributes({
    [ATTR_SERVICE_NAME]: 'node-processor-example',
    [ATTR_SERVICE_VERSION]: '1.0.0',
  }),
  // The order matters: our enrichment processor runs onStart first, THEN the
  // BatchSpanProcessor ships the (now-enriched) span to the exporter.
  spanProcessors: [
    new GlobalAttributeSpanProcessor({
      getContextAttributes,
      staticAttributes: {
        'deployment.environment': process.env.DEPLOY_ENV || 'local',
      },
    }),
    new BatchSpanProcessor(exporter),
  ],
  instrumentations: [
    getNodeAutoInstrumentations({
      // fs instrumentation is noisy/expensive at startup — turn it off.
      '@opentelemetry/instrumentation-fs': { enabled: false },
    }),
  ],
});

sdk.start();
console.log('[otel] tracing started — exporting to', process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318');

process.on('SIGTERM', () => sdk.shutdown().finally(() => process.exit(0)));
