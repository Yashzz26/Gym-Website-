/**
 * utils/demoMode.js — Portfolio Demo Mode Helpers (Read-Only Multi-Role Preview)
 *
 * Allows ONE designated demo email (`DEMO_ACCOUNT_EMAIL`) to inspect all 4 portals
 * (`owner`, `reception`, `trainer`, `member`) via `X-Demo-Role` while enforcing
 * strict read-only protection on all mutating HTTP methods (POST, PUT, PATCH, DELETE).
 *
 * All other authenticated users strictly use server-authoritative Firestore roles.
 */

export const VALID_DEMO_ROLES = Object.freeze(['owner', 'reception', 'trainer', 'member']);
const READ_ONLY_SAFE_METHODS = Object.freeze(new Set(['GET', 'HEAD', 'OPTIONS']));

export function getDemoAccountEmail() {
  return (process.env.DEMO_ACCOUNT_EMAIL || '').trim().toLowerCase();
}

export function isDemoAccountEmail(email) {
  const configured = getDemoAccountEmail();
  if (!configured || !email) return false;
  return String(email).trim().toLowerCase() === configured;
}

export function resolveDemoRoleHeader(req, fallbackRole = 'owner') {
  const raw = req?.headers?.['x-demo-role'];
  if (typeof raw === 'string') {
    const candidate = raw.trim().toLowerCase();
    if (VALID_DEMO_ROLES.includes(candidate)) {
      return candidate;
    }
  }
  return VALID_DEMO_ROLES.includes(fallbackRole) ? fallbackRole : 'owner';
}

export function isReadOnlyMethod(method) {
  return READ_ONLY_SAFE_METHODS.has(String(method || 'GET').toUpperCase());
}
