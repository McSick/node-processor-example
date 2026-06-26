# Node.js + OpenTelemetry: global attribute capture via a custom SpanProcessor

A tiny Express app that stamps `user.id` (and any other field you choose) onto
**every** span — auto-instrumented HTTP/DB spans included — **without** sprinkling
`span.setAttribute()` across your codebase. This is the direct answer to the
customer's main question.

## Run it

```bash
npm install

# Point at Honeycomb (or any OTLP endpoint). Defaults to http://localhost:4318.
export OTEL_EXPORTER_OTLP_ENDPOINT="https://api.honeycomb.io"
export OTEL_EXPORTER_OTLP_HEADERS="x-honeycomb-team=YOUR_API_KEY"

npm start          # node --require ./tracing.js server.js
npm run load       # in another terminal: sends traffic as alice/bob/carol
```

Then in Honeycomb, every span carries `user.id`, `tenant.id`, `app.request_id`,
and `deployment.environment`.

## How it works (3 files)

1. **`requestContext.js`** — `AsyncLocalStorage` holds a per-request bag of
   attributes. It follows the async call chain automatically.
2. **`server.js`** — ONE middleware captures `user.id` etc. *once* from the
   incoming request (header / JWT / session). That's the only instrumentation
   code you write.
3. **`GlobalAttributeSpanProcessor.js`** — a custom `SpanProcessor`. Its
   `onStart` and `onEnding` hooks fire for *every* span and copy the
   request-scoped bag onto each one (both hooks see a writable span).