import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { loadEnvConfig, parseCorsAllowedOrigins } from '../src/config/env.js';
import { connectDatabase, getDatabaseStatus } from '../src/config/db.js';
import { createApp } from '../src/app.js';

function startTestServer(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${address.port}`,
      });
    });
    server.on('error', reject);
  });
}

function closeTestServer(server) {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

function sendHttpRequest(urlString, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlString);
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method,
        headers,
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            // Non-JSON body
          }
          resolve({ status: res.statusCode, headers: res.headers, raw, json });
        });
      }
    );
    req.on('error', reject);
    if (body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

describe('Environment & Database Configuration', () => {
  it('loads default configuration values when optional env vars are omitted', () => {
    const cfg = loadEnvConfig({});
    assert.equal(cfg.nodeEnv, 'development');
    assert.equal(cfg.port, 4000);
    assert.equal(cfg.mongodbUri, '');
    assert.deepEqual(cfg.corsAllowedOrigins, ['http://localhost:5173']);
  });

  it('parses explicit comma-separated CORS origins and ignores wildcards', () => {
    const origins = parseCorsAllowedOrigins(
      'https://app.referralroute.dev, http://localhost:5173, *'
    );
    assert.deepEqual(origins, [
      'https://app.referralroute.dev',
      'http://localhost:5173',
    ]);
  });

  it('throws on invalid PORT values', () => {
    assert.throws(() => loadEnvConfig({ PORT: 'not-a-port' }), /Invalid PORT/);
    assert.throws(() => loadEnvConfig({ PORT: '70000' }), /Invalid PORT/);
  });

  it('handles unconfigured MongoDB URI gracefully without crashing', async () => {
    const result = await connectDatabase('');
    assert.equal(result.connected, false);
    assert.equal(result.status, 'not_configured');
  });

  it('reports disconnected database status accurately by default', () => {
    const dbStatus = getDatabaseStatus({ readyState: 0 });
    assert.equal(dbStatus.connected, false);
    assert.equal(dbStatus.status, 'disconnected');
  });
});

describe('GET /api/health & Express Middleware', () => {
  it('reports ok status when database is connected and sets Helmet security headers', async () => {
    const app = createApp({
      config: {
        nodeEnv: 'test',
        port: 0,
        mongodbUri: 'mongodb://localhost:27017/referralroute',
        corsAllowedOrigins: ['http://localhost:5173'],
      },
      readDatabaseStatus: () => ({
        connected: true,
        status: 'connected',
        readyState: 1,
      }),
    });

    const { server, baseUrl } = await startTestServer(app);
    try {
      const res = await sendHttpRequest(`${baseUrl}/api/health`, {
        headers: { Origin: 'http://localhost:5173' },
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers['access-control-allow-origin'], 'http://localhost:5173');
      assert.equal(res.headers['x-content-type-options'], 'nosniff');
      assert.equal(res.json.success, true);
      assert.equal(res.json.status, 'ok');
      assert.equal(res.json.database.connected, true);
      assert.equal(res.json.database.status, 'connected');
      assert.equal(res.json.database.configured, true);
    } finally {
      await closeTestServer(server);
    }
  });

  it('starts and reports degraded status when database is unavailable', async () => {
    const app = createApp({
      config: {
        nodeEnv: 'test',
        port: 0,
        mongodbUri: 'mongodb://localhost:27017/referralroute',
        corsAllowedOrigins: ['http://localhost:5173'],
      },
      readDatabaseStatus: () => ({
        connected: false,
        status: 'disconnected',
        readyState: 0,
      }),
    });

    const { server, baseUrl } = await startTestServer(app);
    try {
      const res = await sendHttpRequest(`${baseUrl}/api/health`);
      assert.equal(res.status, 200);
      assert.equal(res.json.success, true);
      assert.equal(res.json.status, 'degraded');
      assert.equal(res.json.database.connected, false);
      assert.equal(res.json.database.status, 'disconnected');
      assert.equal(res.json.database.configured, true);
    } finally {
      await closeTestServer(server);
    }
  });

  it('rejects disallowed CORS origins with 403 JSON error', async () => {
    const app = createApp({
      config: {
        nodeEnv: 'test',
        port: 0,
        mongodbUri: '',
        corsAllowedOrigins: ['http://localhost:5173'],
      },
    });

    const { server, baseUrl } = await startTestServer(app);
    try {
      const res = await sendHttpRequest(`${baseUrl}/api/health`, {
        headers: { Origin: 'https://unauthorized.example.com' },
      });
      assert.equal(res.status, 403);
      assert.equal(res.json.success, false);
      assert.match(res.json.error.message, /Origin not allowed by CORS/);
    } finally {
      await closeTestServer(server);
    }
  });

  it('handles malformed JSON payloads (400) and unknown routes (404)', async () => {
    const app = createApp({
      config: {
        nodeEnv: 'test',
        port: 0,
        mongodbUri: '',
        corsAllowedOrigins: ['http://localhost:5173'],
      },
    });

    const { server, baseUrl } = await startTestServer(app);
    try {
      const badJsonRes = await sendHttpRequest(`${baseUrl}/api/health`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"broken":',
      });
      assert.equal(badJsonRes.status, 400);
      assert.equal(badJsonRes.json.success, false);
      assert.equal(badJsonRes.json.error.message, 'Invalid JSON payload.');

      const notFoundRes = await sendHttpRequest(`${baseUrl}/api/non-existent`);
      assert.equal(notFoundRes.status, 404);
      assert.equal(notFoundRes.json.success, false);
      assert.match(notFoundRes.json.error.message, /Route not found/);
    } finally {
      await closeTestServer(server);
    }
  });
});
