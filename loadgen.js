// loadgen.js — fire a few requests so you have traces to look at.
// Run the server first (npm start), then: npm run load
const base = process.env.BASE_URL || 'http://localhost:4010';

const users = ['alice', 'bob', 'carol'];

async function main() {
  for (let i = 0; i < 9; i++) {
    const user = users[i % users.length];
    await fetch(`${base}/checkout`, {
      headers: { 'x-user-id': user, 'x-tenant-id': 'acme', 'x-request-id': `r-${i}` },
    });
    await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: user }),
    });
    console.log(`sent requests as ${user}`);
  }
  console.log('done — every span should carry user.id, tenant.id, app.request_id');
}

main();
