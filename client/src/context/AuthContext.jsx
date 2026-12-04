import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { firebaseAuth } from '../config/firebase';
import { useProfile } from '../hooks/useProfile';
import {
  DEMO_ROLES,
  getStoredDemoRole,
  installDemoFetchInterceptor,
  setStoredDemoRole,
} from '../utils/demoSession';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(firebaseAuth));
  const [demoRole, setDemoRole] = useState(() => getStoredDemoRole());
  const [demoBlockedNotice, setDemoBlockedNotice] = useState('');

  useEffect(() => {
    if (!firebaseAuth) {
      return undefined;
    }

    return onAuthStateChanged(firebaseAuth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);
    });
  }, []);

  // Fetch Firestore profile once auth state resolves
  const { profile, loading: profileLoading } = useProfile(loading ? null : user);

  const isDemoAccount = Boolean(profile?.isDemoAccount);
  const isReadOnly = Boolean(profile?.isReadOnly);

  const demoRoleRef = useRef(demoRole);
  const isDemoReadOnlyRef = useRef(isDemoAccount && isReadOnly);

  useEffect(() => {
    demoRoleRef.current = demoRole;
  }, [demoRole]);

  useEffect(() => {
    isDemoReadOnlyRef.current = isDemoAccount && isReadOnly;
  }, [isDemoAccount, isReadOnly]);

  useEffect(() => {
    return installDemoFetchInterceptor({
      getIsDemoReadOnly: () => isDemoReadOnlyRef.current,
      getDemoRole: () => demoRoleRef.current,
      onBlockedWrite: (msg) => setDemoBlockedNotice(msg),
    });
  }, []);

  const switchDemoRole = useCallback(
    (nextRole) => {
      if (!isDemoAccount) return;
      if (!DEMO_ROLES.some((r) => r.id === nextRole)) return;
      setStoredDemoRole(nextRole);
      setDemoRole(nextRole);
      setDemoBlockedNotice('');
    },
    [isDemoAccount]
  );

  const clearDemoBlockedNotice = useCallback(() => setDemoBlockedNotice(''), []);

  const effectiveProfile = useMemo(() => {
    if (!profile) return null;
    if (!isDemoAccount) return profile;
    return {
      ...profile,
      role: demoRole,
      approvalStatus: 'active',
    };
  }, [profile, isDemoAccount, demoRole]);

  const value = useMemo(
    () => ({
      user,
      loading,
      profile: effectiveProfile,
      profileLoading,
      isAuthenticated: Boolean(user),
      isDemoAccount,
      isReadOnly,
      demoBlockedNotice,
      clearDemoBlockedNotice,
      switchDemoRole,
    }),
    [
      loading,
      effectiveProfile,
      profileLoading,
      user,
      isDemoAccount,
      isReadOnly,
      demoBlockedNotice,
      clearDemoBlockedNotice,
      switchDemoRole,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }

  return context;
}
