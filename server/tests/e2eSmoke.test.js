/**
 * tests/e2eSmoke.test.js — End-to-End Role & Feature Workflow Smoke Suite (Day 30 Task 59)
 *
 * Exercises the complete gym management lifecycle against wired Express routers,
 * real service layer business logic, and in-memory Firestore + test-mode Razorpay:
 * 1. Role access & pending staff approval (Owner approves pending Trainer)
 * 2. Member joining, test Razorpay order/HMAC signature verification & membership activation
 * 3. Rotating QR generation (Reception) -> Member check-in -> streak calculation & duplicate blocking
 * 4. Trainer assignment -> Workout plan & Diet plan creation -> Member retrieval
 * 5. Owner daily & weekly analytics reports reflecting verified test payment & attendance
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
import { createPlansRouter } from '../routes/plans.js';
import { createMembershipsRouter } from '../routes/memberships.js';
import { createPaymentsRouter } from '../routes/payments.js';
import { createQrRouter } from '../routes/qr.js';
import { createAttendanceRouter } from '../routes/attendance.js';
import { createTrainersRouter } from '../routes/trainers.js';
import { createWorkoutsRouter } from '../routes/workouts.js';
import { createDietRouter } from '../routes/diet.js';
import { createReportsRouter } from '../routes/reports.js';

import { createMembershipService } from '../services/membershipService.js';
import { createMembershipController } from '../controllers/membershipController.js';
import { createPaymentService } from '../services/paymentService.js';
import { createPaymentController } from '../controllers/paymentController.js';
import { createQrService } from '../services/qrService.js';
import { createQrController } from '../controllers/qrController.js';
import { createAttendanceService } from '../services/attendanceService.js';
import { createAttendanceController } from '../controllers/attendanceController.js';
import { createTrainerService } from '../services/trainerService.js';
import { createTrainerController } from '../controllers/trainerController.js';
import { createWorkoutService } from '../services/workoutService.js';
import { createWorkoutController } from '../controllers/workoutController.js';
import { createDietService } from '../services/dietService.js';
import { createDietController } from '../controllers/dietController.js';
import { createReportService } from '../services/reportService.js';
import { createReportController } from '../controllers/reportController.js';

import { notFound } from '../middleware/notFound.js';
import { errorHandler } from '../middleware/errorHandler.js';

function createE2eMockDb() {
  const stores = new Map();
  const getStore = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  };

  let autoCounter = 1;

  const matchesCondition = (item, field, op, val) => {
    const actual = item[field];
    if (op === '==') return actual === val;
    if (op === '!=') return actual !== val;
    if (op === '>=') return actual >= val;
    if (op === '<=') return actual <= val;
    if (op === '>') return actual > val;
    if (op === '<') return actual < val;
    if (op === 'in' && Array.isArray(val)) return val.includes(actual);
    return false;
  };

  const buildQuery = (store, conditions = [], orderField = null, orderDir = 'asc', maxLimit = null) => ({
    where(f, o, v) {
      return buildQuery(store, [...conditions, [f, o, v]], orderField, orderDir, maxLimit);
    },
    orderBy(f, dir = 'asc') {
      return buildQuery(store, conditions, f, dir, maxLimit);
    },
    limit(n) {
      return buildQuery(store, conditions, orderField, orderDir, n);
    },
    async get() {
      let docs = [];
      for (const [id, item] of store.entries()) {
        if (conditions.every(([cf, co, cv]) => matchesCondition(item, cf, co, cv))) {
          docs.push({ id, exists: true, data: () => ({ ...item }) });
        }
      }
      if (orderField) {
        docs.sort((a, b) => {
          const av = a.data()[orderField] ?? '';
          const bv = b.data()[orderField] ?? '';
          if (av === bv) return 0;
          const cmp = av < bv ? -1 : 1;
          return orderDir === 'desc' ? -cmp : cmp;
        });
      }
      if (typeof maxLimit === 'number') {
        docs = docs.slice(0, maxLimit);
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
  });

  return {
    getStore,
    collection(name) {
      const store = getStore(name);
      return {
        doc(id) {
          const docId = id || `${name}-${autoCounter++}`;
          return {
            id: docId,
            async get() {
              const exists = store.has(docId);
              return {
                id: docId,
                exists,
                data: () => (exists ? { ...store.get(docId) } : undefined),
              };
            },
            async set(data, options = {}) {
              if (options.merge && store.has(docId)) {
                store.set(docId, { ...store.get(docId), ...data });
              } else {
                store.set(docId, { ...data });
              }
            },
            async update(patch) {
              if (store.has(docId)) {
                store.set(docId, { ...store.get(docId), ...patch });
              }
            },
            async delete() {
              store.delete(docId);
            },
          };
        },
        async add(data) {
          const docId = `${name}-${autoCounter++}`;
          store.set(docId, { id: docId, ...data });
          return { id: docId };
        },
        where(field, op, val) {
          return buildQuery(store, [[field, op, val]]);
        },
        orderBy(field, dir = 'asc') {
          return buildQuery(store, [], field, dir);
        },
        limit(n) {
          return buildQuery(store, [], null, 'asc', n);
        },
        async get() {
          return buildQuery(store).get();
        },
      };
    },
    async runTransaction(fn) {
      const tx = {
        get: (ref) => ref.get(),
        set: (ref, data, opts) => ref.set(data, opts),
        update: (ref, patch) => ref.update(patch),
      };
      return fn(tx);
    },
  };
}

describe('End-to-End Gym Management Workflow Smoke Tests (Day 30 Task 59)', () => {
  let server;
  let baseUrl;
  let mockDb;

  const TOKENS = {
    'tok-owner': { uid: 'owner-e2e', email: 'owner@ironcore.test', email_verified: true },
    'tok-reception': { uid: 'reception-e2e', email: 'desk@ironcore.test', email_verified: true },
    'tok-trainer': { uid: 'trainer-e2e', email: 'coach@ironcore.test', email_verified: true },
    'tok-member': { uid: 'member-e2e', email: 'member@ironcore.test', email_verified: true },
  };

  before(async () => {
    mockDb = createE2eMockDb();

    const users = mockDb.getStore('users');
    users.set('owner-e2e', {
      uid: 'owner-e2e',
      email: 'owner@ironcore.test',
      displayName: 'E2E Owner',
      role: 'owner',
      approvalStatus: 'active',
    });
    users.set('reception-e2e', {
      uid: 'reception-e2e',
      email: 'desk@ironcore.test',
      displayName: 'E2E Reception',
      role: 'reception',
      approvalStatus: 'active',
    });
    // Trainer starts pending until Owner approves in Test 1
    users.set('trainer-e2e', {
      uid: 'trainer-e2e',
      email: 'coach@ironcore.test',
      displayName: 'E2E Trainer',
      role: 'trainer',
      approvalStatus: 'pending',
    });
    users.set('member-e2e', {
      uid: 'member-e2e',
      email: 'member@ironcore.test',
      displayName: 'E2E Member',
      role: 'member',
      approvalStatus: 'active',
    });

    const plans = mockDb.getStore('membershipPlans');
    plans.set('plan-3m', {
      planId: 'plan-3m',
      name: '3 Months Pro',
      durationMonths: 3,
      durationDays: 90,
      priceInPaise: 399900,
      isActive: true,
      displayOrder: 1,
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

    const withProfile = async (req, res, next) =>
      verifyToken(req, res, async (err) => {
        if (err) return next(err);
        const snap = await mockDb.collection('users').doc(req.user.uid).get();
        req.profile = snap.exists ? snap.data() : null;
        next();
      });

    const attachProfileAndRole = (...roles) => async (req, res, next) => {
      const snap = await mockDb.collection('users').doc(req.user.uid).get();
      req.profile = snap.exists ? snap.data() : null;
      return requireRole(...roles)(req, res, next);
    };

    const attachProfileActive = async (req, res, next) => {
      if (!req.profile) {
        const snap = await mockDb.collection('users').doc(req.user.uid).get();
        req.profile = snap.exists ? snap.data() : null;
      }
      return requireActiveStatus(req, res, next);
    };

    const qrService = createQrService(mockDb, 'e2e-qr-signing-secret-key-2026');
    const attendanceService = createAttendanceService(mockDb, qrService);
    const membershipService = createMembershipService(mockDb);
    const mockRazorpay = {
      keyId: 'rzp_test_e2e_smoke',
      keySecret: 'e2e_razorpay_test_secret',
      webhookSecret: 'e2e_webhook_test_secret',
      orders: {
        create: async (p) => ({
          id: `order_e2e_${Date.now()}`,
          amount: p.amount,
          currency: p.currency,
          receipt: p.receipt,
          status: 'created',
        }),
      },
    };
    const paymentService = createPaymentService(mockDb, mockRazorpay);
    const trainerService = createTrainerService(mockDb);
    const workoutService = createWorkoutService(mockDb);
    const dietService = createDietService(mockDb);
    const reportService = createReportService({ customDb: mockDb });

    const app = express();
    app.use(express.json());

    app.use('/api/users', createUsersRouter({
      verifyToken: withProfile,
      requireOwner: attachProfileAndRole('owner'),
      controller: {
        getMe: async (req, res) => res.json({ status: 'success', data: { user: req.profile } }),
        createProfile: (_req, res) => res.status(201).json({ status: 'success' }),
        updateMe: (_req, res) => res.status(200).json({ status: 'success' }),
        getPendingStaff: async (_req, res) => {
          const list = Array.from(users.values()).filter((u) => u.approvalStatus === 'pending');
          res.json({ status: 'success', data: { staff: list } });
        },
        createStaffAccount: (_req, res) => res.status(201).json({ status: 'success' }),
        approveStaff: async (req, res) => {
          const target = users.get(req.params.uid);
          if (!target) return res.status(404).json({ status: 'fail', message: 'Not found' });
          target.approvalStatus = 'active';
          users.set(req.params.uid, target);
          res.json({ status: 'success', data: { user: target } });
        },
        suspendStaff: (_req, res) => res.json({ status: 'success' }),
        getUserById: async (req, res) => res.json({ status: 'success', data: { user: users.get(req.params.uid) } }),
      },
    }));

    app.use('/api/plans', createPlansRouter({
      verifyToken: withProfile,
      requireOwner: attachProfileAndRole('owner'),
      requireActiveStatus: attachProfileActive,
      controller: {
        listPlans: async (_req, res) => {
          const data = Array.from(plans.values()).filter((p) => p.isActive);
          res.json({ status: 'success', results: data.length, data });
        },
        getPlan: async (req, res) => {
          const plan = plans.get(req.params.id);
          if (!plan) return res.status(404).json({ status: 'fail', message: 'Not found' });
          res.json({ status: 'success', data: plan });
        },
        createPlan: (_req, res) => res.status(201).json({ status: 'success' }),
        updatePlan: (_req, res) => res.json({ status: 'success' }),
        setPlanStatus: (_req, res) => res.json({ status: 'success' }),
      },
    }));

    app.use('/api/memberships', createMembershipsRouter({
      verifyToken: withProfile,
      requireRole: attachProfileAndRole,
      requireActiveStatus: attachProfileActive,
      controller: createMembershipController(membershipService),
    }));

    app.use('/api/payments', createPaymentsRouter({
      verifyToken: withProfile,
      controller: createPaymentController(paymentService),
    }));

    app.use('/api/qr', createQrRouter({
      verifyToken: withProfile,
      requireRole: attachProfileAndRole,
      requireActiveStatus: attachProfileActive,
      controller: createQrController(qrService),
    }));

    app.use('/api/attendance', createAttendanceRouter({
      verifyToken: withProfile,
      requireRole: attachProfileAndRole,
      requireActiveStatus: attachProfileActive,
      controller: createAttendanceController(attendanceService),
    }));

    app.use('/api/trainers', createTrainersRouter({
      verifyToken: withProfile,
      requireRole: attachProfileAndRole,
      requireActiveStatus: attachProfileActive,
      controller: createTrainerController(trainerService),
    }));

    app.use('/api/workouts', createWorkoutsRouter({
      verifyToken: withProfile,
      requireRole: attachProfileAndRole,
      requireActiveStatus: attachProfileActive,
      controller: createWorkoutController(workoutService),
    }));

    app.use('/api/diet', createDietRouter({
      verifyToken: withProfile,
      requireRole: attachProfileAndRole,
      requireActiveStatus: attachProfileActive,
      controller: createDietController(dietService),
    }));

    app.use('/api/reports', createReportsRouter({
      verifyToken: withProfile,
      requireRole: attachProfileAndRole,
      requireActiveStatus: attachProfileActive,
      controller: createReportController(reportService),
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

  async function api(routePath, { method = 'GET', token = null, body = null } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== null) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${routePath}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  test('End-to-end lifecycle: staff approval -> test Razorpay join -> QR check-in -> trainer plans -> owner reports', async () => {
    // 1. Pending trainer is blocked until Owner approves
    const pendingBlocked = await api('/api/trainers/members', { token: 'tok-trainer' });
    assert.equal(pendingBlocked.status, 403);

    const approveRes = await api('/api/users/trainer-e2e/approve', {
      method: 'PATCH',
      token: 'tok-owner',
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.data.user.approvalStatus, 'active');

    // 2. Member browses public plans, orders Razorpay test checkout, and verifies HMAC signature
    const plansRes = await api('/api/plans');
    assert.equal(plansRes.status, 200);
    assert.equal(plansRes.data.data[0].planId, 'plan-3m');

    const orderRes = await api('/api/payments/razorpay/order', {
      method: 'POST',
      token: 'tok-member',
      body: { planId: 'plan-3m' },
    });
    assert.equal(orderRes.status, 201);
    const { orderId, amount } = orderRes.data.data;
    assert.equal(amount, 399900);

    const payId = 'pay_e2e_test_1001';
    const signature = crypto
      .createHmac('sha256', 'e2e_razorpay_test_secret')
      .update(`${orderId}|${payId}`)
      .digest('hex');

    const verifyRes = await api('/api/payments/razorpay/verify', {
      method: 'POST',
      token: 'tok-member',
      body: { razorpay_order_id: orderId, razorpay_payment_id: payId, razorpay_signature: signature },
    });
    assert.equal(verifyRes.status, 200);

    const activeMembership = await api('/api/memberships/user/member-e2e', { token: 'tok-member' });
    assert.equal(activeMembership.status, 200);
    const active = activeMembership.data.data.activeMembership || activeMembership.data.data.memberships?.[0];
    assert.equal(active.status, 'active');
    assert.equal(active.planId, 'plan-3m');

    // 3. Reception generates rotating QR token; Member checks in & duplicate same-day scan is rejected
    const qrRes = await api('/api/qr/current', { token: 'tok-reception' });
    assert.equal(qrRes.status, 200);
    const qrToken = qrRes.data.data.token;
    assert.ok(qrToken);

    const checkInRes = await api('/api/attendance/check-in', {
      method: 'POST',
      token: 'tok-member',
      body: { token: qrToken },
    });
    assert.equal(checkInRes.status, 201);
    assert.equal(checkInRes.data.data.streakDays, 1);

    const duplicateRes = await api('/api/attendance/check-in', {
      method: 'POST',
      token: 'tok-member',
      body: { token: qrToken },
    });
    assert.equal(duplicateRes.status, 409);

    // 4. Reception assigns member to approved trainer; trainer creates workout + diet plans; member reads both
    const assignRes = await api('/api/trainers/assign', {
      method: 'POST',
      token: 'tok-reception',
      body: { memberId: 'member-e2e', trainerId: 'trainer-e2e', fitnessGoal: 'Strength' },
    });
    assert.equal(assignRes.status, 201);

    const workoutCreate = await api('/api/workouts/plans', {
      method: 'POST',
      token: 'tok-trainer',
      body: {
        memberId: 'member-e2e',
        weekDay: 'mon',
        title: 'Upper Body Push',
        exercises: [{ name: 'Bench Press', sets: 4, reps: '8-10', weightKg: 60, restSeconds: 90 }],
      },
    });
    assert.equal(workoutCreate.status, 201);

    const dietCreate = await api('/api/diet/plans', {
      method: 'POST',
      token: 'tok-trainer',
      body: {
        memberId: 'member-e2e',
        title: 'Lean Strength Nutrition',
        targetCalories: 2400,
        macros: { protein: 160, carbs: 260, fat: 75 },
        meals: [
          {
            name: 'Breakfast',
            time: '08:00 AM',
            items: [{ name: 'Oats & Whey', quantity: '1 bowl', calories: 480 }],
          },
        ],
      },
    });
    assert.equal(dietCreate.status, 201);

    const memberWorkouts = await api('/api/workouts/plans', { token: 'tok-member' });
    assert.equal(memberWorkouts.status, 200);
    assert.equal(memberWorkouts.data.data.length, 1);

    const memberDiets = await api('/api/diet/plans', { token: 'tok-member' });
    assert.equal(memberDiets.status, 200);
    assert.equal(memberDiets.data.data.length, 1);

    // 5. Owner views daily and weekly reports reflecting verified test payment & attendance
    const memberReportsForbidden = await api('/api/reports/daily', { token: 'tok-member' });
    assert.equal(memberReportsForbidden.status, 403);

    const dailyReport = await api('/api/reports/daily', { token: 'tok-owner' });
    assert.equal(dailyReport.status, 200);
    assert.equal(dailyReport.data.data.revenue.totalPaise, 399900);
    assert.equal(dailyReport.data.data.attendance.totalCheckIns, 1);

    const weeklyReport = await api('/api/reports/weekly', { token: 'tok-owner' });
    assert.equal(weeklyReport.status, 200);
    assert.ok(Array.isArray(weeklyReport.data.data.dailyTrend));
    assert.equal(weeklyReport.data.data.dailyTrend.length, 7);
  });
});
