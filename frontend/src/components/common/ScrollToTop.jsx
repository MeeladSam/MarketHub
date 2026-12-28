// src/components/common/ScrollToTop.jsx
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * - New page  -> scroll to top.
 * - Link with state={{ scrollTo: 'id' }} or a #hash -> scroll to that element.
 * - Query-string-only changes (search/filter updates) -> do nothing.
 */
export default function ScrollToTop() {
  const { pathname, hash, key, state } = useLocation();
  const previousPath = useRef(null);

  useEffect(() => {
    const pathChanged = previousPath.current !== pathname;
    previousPath.current = pathname;

    const targetId = state?.scrollTo ?? (hash ? hash.slice(1) : null);
    if (targetId) {
      const frame = requestAnimationFrame(() => {
        const el = document.getElementById(targetId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        else window.scrollTo({ top: 0, behavior: 'instant' });
      });
      return () => cancelAnimationFrame(frame);
    }

    if (pathChanged) window.scrollTo({ top: 0, behavior: 'instant' });
    return undefined;
  }, [pathname, hash, key, state]);

  return null;
}
