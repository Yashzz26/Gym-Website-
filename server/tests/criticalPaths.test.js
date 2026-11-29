/**
 * tests/criticalPaths.test.js — Cross-Domain Critical Security & Business Path Tests (Day 28 Task 55)
 *
 * Covers end-to-end Express route enforcement across:
 * 1. Authentication token gating across protected portals
 * 2. Account-status (pending / suspended) enforcement
 * 3. Role-based access boundaries (member / trainer / reception / owner)
 * 4. Cross-member IDOR & user privilege escalation prevention
 * 5. Razorpay signature verification & webhook tamper protection
 * 6. Expired membership attendance rejection
 */

process.env.NODE_ENV = 'test';
process.env.TEST_MODE = 'true';
process.env.LOG_FORMAT = 'json';

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import express from 'express';

import { createAuthMiddleware } from '../middleware/auth.js';
import { requireRole, requireActiveStatus } from '../middleware/rbac.js';
import { createUsersRouter } from '../routes/users.js';
import { createMembershipsRouter } from '../routes/memberships.js';
import { createPaymentsRouter } from '../routes/payments.js';
import { createAttendanceRouter } from '../routes/attendance.js';
import { createQrRouter } from '../routes/qr.js';
import { createReportsRouter } from '../routes/reports.js';
import { createSettingsRouter } from '../routes/settings.js';
import { createQrService } from '../services/qrService.js';
import { createAttendanceService } from '../services/attendanceService.js';
import { createAttendanceController } from '../controllers/attendanceController.js';
import { createQrController } from '../controllers/qrController.js';
import { createPaymentService } from '../services/paymentService.js';
import { createPaymentController } from '../controllers/paymentController.js';
import { createMembershipService } from '../services/membershipService.js';
import { createMembershipController } from '../controllers/membershipController.js';
import { createReportController } from '../controllers/reportController.js';
import { notFound } from '../middleware/notFound.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { ForbiddenError } from '../utils/errors.js';

function createCriticalMockDb() {
  const stores = new Map();
  const getStore = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  };

  return {
    getStore,
    collection(name) {
      const store = getStore(name);
      return {
        doc(id) {
          return {
            id,
            async get() {
              const exists = store.has(id);
              return {
                id,
                exists,
                data: () => (exists ? { ...store.get(id) } : undefined),
              };
            },
            async set(data, options = {}) {
              if (options.merge && store.has(id)) {
                store.set(id, { ...store.get(id), ...data });
              } else {
                store.set(id, { ...data });
              }
            },
            async update(patch) {
              if (store.has(id)) {
                store.set(id, { ...store.get(id), ...patch });
              }
            },
          };
        },
        async add(data) {
          const id = `${name}-${store.size + 1}`;
          store.set(id, { id, ...data });
          return { id };
        },
        where(field, op, val) {
          const conditions = [[field, op, val]];
          const chain = {
            where(f, o, v) {
              conditions.push([f, o, v]);
              return chain;
            },
            orderBy() {
              return chain;
            },
            limit() {
              return chain;
            },
            async get() {
              const docs = [];
              for (const [id, item] of store.entries()) {
                const ok = conditions.every(([cf, co, cv]) =>
                  co === '==' ? item[cf] === cv : false
                );
                if (ok) docs.push({ id, data: () => ({ ...item }) });
              }
              return {
                empty: docs.length === 0,
                size: docs.length,
                docs,
                forEach(cb) {
                  docs.forEach(cb);
                },
              };
            },
          };
          return chain;
        },
      };
    },
    async runTransaction(fn) {
      const tx = {
        get: (ref) => ref.get(),
        set: (ref, data) => ref.set(data),
        update: (ref, patch) => ref.update(patch),
      };
      return fn(tx);
    },
  };
}

describe('Critical Security & Operational Workflow Coverage (Day 28 Task 55)', () => {
  let server;
  let baseUrl;
  let mockDb;
  let qrService;

  const TOKENS = {
    'token-owner': { uid: 'owner-1', email: 'owner@ironcore.test', email_verified: true },
    'token-reception': { uid: 'reception-1', email: 'desk@ironcore.test', email_verified: true },
    'token-trainer': { uid: 'trainer-1', email: 'coach@ironcore.test', email_verified: true },
    'token-member-a': { uid: 'member-a', email: 'a@ironcore.test', email_verified: true },
    'token-member-b': { uid: 'member-b', email: 'b@ironcore.test', email_verified: true },
    'token-member-expired': { uid: 'member-exp', email: 'exp@ironcore.test', email_verified: true },
    'token-pending': { uid: 'staff-pending', email: 'pending@ironcore.test', email_verified: true },
    'token-suspended': { uid: 'member-susp', email: 'susp@ironcore.test', email_verified: true },
  };

  before(async () => {
    mockDb = createCriticalMockDb();

    // Seed users
    const users = mockDb.getStore('users');
    users.set('owner-1', { uid: 'owner-1', email: 'owner@ironcore.test', role: 'owner', approvalStatus: 'active' });
    users.set('reception-1', { uid: 'reception-1', email: 'desk@ironcore.test', role: 'reception', approvalStatus: 'active' });
    users.set('trainer-1', { uid: 'trainer-1', email: 'coach@ironcore.test', role: 'trainer', approvalStatus: 'active' });
    users.set('member-a', { uid: 'member-a', email: 'a@ironcore.test', role: 'member', approvalStatus: 'active', activeMembershipId: 'mem-a' });
    users.set('member-b', { uid: 'member-b', email: 'b@ironcore.test', role: 'member', approvalStatus: 'active' });
    users.set('member-exp', { uid: 'member-exp', email: 'exp@ironcore.test', role: 'member', approvalStatus: 'active', activeMembershipId: 'mem-exp' });
    users.set('staff-pending', { uid: 'staff-pending', email: 'pending@ironcore.test', role: 'trainer', approvalStatus: 'pending' });
    users.set('member-susp', { uid: 'member-susp', email: 'susp@ironcore.test', role: 'member', approvalStatus: 'suspended' });

    // Seed plans & memberships
    const plans = mockDb.getStore('membershipPlans');
    plans.set('plan-3m', { planId: 'plan-3m', name: '3 Months Pro', durationDays: 90, priceInPaise: 399900, isActive: true });

    const memberships = mockDb.getStore('memberships');
    const now = Date.now();
    memberships.set('mem-a', {
      userId: 'member-a',
      planId: 'plan-3m',
      planName: '3 Months Pro',
      status: 'active',
      startDate: new Date(now - 5 * 86400000).toISOString(),
      endDate: new Date(now + 85 * 86400000).toISOString(),
    });
    memberships.set('mem-exp', {
      userId: 'member-exp',
      planId: 'plan-3m',
      planName: '3 Months Pro',
      status: 'active',
      startDate: new Date(now - 100 * 86400000).toISOString(),
      endDate: new Date(now - 5 * 86400000).toISOString(),
    });

    const verifyToken = createAuthMiddleware(async (token) => {
      const decoded = TOKENS[token];
      if (!decoded) {
        const err = new Error('Invalid token');
        err.code = 'auth/invalid-id-token';
        throw err;
      }
      return decoded;
    });

    const attachProfileAndRole = (...allowedRoles) => async (req, res, next) => {
      const snap = await mockDb.collection('users').doc(req.user.uid).get();
      req.profile = snap.exists ? snap.data() : null;
      return requireRole(...allowedRoles)(req, res, next);
    };

    const attachProfileActive = async (req, res, next) => {
      if (!req.profile) {
        const snap = await mockDb.collection('users').doc(req.user.uid).get();
        req.profile = snap.exists ? snap.data() : null;
      }
      return requireActiveStatus(req, res, next);
    };

    const attachOwnerOnly = attachProfileAndRole('owner');

    qrService = createQrService(mockDb, 'critical-test-qr-secret-key-999');
    const attendanceService = createAttendanceService(mockDb, qrService);
    const membershipService = createMembershipService(mockDb);
    const mockRazorpay = {
      keyId: 'rzp_test_crit',
      keySecret: 'crit_razorpay_secret_key',
      webhookSecret: 'crit_webhook_secret_key',
      orders: {
        create: async (p) => ({
          id: `order_crit_${Date.now()}`,
          amount: p.amount,
          currency: p.currency,
          receipt: p.receipt,
          status: 'created',
        }),
      },
    };
    const paymentService = createPaymentService(mockDb, mockRazorpay);

    const app = express();
    app.use(express.json({
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    }));

    app.use('/api/users', createUsersRouter({
      verifyToken,
      requireOwner: attachOwnerOnly,
      controller: {
        getMe: async (req, res) => res.json({ status: 'success', data: { user: req.user } }),
        createProfile: (_req, res) => res.status(201).json({ status: 'success' }),
        updateMe: (_req, res) => res.status(200).json({ status: 'success' }),
        getPendingStaff: (_req, res) => res.json({ status: 'success', data: [] }),
        createStaffAccount: (_req, res) => res.status(201).json({ status: 'success' }),
        approveStaff: (_req, res) => res.json({ status: 'success' }),
        suspendStaff: (_req, res) => res.json({ status: 'success' }),
        getUserById: (_req, res) => res.json({ status: 'success' }),
      },
    }));

    app.use('/api/memberships', createMembershipsRouter({
      verifyToken: async (req, res, next) => verifyToken(req, res, async (err) => {
        if (err) return next(err);
        const snap = await mockDb.collection('users').doc(req.user.uid).get();
        req.profile = snap.exists ? snap.data() : null;
        next();
      }),
      requireRole: attachProfileAndRole,
      requireActiveStatus: attachProfileActive,
      controller: createMembershipController(membershipService),
    }));

    app.use('/api/payments', createPaymentsRouter({
      verifyToken,
      controller: createPaymentController(paymentService),
    }));

    app.use('/api/attendance', createAttendanceRouter({
      verifyToken,
      requireRole: attachProfileAndRole,
      requireActiveStatus: attachProfileActive,
      controller: createAttendanceController(attendanceService),
    }));

    app.use('/api/qr', createQrRouter({
      verifyToken,
      requireRole: attachProfileAndRole,
      requireActiveStatus: attachProfileActive,
      controller: createQrController(qrService),
    }));

    app.use('/api/reports', createReportsRouter({
      verifyToken,
      requireRole: attachProfileAndRole,
      requireActiveStatus: attachProfileActive,
      controller: createReportController({
        getDailyReport: async () => ({ date: '2026-11-29' }),
        getWeeklyReport: async () => ({ days: [] }),
        getExportData: async () => ({ rows: [] }),
      }),
    }));

    app.use('/api/settings', createSettingsRouter({
      verifyToken,
      requireOwner: attachOwnerOnly,
      requireActiveStatus: attachProfileActive,
      controller: {
        getSettings: (_req, res) => res.json({ status: 'success', data: {} }),
        updateSettings: (_req, res) => res.json({ status: 'success', data: {} }),
      },
    }));

    app.use(notFound);
    app.use(errorHandler);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  async function api(path, { method = 'GET', token = null, body = null, headers = {} } = {}) {
    const reqHeaders = { ...headers };
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
    if (body !== null && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: body === null ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  test('Authentication boundary: missing or forged tokens return 401 across critical endpoints', async () => {
    const endpoints = [
      { path: '/api/users/me', method: 'GET' },
      { path: '/api/memberships/expiring', method: 'GET' },
      { path: '/api/payments/razorpay/order', method: 'POST', body: { planId: 'plan-3m' } },
      { path: '/api/attendance/check-in', method: 'POST', body: { token: 'x.y' } },
      { path: '/api/qr/current', method: 'GET' },
      { path: '/api/reports/daily', method: 'GET' },
      { path: '/api/settings', method: 'PUT', body: { gymName: 'Hacked' } },
    ];

    for (const ep of endpoints) {
      const missingRes = await api(ep.path, { method: ep.method, body: ep.body });
      assert.equal(missingRes.status, 401, `${ep.method} ${ep.path} must reject unauthenticated requests`);

      const forgedRes = await api(ep.path, { method: ep.method, token: 'forged-token', body: ep.body });
      assert.equal(forgedRes.status, 401, `${ep.method} ${ep.path} must reject forged tokens`);
    }
  });

  test('Account approval status boundary: pending and suspended accounts are blocked with 403', async () => {
    const { status: qrPending } = await api('/api/qr/current', { token: 'token-pending' });
    assert.equal(qrPending, 403);

    const { status: attSusp } = await api('/api/attendance/check-in', {
      method: 'POST',
      token: 'token-suspended',
      body: { token: 'sample.token' },
    });
    assert.equal(attSusp, 403);
  });

  test('Role boundaries: member, trainer and reception cannot invoke higher-privilege endpoints', async () => {
    // Member denied staff/owner endpoints
    assert.equal((await api('/api/qr/current', { token: 'token-member-a' })).status, 403);
    assert.equal((await api('/api/reports/daily', { token: 'token-member-a' })).status, 403);
    assert.equal((await api('/api/memberships/expiring', { token: 'token-member-a' })).status, 403);
    assert.equal(
      (await api('/api/settings', { method: 'PUT', token: 'token-member-a', body: { gymName: 'X' } })).status,
      403
    );

    // Trainer denied owner reports & expiring financial lists
    assert.equal((await api('/api/reports/daily', { token: 'token-trainer' })).status, 403);
    assert.equal((await api('/api/memberships/expiring', { token: 'token-trainer' })).status, 403);

    // Reception allowed QR & expiring, denied owner-only reports & settings mutation
    assert.equal((await api('/api/qr/current', { token: 'token-reception' })).status, 200);
    assert.equal((await api('/api/memberships/expiring', { token: 'token-reception' })).status, 200);
    assert.equal((await api('/api/reports/daily', { token: 'token-reception' })).status, 403);
    assert.equal(
      (await api('/api/settings', { method: 'PUT', token: 'token-reception', body: { gymName: 'X' } })).status,
      403
    );

    // Owner allowed owner reports & settings mutation
    assert.equal((await api('/api/reports/daily', { token: 'token-owner' })).status, 200);
  });

  test('Privilege escalation & cross-member IDOR attempts are rejected with 403', async () => {
    const roleEscalation = await api('/api/users/me', {
      method: 'PATCH',
      token: 'token-member-a',
      body: { role: 'owner' },
    });
    assert.equal(roleEscalation.status, 403);
    assert.equal(mockDb.getStore('users').get('member-a').role, 'member');

    const statusEscalation = await api('/api/users/me', {
      method: 'PATCH',
      token: 'token-suspended',
      body: { approvalStatus: 'active' },
    });
    assert.equal(statusEscalation.status, 403);

    const crossMemberHistory = await api('/api/memberships/user/member-b', {
      token: 'token-member-a',
    });
    assert.equal(crossMemberHistory.status, 403);

    // Owner/reception can read member-b history
    const staffRead = await api('/api/memberships/user/member-b', {
      token: 'token-reception',
    });
    assert.equal(staffRead.status, 200);
  });

  test('Attendance check-in rejects expired memberships with 403 even with a valid QR token', async () => {
    const validQr = await qrService.generateToken({ ttlSeconds: 60 });
    const res = await api('/api/attendance/check-in', {
      method: 'POST',
      token: 'token-member-expired',
      body: { token: validQr.token },
    });
    assert.equal(res.status, 403);
    assert.match(res.data.message, /active gym membership required/i);
  });

  test('Payment verification and webhook reject cross-user verification and tampered payloads', async () => {
    // Member B creates order
    const orderRes = await api('/api/payments/razorpay/order', {
      method: 'POST',
      token: 'token-member-b',
      body: { planId: 'plan-3m' },
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.data.data.orderId;

    // Member A attempts to verify Member B's order with a valid signature
    const payId = 'pay_crit_cross_1';
    const validSig = crypto
      .createHmac('sha256', 'crit_razorpay_secret_key')
      .update(`${orderId}|${payId}`)
      .digest('hex');

    const crossVerify = await api('/api/payments/razorpay/verify', {
      method: 'POST',
      token: 'token-member-a',
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: payId,
        razorpay_signature: validSig,
      },
    });
    assert.equal(crossVerify.status, 403);

    // Tampered webhook payload fails raw-body HMAC verification
    const originalBody = JSON.stringify({ id: 'evt_1', event: 'payment.captured' });
    const staleSig = crypto
      .createHmac('sha256', 'crit_webhook_secret_key')
      .update(originalBody)
      .digest('hex');
    const tamperedBody = JSON.stringify({ id: 'evt_1', event: 'payment.captured', amount: 1 });

    const tamperedWebhook = await api('/api/payments/razorpay/webhook', {
      method: 'POST',
      body: tamperedBody,
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': staleSig,
      },
    });
    assert.equal(tamperedWebhook.status, 400);
  });
});
