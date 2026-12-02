/**
 * routes/health.js — health-check & readiness endpoints
 *
 * GET /api/health
 * Returns server status, uptime, timestamp, and non-secret dependency checks.
 * GET /api/health/ready
 * Verifies production readiness (requires non-mock Firestore in production unless bypassed).
 */

import { Router } from 'express';
import { auth, db } from '../config/firebase.js';

const router = Router();

function buildHealthSummary() {
  const env = process.env.NODE_ENV || 'development';
  const firestoreMode = db?.isMock ? 'memory-dev' : 'connected';
  const corsOriginSet = Boolean((process.env.CORS_ORIGIN || process.env.ALLOWED_ORIGINS || '').trim());
  const razorpayKeyId = process.env.RAZORPAY_KEY_ID || '';

  return {
    status: 'ok',
    service: 'gym-management-server',
    version: '0.1.0',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    environment: env,
    checks: {
      firestore: firestoreMode,
      authConfigured: Boolean(auth),
      corsConfigured: corsOriginSet,
      razorpayMode: razorpayKeyId.startsWith('rzp_live_') ? 'live' : 'test-or-stub',
    },
  };
}

router.get('/', (_req, res) => {
  res.status(200).json(buildHealthSummary());
});

router.get('/ready', (_req, res) => {
  const summary = buildHealthSummary();
  const isProduction = summary.environment === 'production';
  const allowMockInProd = process.env.ALLOW_MOCK_DB_IN_PROD === 'true';

  if (isProduction && summary.checks.firestore !== 'connected' && !allowMockInProd) {
    return res.status(503).json({
      ...summary,
      status: 'degraded',
      message: 'Live Firebase Admin / Firestore credentials are required in production.',
    });
  }

  return res.status(200).json({
    ...summary,
    status: 'ready',
  });
});

export default router;
