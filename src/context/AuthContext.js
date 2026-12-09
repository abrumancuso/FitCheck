/**
 * AuthContext — Estado global de autenticación y cuenta
 * =====================================================
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../config/supabaseClient';
import { getBodyPhotoUrl, getBodyPhotoVersion } from '../services/bodyPhotoService';
import { ensureUserAccount, getUserAccount, getUsageCounts, logApiUsage } from '../services/accountService';
import { sendWelcomeEmail } from '../services/emailService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState(null);
  const [usageCounts, setUsageCounts] = useState({ garments: 0, outfits: 0 });

  const refreshUsageCounts = useCallback(async (userId) => {
    const id = userId || user?.id;
    if (!id) {
      setUsageCounts({ garments: 0, outfits: 0 });
      return { garments: 0, outfits: 0 };
    }
    try {
      const counts = await getUsageCounts(id);
      setUsageCounts(counts);
      return counts;
    } catch (e) {
      console.warn('[auth] no se pudieron cargar los conteos:', e?.message);
      return { garments: 0, outfits: 0 };
    }
  }, [user?.id]);

  const refreshAccount = useCallback(async (userOverride) => {
    const currentUser = userOverride || user;
    if (!currentUser?.id) {
      setAccount(null);
      return null;
    }
    try {
      const acc = await ensureUserAccount(currentUser);
      setAccount(acc);
      return acc;
    } catch (e) {
      console.warn('[auth] no se pudo cargar la cuenta:', e?.message);
      // Fallback: intentar leer sin crear
      try {
        const fallback = await getUserAccount(currentUser.id);
        setAccount(fallback);
        return fallback;
      } catch (_) {
        return null;
      }
    }
  }, [user]);

  useEffect(() => {
    let mounted = true;

    const bootstrap = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const sessionUser = session?.user ?? null;
        if (!mounted) return;
        setUser(sessionUser);
        if (sessionUser) {
          await Promise.all([
            refreshAccount(sessionUser),
            refreshUsageCounts(sessionUser.id),
          ]);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    bootstrap();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      const sessionUser = session?.user ?? null;
      setUser(sessionUser);
      if (sessionUser) {
        await Promise.all([
          refreshAccount(sessionUser),
          refreshUsageCounts(sessionUser.id),
        ]);
      } else {
        setAccount(null);
        setUsageCounts({ garments: 0, outfits: 0 });
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const login = (email, password) => {
    return supabase.auth.signInWithPassword({ email, password });
  };

  const register = async (email, password) => {
    const result = await supabase.auth.signUp({ email, password });
    if (result.data?.session?.user) {
      const sessionUser = result.data.session.user;
      setUser(sessionUser);
      await refreshAccount(sessionUser);
      await refreshUsageCounts(sessionUser.id);

      // Mail de bienvenida (no bloquea el registro)
      sendWelcomeEmail({ to: sessionUser.email || email })
        .then(async (res) => {
          await logApiUsage({
            userId: sessionUser.id,
            userEmail: sessionUser.email || email,
            service: 'email',
            provider: 'resend',
            units: 1,
            estimatedCostUsd: 0,
            status: res.ok ? 'success' : 'error',
            errorMessage: res.ok ? null : (res.error || 'No se pudo enviar el mail de bienvenida'),
          });
        })
        .catch(() => {});
    }
    return result;
  };

  const logout = () => {
    return supabase.auth.signOut();
  };

  const syncUser = useCallback(async (freshUser) => {
    if (freshUser) {
      setUser(freshUser);
      return freshUser;
    }
    const { data: { user: current } } = await supabase.auth.getUser();
    if (current) setUser(current);
    return current;
  }, []);

  const bodyPhotoUrl = getBodyPhotoUrl(user);
  const bodyPhotoVersion = getBodyPhotoVersion(user);

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      account,
      usageCounts,
      refreshAccount,
      refreshUsageCounts,
      bodyPhotoUrl,
      bodyPhotoVersion,
      syncUser,
      login,
      register,
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe usarse dentro de un AuthProvider');
  }
  return context;
}
