// GlobalAttributeSpanProcessor.js
//
// A custom SpanProcessor that performs "global attribute capture".
//
// A SpanProcessor sees the lifecycle of every span in the process. The hooks we
// care about (all called for EVERY span — auto-instrumented OR manual):
//   - onStart(span, parentContext): the instant a span is created. WRITABLE.
//   - onEnding(span):               just before a span ends.        WRITABLE.
//   - onEnd(span):                  after a span has ended.         READ-ONLY.
//
// We use onStart + onEnding. We deliberately do NOT mutate in onEnd, because by
// then the span is a read-only ReadableSpan and span.setAttribute() is a no-op.
//
// We pull request-scoped values (like user.id) out of AsyncLocalStorage and
// write them onto the span — no span.setAttribute() calls littered through your
// business logic required.

class GlobalAttributeSpanProcessor {
  /**
   * @param {object}   opts
   * @param {Function} opts.getContextAttributes - returns {k:v} for the current request (or null)
   * @param {object}   [opts.staticAttributes]   - attributes added to EVERY span unconditionally
   */
  constructor({ getContextAttributes, staticAttributes = {} } = {}) {
    this._getContextAttributes = getContextAttributes;
    this._staticAttributes = staticAttributes;
  }

  _applyContext(span) {
    const ctxAttrs = this._getContextAttributes && this._getContextAttributes();
    if (!ctxAttrs) return;
    for (const [key, value] of Object.entries(ctxAttrs)) {
      if (value !== undefined && value !== null) span.setAttribute(key, value);
    }
  }

  // Called the moment any span starts. Good for values already known at start
  // (constants, and request-scoped values set before this span was created).
  onStart(span /*, parentContext */) {
    if (Object.keys(this._staticAttributes).length) {
      span.setAttributes(this._staticAttributes);
    }
    this._applyContext(span);
  }

  // Called just before the span ends, while it is STILL WRITABLE.
  //
  // This is the spec-sanctioned hook for late-bound enrichment. The root HTTP
  // span (e.g. "GET /checkout") and the earliest Express middleware spans are
  // created BEFORE your middleware sets user.id — so onStart can't see it for
  // them. But every span *ends* after the value is known, so re-applying here
  // guarantees user.id lands on ALL spans, including the root — using the real
  // setAttribute() API (no direct-object-mutation hacks, no dropped span limits).
  onEnding(span) {
    this._applyContext(span);

    // You can also derive new attributes from ones the auto-instrumentation
    // already populated. Here: strip the query string to a low-cardinality path.
    const target = span.attributes && span.attributes['http.target'];
    if (typeof target === 'string') {
      span.setAttribute('http.route_path', target.split('?')[0]);
    }
  }

  // onEnd is still a required hook, but the span is READ-ONLY here so there's
  // nothing for us to do — all our enrichment happened in onStart/onEnding.
  onEnd(/* readableSpan */) {}

  // No buffering of our own, so these are no-ops.
  async forceFlush() {}
  async shutdown() {}
}

module.exports = { GlobalAttributeSpanProcessor };
