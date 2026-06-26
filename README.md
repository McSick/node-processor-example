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

---

## Answering the customer's questions

### 1. Is global attribute capture possible without manual `span.setAttribute()`?

**Yes — this repo is the proof.** A custom `SpanProcessor` sees every span the
SDK creates (yours *and* the auto-instrumentation's). In `onStart`/`onEnd` you
copy values from request-scoped storage onto the span. You instrument **once**
in middleware; the processor fans it out everywhere.

This is the recommended, supported pattern. Two practical notes baked into the
code:

- **Late-bound values & the root span (and why `onStart` isn't enough).** The
  root `GET /checkout` span is created *before* your middleware runs, so
  `onStart` can't see `user.id` for it yet. We therefore *also* re-apply
  request-scoped attributes in **`onEnding(span)`** — a hook where the span is
  still **writable**, so plain `span.setAttribute()` works. Every span *ends*
  after the value is known, so this guarantees `user.id` lands on all spans,
  including the root.

  ⚠️ Do **not** try to do this in `onEnd`: there the span is a read-only
  `ReadableSpan`, and `setAttribute()` silently no-ops (`Span.js` guards on
  `_isSpanEnded()`). `onEnding` was added in **`@opentelemetry/sdk-trace-base`
  2.x** precisely for last-mile, still-writable enrichment — which is why this
  example pins the 2.x SDK line. On the 1.x SDK there is no `onEnding`; people
  resort to mutating `span.attributes` directly in `onEnd`, which works only
  because it bypasses the public API (and its span-limit checks) — avoid it if
  you can use 2.x.
- **Mapping incoming fields.** "Map a specific incoming field to a span" = read
  it off the request in middleware (`req.header('x-user-id')`, a decoded JWT
  claim, a session lookup) and drop it in the context bag. The processor does
  the rest. This is also how you *re-add* payload fields the auto-instrumentation
  drops for privacy — you opt specific fields back in explicitly, rather than
  capturing whole payloads.

### 2. If not, can we use existing `console.log()`s to enrich spans?

You don't *need* logs for attributes — option 1 is strictly better and is what
you should show first. But logs are still useful, two ways:

- **Attach a field to the current span from a log call.** Wrap your logger so it
  calls `trace.getActiveSpan()?.setAttribute(k, v)` with the same fields you log.
  Same idea as the processor, just triggered from log sites.
- **Send the logs as OTel logs and correlate by trace.** With auto-instrumentation
  active, log records are stamped with `trace_id`/`span_id`. Ship them via OTLP
  and Honeycomb links logs to their trace automatically. Good for keeping the
  full message text without bloating span attributes.

Recommendation: use the custom processor (#1) for the structured fields you want
to query/filter on; keep logs for free-form detail.

### 3. Playwright synthetic tests on Fargate → end-to-end tracing to the backend

Yes. Two pieces:

- **Trace the tests.** Instrument the Playwright/Node test runner with OTel so
  each test/step is a span. Then **propagate context into the backend**: inject a
  `traceparent` header (W3C trace context) on the requests your tests make. The
  backend's auto-instrumentation reads it and continues the *same* trace — so a
  synthetic run and the services it exercised show up as one connected trace.
- **Where do the tests send spans?** Don't point Fargate tasks at the in-cluster
  collector unless that collector is actually reachable from Fargate. A
  Kubernetes `ClusterIP` Service is **not** routable from outside the cluster.
  Options, cleanest first:
  1. Send the test spans **directly to Honeycomb's OTLP endpoint** from Fargate
     (simplest; no shared collector needed for the tests).
  2. Run a **collector sidecar/agent in the Fargate task** that forwards to
     Honeycomb.
  3. Reuse the k8s collector **only if you expose it** (Ingress / LoadBalancer /
     internal NLB) and secure it. Sharing one collector is fine for consistent
     processing, but it's a network/auth decision, not a tracing requirement —
     traces stitch together by trace context, not by sharing a collector.

Net: same trace ✅ via context propagation; same collector is optional and a
networking choice.

### 4. "Audit everything a specific user touched" — the modern way

This is exactly what #1 enables. Once `user.id` is on every span:

- In Honeycomb, query `WHERE user.id = "alice"` across your services to see every
  operation, error, and latency that user experienced — no separate audit system.
- `GROUP BY` service/route, or trace-level filter to pull the full traces the user
  was part of.

The modern approach is **high-cardinality span attributes + query**, not a
bespoke audit pipeline. The custom processor guarantees the `user.id` is present
consistently, which is what makes the query reliable. (Keep real PII in mind —
prefer a stable opaque user id over email/PII where you can.)
