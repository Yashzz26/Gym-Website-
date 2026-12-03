/**
 * test/E2eRoleSmoke.test.jsx — End-to-End Role Access & PWA Installability Smoke Tests (Day 30 Task 59)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false, data: () => ({}) })),
}));

vi.mock('../config/firebase', () => ({
  firebaseAuth: null,
  firebaseDb: null,
}));

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn((_auth, cb) => {
    cb(null);
    return () => {};
  }),
}));

import { ProtectedRoute, RoleGuard, ActiveGuard } from '../components/ProtectedRoute';
import { AuthContext } from '../context/AuthContext';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../../public');

function renderPortalRoutes(authValue, initialEntry) {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/login" element={<div>Login Screen</div>} />

          <Route element={<ProtectedRoute />}>
            <Route element={<ActiveGuard />}>
              <Route element={<RoleGuard allowedRoles={['member']} />}>
                <Route path="/member/join" element={<div>Member Join Portal</div>} />
                <Route path="/member/attendance" element={<div>Member QR Attendance</div>} />
              </Route>

              <Route element={<RoleGuard allowedRoles={['reception', 'owner']} />}>
                <Route path="/reception/attendance" element={<div>Reception Attendance</div>} />
              </Route>

              <Route element={<RoleGuard allowedRoles={['trainer', 'owner']} />}>
                <Route path="/trainer/members" element={<div>Trainer Roster</div>} />
              </Route>

              <Route element={<RoleGuard allowedRoles={['owner']} />}>
                <Route path="/owner/reports" element={<div>Owner Analytics Reports</div>} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe('E2E Role Routing & PWA Installability Smoke Tests (Day 30 Task 59)', () => {
  it('redirects unauthenticated requests across all portal paths to /login', () => {
    const signedOut = {
      user: null,
      loading: false,
      profile: null,
      profileLoading: false,
      isAuthenticated: false,
    };

    for (const route of [
      '/member/join',
      '/reception/attendance',
      '/trainer/members',
      '/owner/reports',
    ]) {
      const { unmount } = renderPortalRoutes(signedOut, route);
      expect(screen.getByText('Login Screen')).toBeInTheDocument();
      unmount();
    }
  });

  it('blocks pending staff accounts from protected trainer and reception portals', () => {
    const pendingTrainer = {
      user: { uid: 't-pending' },
      loading: false,
      profileLoading: false,
      isAuthenticated: true,
      profile: { role: 'trainer', approvalStatus: 'pending' },
    };

    renderPortalRoutes(pendingTrainer, '/trainer/members');
    expect(screen.queryByText('Trainer Roster')).not.toBeInTheDocument();
    expect(screen.getByText(/Account Pending Approval/i)).toBeInTheDocument();
  });

  it('enforces cross-role isolation and allows authorized portals for each active role', () => {
    const memberAuth = {
      user: { uid: 'm-1' },
      loading: false,
      profileLoading: false,
      isAuthenticated: true,
      profile: { role: 'member', approvalStatus: 'active' },
    };

    const { unmount: unmountMember } = renderPortalRoutes(memberAuth, '/owner/reports');
    expect(screen.queryByText('Owner Analytics Reports')).not.toBeInTheDocument();
    expect(screen.getByText('Member Join Portal')).toBeInTheDocument();
    unmountMember();

    const ownerAuth = {
      user: { uid: 'o-1' },
      loading: false,
      profileLoading: false,
      isAuthenticated: true,
      profile: { role: 'owner', approvalStatus: 'active' },
    };

    renderPortalRoutes(ownerAuth, '/owner/reports');
    expect(screen.getByText('Owner Analytics Reports')).toBeInTheDocument();
  });

  it('ships a valid installable PWA manifest, service worker, offline fallback, and app icons', () => {
    const manifestPath = path.join(PUBLIC_DIR, 'manifest.webmanifest');
    const swPath = path.join(PUBLIC_DIR, 'sw.js');
    const offlinePath = path.join(PUBLIC_DIR, 'offline.html');

    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(swPath)).toBe(true);
    expect(fs.existsSync(offlinePath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(manifest.short_name).toBe('IRONCORE');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(Array.isArray(manifest.icons)).toBe(true);

    const sizes = manifest.icons.map((i) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    for (const icon of manifest.icons) {
      const iconFile = path.join(PUBLIC_DIR, icon.src.replace(/^\//, ''));
      expect(fs.existsSync(iconFile)).toBe(true);
    }
  });
});
