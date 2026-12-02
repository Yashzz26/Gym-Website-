/**
 * tests/deploymentConfig.test.js — Verification for production config, CORS, security headers & health endpoints
 */

process.env.NODE_ENV = 'test';
process.env.TEST_MODE = 'true';

import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { createApp } from '../server.js';
import { parseAllowedOrigins } from '../middleware/cors.js';

describe('Production Deployment Configuration (Day 29 Task 57)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test('parseAllowedOrigins strips trailing slashes and blocks wildcard (*) in production', () => {
    process.env.NODE_ENV = 'production';
    const origins = parseAllowedOrigins('https://ironcore.vercel.app/, *, https://staging.ironcore.app');
    assert.deepEqual(origins, ['https://ironcore.vercel.app', 'https://staging.ironcore.app']);
  });

  test('CORS allows normalized configured origin and rejects unauthorized origin', async () => {
    process.env.CORS_ORIGIN = 'https://ironcore.vercel.app/';
    const app = createApp();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const allowedRes = await fetch(`${baseUrl}/api/health`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://ironcore.vercel.app',
          'Access-Control-Request-Method': 'GET',
        },
      });
      assert.equal(allowedRes.status, 204);
      assert.equal(allowedRes.headers.get('access-control-allow-origin'), 'https://ironcore.vercel.app');

      const blockedRes = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: 'https://evil-site.example' },
      });
      assert.equal(blockedRes.status, 500);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('Responses include security headers, camera permission for QR scanner, and hide X-Powered-By', async () => {
    const app = createApp();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-powered-by'), null);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
      assert.match(res.headers.get('permissions-policy') || '', /camera=\(self\)/);

      const data = await res.json();
      assert.equal(data.status, 'ok');
      assert.ok(data.checks);
      assert.equal(typeof data.checks.firestore, 'string');
      assert.equal(typeof data.checks.authConfigured, 'boolean');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('GET /api/health/ready returns 200 in dev/test and 503 in production when Firestore is in memory-dev mode', async () => {
    const app = createApp();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;

    try {
      process.env.NODE_ENV = 'test';
      const testReady = await fetch(`http://127.0.0.1:${port}/api/health/ready`);
      assert.equal(testReady.status, 200);
      const testBody = await testReady.json();
      assert.equal(testBody.status, 'ready');

      process.env.NODE_ENV = 'production';
      delete process.env.ALLOW_MOCK_DB_IN_PROD;
      const prodReady = await fetch(`http://127.0.0.1:${port}/api/health/ready`);
      assert.equal(prodReady.status, 503);
      const prodBody = await prodReady.json();
      assert.equal(prodBody.status, 'degraded');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
