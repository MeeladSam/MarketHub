// src/hooks/useStoreAccess.js
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getMerchantAccess,
  getStoreAccess,
  grantStoreAccess,
  revokeStoreAccess,
} from '../services/access/accessService.js';
import { ACCESS_STATUS } from '../services/access/accessTypes.js';

/**
 * Loads both admin views and exposes grant/revoke actions.
 * grant() and revoke() resolve to { ok: true } or { ok: false, error } and never throw,
 * so dialogs can show the error inline. Success is announced through `notice`.
 */
export default function useStoreAccess() {
  const [storeAccess, setStoreAccess] = useState(null);
  const [merchantAccess, setMerchantAccess] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const latestRequest = useRef(0);

  const load = useCallback(async ({ silent = false } = {}) => {
    const requestId = ++latestRequest.current;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const [stores, merchants] = await Promise.all([getStoreAccess(), getMerchantAccess()]);
      if (requestId !== latestRequest.current) return; // a newer request superseded this one
      setStoreAccess(stores);
      setMerchantAccess(merchants);
      setError(null);
    } catch (err) {
      if (requestId !== latestRequest.current) return;
      if (!silent) setError(err);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    return () => {
      latestRequest.current += 1; // ignore responses that arrive after unmount
    };
  }, [load]);

  // Auto-dismiss success messages; errors stay until dismissed.
  useEffect(() => {
    if (!notice || notice.type !== 'success') return undefined;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const grant = useCallback(
    async ({ merchantId, storeId }) => {
      try {
        const { merchant, store } = await grantStoreAccess({ merchantId, storeId });
        await load({ silent: true });
        setNotice({ type: 'success', text: `${merchant.name} now has access to ${store.name}.` });
        return { ok: true };
      } catch (err) {
        load({ silent: true }); // resync in case the data was stale
        return { ok: false, error: err };
      }
    },
    [load]
  );

  const revoke = useCallback(
    async (assignmentId) => {
      try {
        const { merchant, store } = await revokeStoreAccess({ assignmentId });
        await load({ silent: true });
        setNotice({ type: 'success', text: `${merchant.name}’s access to ${store.name} was revoked.` });
        return { ok: true };
      } catch (err) {
        load({ silent: true });
        return { ok: false, error: err };
      }
    },
    [load]
  );

  /** UX helper only (disables duplicate choices). The backend enforces uniqueness. */
  const hasActiveGrant = useCallback(
    (merchantId, storeId) => {
      const entry = storeAccess?.find((item) => item.store.id === storeId);
      return Boolean(
        entry?.grants.some((g) => g.merchant.id === merchantId && g.status === ACCESS_STATUS.ACTIVE)
      );
    },
    [storeAccess]
  );

  return {
    storeAccess,
    merchantAccess,
    loading,
    error,
    notice,
    dismissNotice: () => setNotice(null),
    reload: () => load(),
    grant,
    revoke,
    hasActiveGrant,
  };
}