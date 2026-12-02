# Production & Staging Deployment Guide

This guide covers deploying the **IRONCORE Gym Management System** safely across Firebase, Express API hosting (Render / Cloud Run / Node 22), and static PWA frontend hosting (Vercel / Firebase Hosting).

> **Security Rule:** Never commit `.env`, Firebase Admin service-account JSON keys, Razorpay secrets, WhatsApp tokens, or `client/dist/` build outputs to Git. Configure all secrets directly in your hosting provider's dashboard or secret manager.

---

## 1. Architecture & Artifacts

| Component | Entry / Config | Target Runtime |
|-----------|----------------|----------------|
| Backend REST API (`server/`) | [render.yaml](../render.yaml), `server/server.js` | Node.js `>=22` HTTPS web service |
| Frontend PWA (`client/`) | [vercel.json](../vercel.json), [firebase.json](../firebase.json) | Static CDN + SPA fallback (`client/dist`) |
| Firestore Security & Indexes | `firestore.rules`, `firestore.indexes.json` | Cloud Firestore |

---

## 2. Firebase Setup (Database, Auth & Rules)

1. In the Firebase Console, verify **Authentication -> Sign-in method** enables Email/Password (and Google if enabled in your project).
2. Under **Authentication -> Settings -> Authorized domains**, add your frontend staging and production hostnames (for example `ironcore-staging.vercel.app`).
3. Deploy Firestore security rules and composite indexes before opening staging/production traffic:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

---

## 3. Backend Deployment (Express API)

Deploy `server/` using [render.yaml](../render.yaml) (or equivalent Node 22 container/PaaS):

- **Root directory:** `server`
- **Build command:** `npm ci`
- **Start command:** `npm start`
- **Health check path:** `/api/health`
- **Production readiness check:** `/api/health/ready` (returns `503` in `production` unless live Firebase Admin credentials are configured or `ALLOW_MOCK_DB_IN_PROD=true` is explicitly set for temporary dry runs)

### Required Backend Environment Variables

Reference [server/.env.example](../server/.env.example):

| Variable | Description |
|----------|-------------|
| `NODE_ENV` | `production` |
| `PORT` | Port injected by host (default fallback `5000`) |
| `LOG_FORMAT` | `json` for structured production logs |
| `TRUST_PROXY` | `1` when running behind TLS reverse proxy / load balancer |
| `CORS_ORIGIN` | Comma-separated exact HTTPS frontend origins, no trailing slash (e.g. `https://ironcore-gym.vercel.app`) — wildcard `*` is ignored in production |
| `FIREBASE_PROJECT_ID` | Firebase project ID |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Single-line Firebase Admin SDK JSON credential |
| `RAZORPAY_KEY_ID` | Razorpay test (`rzp_test_...`) for staging, live (`rzp_live_...`) for production |
| `RAZORPAY_KEY_SECRET` | Razorpay API secret (server-only) |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook HMAC secret |
| `WHATSAPP_*` | Meta Cloud API IDs/tokens (`WHATSAPP_MOCK_DISPATCH=false` when live) |
| `QR_TOKEN_EXPIRY_SECONDS` | Attendance QR lifetime (default `300`) |

---

## 4. Frontend Deployment (Vite React PWA)

Deploy the Vite app using [vercel.json](../vercel.json) (Vercel) or the `hosting` configuration in [firebase.json](../firebase.json) (Firebase Hosting):

- **Install command:** `npm --prefix client ci`
- **Build command:** `npm --prefix client run build`
- **Output directory:** `client/dist`
- **SPA Routing & Cache Headers:** Non-asset routes rewrite to `/index.html`, `/sw.js` and `/index.html` send `Cache-Control: no-store, no-cache, must-revalidate` so updates propagate immediately, and `/assets/*` use immutable long caching.

### Required Frontend Environment Variables

Reference [client/.env.example](../client/.env.example):

| Variable | Description |
|----------|-------------|
| `VITE_API_BASE_URL` | Deployed backend API URL ending in `/api` (e.g. `https://ironcore-gym-api.onrender.com/api`) |
| `VITE_API_URL` | Optional matching root URL without `/api` (`client/src/utils/apiBase.js` resolves either automatically) |
| `VITE_RAZORPAY_KEY_ID` | Public Razorpay Key ID matching the backend key mode |
| `VITE_FIREBASE_*` | Public Firebase web SDK config values (`API_KEY`, `AUTH_DOMAIN`, `PROJECT_ID`, `STORAGE_BUCKET`, `MESSAGING_SENDER_ID`, `APP_ID`) |
| `VITE_REQUIRE_EMAIL_VERIFICATION` | `true` in staging/production |

> **PWA HTTPS Requirement:** Service workers (`sw.js`) and QR camera scanning (`html5-qrcode`) require a trusted HTTPS origin in browsers. Ensure both frontend and backend URLs use HTTPS and `CORS_ORIGIN` on the backend matches the exact frontend origin.

---

## 5. Post-Deploy Verification Checklist

1. `GET https://<backend-host>/api/health` -> HTTP `200` with `{ "status": "ok" }`.
2. `GET https://<backend-host>/api/health/ready` -> HTTP `200` with `checks.firestore === "connected"` and `checks.corsConfigured === true`.
3. Verify unapproved `Origin` requests receive CORS rejection while the deployed HTTPS frontend succeeds without browser CORS console errors.
4. Load frontend over HTTPS, inspect `/manifest.webmanifest` and `/sw.js`, verify offline fallback (`/offline.html`), and confirm `/api/*` requests are never cached by the service worker.
5. Sign in with verified test accounts (`member`, `trainer`, `reception`, `owner`) and confirm role boundaries hold.

---

## 6. Current Staging Environment (Day 29)

- **Frontend (Vercel Staging):** `https://ironcore-gym-staging.vercel.app`
- **Backend (Render Web Service):** `https://ironcore-gym-api-90oz.onrender.com`
- **Verified Checks:**
  - `GET /api/health` -> HTTP `200` (`status: "ok"`, `authConfigured: true`, `corsConfigured: true`, `razorpayMode: "test-or-stub"`)
  - `GET /api/health/ready` -> HTTP `200` (`status: "ready"`)
  - `OPTIONS /api/plans` and `GET /api/plans` with `Origin: https://ironcore-gym-staging.vercel.app` -> `204` / `200` with `Access-Control-Allow-Origin: https://ironcore-gym-staging.vercel.app`
  - `GET /`, `GET /auth`, `GET /sw.js`, `GET /manifest.webmanifest`, `GET /offline.html` -> HTTP `200` over HTTPS
- **Staging Notes:** Backend is currently configured with test Razorpay mode (`test-or-stub`) and `firestore: "memory-dev"` until a dedicated Firebase Admin service account JSON is attached for persistent staging data.
