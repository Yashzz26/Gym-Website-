/**
 * server.js — Gym Management System Express entry point
 *
 * Middleware Pipeline (wired in order):
 * 1. Request logging & Request ID generation (requestLogger)
 * 2. Cross-Origin Resource Sharing (configureCors)
 * 3. Rate limiting (configureRateLimiter)
 * 4. Body parsing (express.json, express.urlencoded)
 * 5. Feature routes (/api/health, /api/auth, ...)
 * 6. 404 Route-not-found handler (notFound)
 * 7. Centralized structured error handler (errorHandler)
 */

import 'dotenv/config';
import express from 'express';
import url from 'node:url';

// Middleware imports
import { requestLogger } from './middleware/requestLogger.js';
import { configureCors } from './middleware/cors.js';
import { configureRateLimiter } from './middleware/rateLimiter.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

// Route imports
import healthRouter from './routes/health.js';
import authRouter from './routes/auth.js';
import usersRouter from './routes/users.js';
import settingsRouter from './routes/settings.js';
import plansRouter from './routes/plans.js';
import receptionRouter from './routes/reception.js';
import membersRouter from './routes/members.js';
import membershipsRouter from './routes/memberships.js';
import paymentsRouter from './routes/payments.js';
import qrRouter from './routes/qr.js';
import attendanceRouter from './routes/attendance.js';
import trainersRouter from './routes/trainers.js';
import workoutsRouter from './routes/workouts.js';
import dietRouter from './routes/diet.js';
import notificationsRouter from './routes/notifications.js';
import whatsappRouter from './routes/whatsapp.js';
import remindersRouter from './routes/reminders.js';
import reportsRouter from './routes/reports.js';
import paymentController from './controllers/paymentController.js';

// ---------------------------------------------------------------------------
// App Factory
// ---------------------------------------------------------------------------

export const securityHeaders = (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');

  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  next();
};

export const createApp = () => {
  const app = express();

  app.disable('x-powered-by');
  if (process.env.NODE_ENV === 'production' || process.env.TRUST_PROXY) {
    app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  }

  // 0. Baseline HTTP security headers
  app.use(securityHeaders);

  // 1. Structured request logging and Request ID tagging
  app.use(requestLogger);

  // 2. CORS configured from environment variables
  app.use(configureCors());

  // 3. Rate limiting (applies to all routes except excluded health checks)
  app.use(configureRateLimiter());

  // 4. Body parsers (with rawBody retention for webhook signature verification)
  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // 5. Routes
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/plans', plansRouter);
  app.use('/api/reception', receptionRouter);
  app.use('/api/members', membersRouter);
  app.use('/api/memberships', membershipsRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/qr', qrRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/trainers', trainersRouter);
  app.use('/api/workouts', workoutsRouter);
  app.use('/api/diet', dietRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/whatsapp', whatsappRouter);
  app.use('/api/reminders', remindersRouter);
  app.use('/api/reports', reportsRouter);

  // Direct Standard Checkout endpoints (/api/create-order and /api/verify-payment)
  app.post('/api/create-order', paymentController.createDirectOrder);
  app.post('/api/verify-payment', paymentController.verifyPaymentSignature);

  return app;
};

// ---------------------------------------------------------------------------
// Default App Instance with Error Handlers
// ---------------------------------------------------------------------------

const app = createApp();

// 6. Catch-all for undefined routes
app.use(notFound);

// 7. Centralized structured error handler
app.use(errorHandler);

// ---------------------------------------------------------------------------
// Start server (only if executed directly, avoiding duplicate listeners in tests)
// ---------------------------------------------------------------------------

const isMainModule = Boolean(
  process.argv[1] &&
  (url.fileURLToPath(import.meta.url) === process.argv[1] ||
   url.fileURLToPath(import.meta.url).replace(/\\/g, '/') === process.argv[1].replace(/\\/g, '/'))
);

if (isMainModule) {
  const PORT = Number(process.env.PORT) || 5000;
  app.listen(PORT, () => {
    console.log(
      `[GymServer] Running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`
    );
    console.log(`[GymServer] Health check → http://localhost:${PORT}/api/health`);
  });
}

export default app;
