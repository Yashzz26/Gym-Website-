/**
 * tests/demoMode.test.js — Automated tests for Read-Only Portfolio Demo Mode & Seed Data
 */

process.env.NODE_ENV = 'test';
process.env.TEST_MODE = 'true';
process.env.LOG_FORMAT = 'json';

import { test, describe, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

import { createAuthMiddleware } from '../middleware/auth.js';
import { requireRole, requireActiveStatus } from '../middleware/rbac.js';
import { createUsersRouter } from '../routes/users.js';
import { createUserController } from '../controllers/userController.js';
import { createSettingsRouter } from '../routes/settings.js';
import { seedDemoPortfolioData } from '../config/demoSeed.js';
import { notFound } from '../middleware/notFound.js';
import { errorHandler } from '../middleware/errorHandler.js';

describe('Portfolio Demo Mode (Read-Only Multi-Role Preview)', () => {
  let server;
  let baseUrl;
  const originalDemoEmail = process.env.DEMO_ACCOUNT_EMAIL;

  const TOKENS = {
    'tok-demo': { uid: 'demo-uid-1', email: 'demo@ironcore.app', email_verified: true, name: 'Portfolio Visitor' },
    'tok-member': { uid: 'member-1-uid', email: 'member1@gmail.com', email_verified: true, name: 'Real Member' },
  };

  before(async () => {
    process.env.DEMO_ACCOUNT_EMAIL = 'demo@ironcore.app';

    const verifyToken = createAuthMiddleware(async (token) => {
      const decoded = TOKENS[token];
      if (!decoded) {
        const err = new Error('Invalid token');
        err.code = 'auth/invalid-id-token';
        throw err;
      }
      return decoded;
    });

    const userServiceStub = {
      async getUserById(uid, email) {
        if (uid === 'member-1-uid') {
          return { uid, email, displayName: 'Real Member', role: 'member', approvalStatus: 'active' };
        }
        const err = new Error('Not found');
        err.statusCode = 404;
        throw err;
      },
    };

    const app = express();
    app.use(express.json());
    app.use('/api/users', createUsersRouter({
      verifyToken,
      requireOwner: requireRole('owner'),
      controller: createUserController(userServiceStub),
    }));
    app.use('/api/settings', createSettingsRouter({
      verifyToken,
      requireOwner: requireRole('owner'),
      requireActiveStatus,
      controller: {
        getSettings: (req, res) => res.json({ status: 'success', data: { roleUsed: req.profile.role } }),
        updateSettings: (_req, res) => res.json({ status: 'success' }),
      },
    }));

    // Simulated reception/trainer/member GET routes to test X-Demo-Role switching
    app.get('/api/test-reception', verifyToken, requireRole('reception', 'owner'), requireActiveStatus, (req, res) => {
      res.json({ status: 'success', role: req.profile.role });
    });
    app.get('/api/test-trainer', verifyToken, requireRole('trainer', 'owner'), requireActiveStatus, (req, res) => {
      res.json({ status: 'success', role: req.profile.role });
    });
    app.delete('/api/test-delete', verifyToken, (_req, res) => {
      res.json({ status: 'success' });
    });

    app.use(notFound);
    app.use(errorHandler);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  afterEach(() => {
    process.env.DEMO_ACCOUNT_EMAIL = 'demo@ironcore.app';
  });

  after(async () => {
    if (originalDemoEmail === undefined) delete process.env.DEMO_ACCOUNT_EMAIL;
    else process.env.DEMO_ACCOUNT_EMAIL = originalDemoEmail;
    await new Promise((resolve) => server.close(resolve));
  });

  test('DEMO_ACCOUNT_EMAIL gets isDemoAccount/isReadOnly flags and switches active role via X-Demo-Role', async () => {
    for (const role of ['owner', 'reception', 'trainer', 'member']) {
      const meRes = await fetch(`${baseUrl}/api/users/me`, {
        headers: {
          Authorization: 'Bearer tok-demo',
          'X-Demo-Role': role,
        },
      });
      assert.equal(meRes.status, 200);
      const meBody = await meRes.json();
      assert.equal(meBody.data.user.role, role);
      assert.equal(meBody.data.user.isDemoAccount, true);
      assert.equal(meBody.data.user.isReadOnly, true);
    }

    const recRes = await fetch(`${baseUrl}/api/test-reception`, {
      headers: { Authorization: 'Bearer tok-demo', 'X-Demo-Role': 'reception' },
    });
    assert.equal(recRes.status, 200);
    assert.equal((await recRes.json()).role, 'reception');

    const trRes = await fetch(`${baseUrl}/api/test-trainer`, {
      headers: { Authorization: 'Bearer tok-demo', 'X-Demo-Role': 'trainer' },
    });
    assert.equal(trRes.status, 200);
    assert.equal((await trRes.json()).role, 'trainer');
  });

  test('DEMO_ACCOUNT_EMAIL is strictly blocked from all write operations (POST/PUT/PATCH/DELETE) with 403 DEMO_READ_ONLY', async () => {
    for (const [method, url] of [
      ['POST', '/api/users'],
      ['PATCH', '/api/users/me'],
      ['PUT', '/api/settings'],
      ['DELETE', '/api/test-delete'],
    ]) {
      const res = await fetch(`${baseUrl}${url}`, {
        method,
        headers: {
          Authorization: 'Bearer tok-demo',
          'X-Demo-Role': 'owner',
          'Content-Type': 'application/json',
        },
        body: method === 'DELETE' ? undefined : JSON.stringify({ displayName: 'Hacked' }),
      });
      assert.equal(res.status, 403, `${method} ${url} should return 403 in read-only demo`);
      const body = await res.json();
      assert.equal(body.code, 'DEMO_READ_ONLY');
    }
  });

  test('Regular users cannot use X-Demo-Role to escalate privileges', async () => {
    const res = await fetch(`${baseUrl}/api/users/me`, {
      headers: {
        Authorization: 'Bearer tok-member',
        'X-Demo-Role': 'owner',
      },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.user.role, 'member');
    assert.ok(!body.data.user.isDemoAccount);
  });

  test('seedDemoPortfolioData populates realistic payments, attendance, plans, and pending staff', () => {
    const stores = new Map();
    const getStore = (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      return stores.get(name);
    };

    seedDemoPortfolioData(getStore);

    assert.ok(getStore('users').has('pending-staff-demo-1'));
    assert.ok(getStore('memberships').size >= 3);
    assert.ok(getStore('payments').size >= 6);
    assert.ok(getStore('attendance').size >= 7);
    assert.ok(getStore('workoutPlans').size >= 1);
    assert.ok(getStore('dietPlans').size >= 1);
    assert.ok(getStore('gymSettings').has('fitmax-main'));
  });
});
