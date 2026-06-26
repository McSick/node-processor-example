// requestContext.js
//
// A tiny request-scoped store built on Node's AsyncLocalStorage.
//
// This is the key to "global attribute capture": instead of calling
// span.setAttribute() in every function, we stash a few values ONCE per
// request (in middleware), and the custom SpanProcessor reads them back out
// and stamps them onto EVERY span created during that request.
//
// AsyncLocalStorage automatically follows the async call chain (awaits,
// callbacks, timers, DB calls, etc.), so anything that runs "under" a request
// can see the same store without you threading a variable through your code.

const { AsyncLocalStorage } = require('node:async_hooks');

const als = new AsyncLocalStorage();

/** Run `fn` with a fresh, empty attribute bag bound to the current request. */
function runWithContext(initial, fn) {
  return als.run(new Map(Object.entries(initial || {})), fn);
}

/** Add/overwrite a request-scoped attribute (e.g. user.id once you know it). */
function setContextAttribute(key, value) {
  const store = als.getStore();
  if (store) store.set(key, value);
}

/** Snapshot of all request-scoped attributes, or null if outside a request. */
function getContextAttributes() {
  const store = als.getStore();
  if (!store) return null;
  return Object.fromEntries(store);
}

module.exports = { runWithContext, setContextAttribute, getContextAttributes };
