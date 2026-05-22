const http = require('http');

const BASE = process.env.API_URL || 'http://localhost:3001';

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
    const opts = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
    };
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function run() {
  console.log('Testing', BASE);
  const health = await request('GET', '/api/health');
  console.log('GET /api/health', health.status, health.body);

  const vapid = await request('GET', '/api/vapid-public-key');
  console.log('GET /api/vapid-public-key', vapid.status, vapid.body?.publicKey?.slice(0, 20) + '...');

  const index = await request('GET', '/');
  console.log('GET /', index.status, typeof index.body === 'string' ? 'HTML ok' : index.body);

  const manifest = await request('GET', '/manifest.json');
  console.log('GET /manifest.json', manifest.status, manifest.body?.name);

  const reminders = await request('GET', '/api/reminders');
  console.log('GET /api/reminders', reminders.status, reminders.body?.count);

  if (health.status === 200 && manifest.status === 200) {
    console.log('\nAll checks passed.');
    process.exit(0);
  }
  process.exit(1);
}

run().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
