/**
 * utils/demoSession.js — Portfolio Demo Role Switcher, Quick-Jump Map & Read-Only Fetch Guard
 */

import { API_ROOT } from './apiBase';

export const DEMO_ROLES = Object.freeze([
  { id: 'owner', label: 'Owner', home: '/owner/dashboard', summary: 'Revenue charts & staff approvals' },
  { id: 'reception', label: 'Reception', home: '/reception/attendance', summary: 'Rotating QR & fee receipts' },
  { id: 'trainer', label: 'Trainer', home: '/trainer/members', summary: 'Workout & diet builders' },
  { id: 'member', label: 'Member', home: '/member/join', summary: 'Attendance streak & plans' },
]);

export const PORTFOLIO_QUICK_JUMP = Object.freeze([
  {
    role: 'owner',
    label: 'Owner',
    highlight: 'Revenue Charts & Staff Approvals',
    items: [
      { to: '/owner/dashboard', label: 'Owner Dashboard' },
      { to: '/owner/reports', label: 'Daily Report' },
      { to: '/owner/inactive', label: 'Inactive Members' },
      { to: '/owner/plans', label: 'Membership Plans' },
      { to: '/owner/staff', label: 'Staff Approvals' },
      { to: '/owner/settings', label: 'Gym Settings' },
    ],
  },
  {
    role: 'reception',
    label: 'Reception',
    highlight: 'Rotating QR & Receipts',
    items: [
      { to: '/reception/attendance', label: "Today's Attendance" },
      { to: '/reception/qr', label: 'Entrance QR Display' },
      { to: '/reception/fees', label: 'Fees Entry & Receipts' },
      { to: '/reception/renewals', label: 'Renewal List' },
      { to: '/reception/register', label: 'New Member' },
    ],
  },
  {
    role: 'trainer',
    label: 'Trainer',
    highlight: 'Workout & Diet Plans',
    items: [
      { to: '/trainer/members', label: 'My Members' },
      { to: '/trainer/diet', label: 'Diet Plans' },
      { to: '/trainer/workouts', label: 'Workout Builder' },
    ],
  },
  {
    role: 'member',
    label: 'Member',
    highlight: 'Attendance Streak & Plans',
    items: [
      { to: '/member/join', label: 'Online Joining' },
      { to: '/member/attendance', label: 'QR Attendance' },
      { to: '/member/workout', label: 'Workout Plan' },
      { to: '/member/diet', label: 'Diet Plan' },
      { to: '/member/profile', label: 'My Membership' },
    ],
  },
]);

const DEMO_ROLE_STORAGE_KEY = 'ironcore_demo_role';
const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function getStoredDemoRole() {
  if (typeof window === 'undefined') return 'owner';
  try {
    const saved = window.sessionStorage.getItem(DEMO_ROLE_STORAGE_KEY);
    if (saved && DEMO_ROLES.some((r) => r.id === saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'owner';
}

export function setStoredDemoRole(role) {
  if (typeof window === 'undefined') return;
  if (!DEMO_ROLES.some((r) => r.id === role)) return;
  try {
    window.sessionStorage.setItem(DEMO_ROLE_STORAGE_KEY, role);
  } catch {
    // Ignore storage access errors
  }
}

export function getDemoRoleHome(role) {
  return DEMO_ROLES.find((r) => r.id === role)?.home || '/owner/dashboard';
}

/**
 * Wraps window.fetch while a read-only portfolio demo session is active:
 * 1. Attaches `X-Demo-Role` header to backend API GET requests.
 * 2. Intercepts mutating backend API calls (POST/PUT/PATCH/DELETE) so forms/modals
 *    remain inspectable while writes return a clean 403 DEMO_READ_ONLY response.
 */
export function installDemoFetchInterceptor({ getIsDemoReadOnly, getDemoRole, onBlockedWrite }) {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return () => {};
  }

  const originalFetch = window.fetch.bind(window);
  const normalizedRoot = API_ROOT.replace(/\/+$/, '');

  window.fetch = async (input, init = {}) => {
    if (!getIsDemoReadOnly()) {
      return originalFetch(input, init);
    }

    const requestUrl = typeof input === 'string' ? input : input?.url || '';
    const isApiRequest =
      requestUrl.startsWith('/api') ||
      (normalizedRoot && requestUrl.startsWith(normalizedRoot));

    if (!isApiRequest) {
      return originalFetch(input, init);
    }

    const method = String(
      init?.method || (typeof input !== 'string' && input?.method) || 'GET'
    ).toUpperCase();

    if (!READ_ONLY_METHODS.has(method)) {
      if (typeof onBlockedWrite === 'function') {
        onBlockedWrite('Disabled in read-only demo. Viewing forms and previews is enabled, but saving changes is locked.');
      }
      return new Response(
        JSON.stringify({
          status: 'fail',
          code: 'DEMO_READ_ONLY',
          message: 'Disabled in read-only demo.',
        }),
        {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const headers = new Headers(
      init?.headers || (typeof input !== 'string' ? input?.headers : undefined) || {}
    );
    headers.set('X-Demo-Role', getDemoRole());

    return originalFetch(input, { ...init, headers });
  };

  return () => {
    window.fetch = originalFetch;
  };
}
