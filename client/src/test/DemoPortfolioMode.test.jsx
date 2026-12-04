import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi, afterEach } from 'vitest';
import AppShell from '../layouts/AppShell';
import { AuthContext } from '../context/AuthContext';
import { installDemoFetchInterceptor } from '../utils/demoSession';

vi.mock('../services/auth', () => ({
  logout: vi.fn().mockResolvedValue(undefined),
}));

function renderShellWithAuth(authValue, initialPath = '/owner/dashboard') {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/owner/dashboard" element={<div>Owner View</div>} />
            <Route path="/reception/attendance" element={<div>Reception View</div>} />
            <Route path="/reception/fees" element={<div>Fees View</div>} />
            <Route path="/trainer/diet" element={<div>Diet View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe('Portfolio Demo Mode UI & Fetch Guard', () => {
  const originalFetch = window.fetch;

  afterEach(() => {
    window.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('renders read-only status strip, role switcher, and quick-jump menu for demo account', () => {
    const switchDemoRole = vi.fn();

    renderShellWithAuth({
      user: { uid: 'demo-1', email: 'demo@ironcore.app' },
      profile: { displayName: 'Portfolio Visitor', role: 'owner', approvalStatus: 'active' },
      isAuthenticated: true,
      isDemoAccount: true,
      isReadOnly: true,
      demoBlockedNotice: '',
      clearDemoBlockedNotice: vi.fn(),
      switchDemoRole,
    });

    expect(screen.getByTestId('demo-status-strip')).toHaveTextContent(/Portfolio Demo/i);
    expect(screen.getByTestId('demo-status-strip')).toHaveTextContent(/Read-Only/i);
    expect(screen.getByTestId('demo-role-switcher')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reception' }));
    expect(switchDemoRole).toHaveBeenCalledWith('reception');

    fireEvent.click(screen.getByRole('button', { name: /Portfolio Quick-Jump/i }));
    expect(screen.getByTestId('portfolio-quick-jump')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Fees Entry & Receipts' }));
    expect(switchDemoRole).toHaveBeenCalledWith('reception');
    expect(screen.getByText('Fees View')).toBeInTheDocument();
  });

  it('hides portfolio demo controls for regular non-demo users', () => {
    renderShellWithAuth({
      user: { uid: 'owner-1', email: 'owner@ironcore.app' },
      profile: { displayName: 'Gym Owner', role: 'owner', approvalStatus: 'active' },
      isAuthenticated: true,
      isDemoAccount: false,
      isReadOnly: false,
    });

    expect(screen.queryByTestId('demo-status-strip')).not.toBeInTheDocument();
    expect(screen.queryByTestId('demo-role-switcher')).not.toBeInTheDocument();
  });

  it('intercepts mutating API calls in read-only demo mode while attaching X-Demo-Role to GET requests', async () => {
    const mockNetwork = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    window.fetch = mockNetwork;
    const onBlockedWrite = vi.fn();

    const cleanup = installDemoFetchInterceptor({
      getIsDemoReadOnly: () => true,
      getDemoRole: () => 'trainer',
      onBlockedWrite,
    });

    await window.fetch('http://localhost:5000/api/trainers/members', { method: 'GET' });
    expect(mockNetwork).toHaveBeenCalledTimes(1);
    const passedHeaders = mockNetwork.mock.calls[0][1].headers;
    expect(passedHeaders.get('X-Demo-Role')).toBe('trainer');

    const writeRes = await window.fetch('http://localhost:5000/api/plans', {
      method: 'POST',
      body: JSON.stringify({ name: 'Test' }),
    });
    expect(writeRes.status).toBe(403);
    const body = await writeRes.json();
    expect(body.code).toBe('DEMO_READ_ONLY');
    expect(onBlockedWrite).toHaveBeenCalledTimes(1);
    expect(mockNetwork).toHaveBeenCalledTimes(1);

    cleanup();
  });
});
