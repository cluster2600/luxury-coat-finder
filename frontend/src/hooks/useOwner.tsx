import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, getToken, onTokenChange } from '../utils/api';
import type { SavedProduct } from '../types';

/**
 * Single-owner state: whether the stored token is accepted by /api/me, and the
 * owner's saved coats (used for the header count and the heart buttons).
 */
interface OwnerState {
  /** null while checking */
  authenticated: boolean | null;
  hasToken: boolean;
  saved: SavedProduct[];
  savedIds: Set<string>;
  savedLoading: boolean;
  savedError: string | null;
  refreshSaved: () => Promise<void>;
  save: (productId: string) => Promise<boolean>;
  unsave: (productId: string) => Promise<boolean>;
  recheck: () => Promise<void>;
}

const OwnerContext = createContext<OwnerState | null>(null);

export function OwnerProvider({ children }: { children: ReactNode }) {
  const [hasToken, setHasToken] = useState(() => Boolean(getToken()));
  const [authenticated, setAuthenticated] = useState<boolean | null>(hasToken ? null : false);
  const [saved, setSaved] = useState<SavedProduct[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState<string | null>(null);

  const refreshSaved = useCallback(async () => {
    if (!getToken()) {
      setSaved([]);
      return;
    }
    setSavedLoading(true);
    const res = await api.getSavedProducts();
    if (res.status === 401) {
      setAuthenticated(false);
      setSaved([]);
    } else if (res.error) {
      setSavedError(res.error);
    } else {
      setSavedError(null);
      setSaved(Array.isArray(res.data) ? res.data : []);
    }
    setSavedLoading(false);
  }, []);

  const recheck = useCallback(async () => {
    const token = getToken();
    setHasToken(Boolean(token));
    if (!token) {
      setAuthenticated(false);
      setSaved([]);
      return;
    }
    setAuthenticated(null);
    const res = await api.getMe();
    const ok = res.status === 200 && Boolean(res.data?.authenticated);
    setAuthenticated(ok);
    if (ok) await refreshSaved();
    else setSaved([]);
  }, [refreshSaved]);

  useEffect(() => {
    recheck();
    return onTokenChange(() => {
      recheck();
    });
  }, [recheck]);

  const save = useCallback(async (productId: string) => {
    const res = await api.saveProduct(productId);
    if (res.status === 401) {
      setAuthenticated(false);
      return false;
    }
    if (res.error && res.status !== 409) return false;
    await refreshSaved();
    return true;
  }, [refreshSaved]);

  const unsave = useCallback(async (productId: string) => {
    const res = await api.unsaveProduct(productId);
    if (res.status === 401) {
      setAuthenticated(false);
      return false;
    }
    if (res.error) return false;
    setSaved(prev => prev.filter(p => p.id !== productId));
    return true;
  }, []);

  const value = useMemo<OwnerState>(() => ({
    authenticated,
    hasToken,
    saved,
    savedIds: new Set(saved.map(p => p.id)),
    savedLoading,
    savedError,
    refreshSaved,
    save,
    unsave,
    recheck,
  }), [authenticated, hasToken, saved, savedLoading, savedError, refreshSaved, save, unsave, recheck]);

  return <OwnerContext.Provider value={value}>{children}</OwnerContext.Provider>;
}

export function useOwner(): OwnerState {
  const ctx = useContext(OwnerContext);
  if (!ctx) throw new Error('useOwner must be used inside <OwnerProvider>');
  return ctx;
}
