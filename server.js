// server.js
const express = require('express');
const { trace } = require('@opentelemetry/api');
const { runWithContext, setContextAttribute } = require('./requestContext');

const app = express();
const port = process.env.PORT || 4010;
app.use(express.json());

// ---------------------------------------------------------------------------
// THE ONLY INSTRUMENTATION CODE YOU WRITE: one middleware that captures
// request-scoped facts ONCE. The custom SpanProcessor fans them out to every
// span automatically (auto-instrumented HTTP/DB spans included).
// ---------------------------------------------------------------------------
app.use((req, res, next) => {
  runWithContext({}, () => {
    // Map incoming fields -> span attributes. Pull from headers, a verified
    // JWT, a session, query params, whatever you already have.
    const userId = req.header('x-user-id');           // e.g. from your gateway
    const tenant = req.header('x-tenant-id');
    if (userId) setContextAttribute('user.id', userId);
    if (tenant) setContextAttribute('tenant.id', tenant);
    setContextAttribute('app.request_id', req.header('x-request-id') || `req-${Date.now()}`);

    next();
  });
});

// A normal route. Notice: NO span.setAttribute() calls here.
app.get('/checkout', (req, res) => {
  // ...your real business logic; downstream DB/HTTP spans are auto-created...
  res.json({ ok: true, message: 'checkout complete' });
});

// You can still enrich mid-request when you learn something new — it lands on
// THIS span and all spans created after it in the same request.
app.post('/login', (req, res) => {
  const userId = (req.body && req.body.username) || 'anonymous';
  setContextAttribute('user.id', userId); // now every later span gets user.id too
  res.json({ ok: true, user: userId });
});

app.get('/', (req, res) => res.json({ try: ['/checkout', 'POST /login'] }));

app.listen(port, () => console.log(`server running at http://localhost:${port}`));
