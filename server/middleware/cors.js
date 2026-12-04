/**
 * middleware/cors.js — Environment-configured CORS middleware
 *
 * Configures Cross-Origin Resource Sharing based on CORS_ORIGIN (or ALLOWED_ORIGINS fallback).
 * Supports single origins, comma-separated lists, normalized trailing slashes,
 * and rejects wildcard '*' origins when NODE_ENV === 'production' with credentials enabled.
 */

import cors from 'cors';

export const parseAllowedOrigins = (
  envOrigin = process.env.CORS_ORIGIN || process.env.ALLOWED_ORIGINS || 'http://localhost:5173'
) => {
  const isProduction = (process.env.NODE_ENV || 'development') === 'production';

  return String(envOrigin)
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => {
      if (!origin) return false;
      if (origin === '*' && isProduction) {
        console.warn('[CORS] Wildcard (*) origin is disabled in production with credentials enabled.');
        return false;
      }
      return true;
    });
};

export const configureCors = () => {
  const allowedOrigins = parseAllowedOrigins();

  const corsOptions = {
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, webhooks, server-to-server)
      if (!origin) {
        return callback(null, true);
      }

      const normalizedOrigin = String(origin).trim().replace(/\/+$/, '');
      if (allowedOrigins.includes('*') || allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }

      return callback(
        new Error(`CORS blocked request from unauthorized origin: ${origin}`)
      );
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Demo-Role'],
    credentials: true,
    maxAge: 86400, // Cache preflight for 24 hours
  };

  return cors(corsOptions);
};

export default configureCors;

