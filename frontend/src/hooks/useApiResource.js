import { useEffect, useState } from 'react';

/**
 * Loads data with a loader(signal) function.
 * - Re-loads when `deps` change; in-flight requests are aborted.
 * - `data` is never the result of a different key unless keepPrevious is true
 *   (use that only for pagination of the same list).
 * - reload() retries after an error.
 */
export default function useApiResource(loader, deps = [], { keepPrevious = false } = {}) {
  const [reloadCount, setReloadCount] = useState(0);
  const key = JSON.stringify([...deps, reloadCount]);
  const [result, setResult] = useState({ key: null, data: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    loader(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key, data, error: null });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ key, data: null, error });
      });
    return () => controller.abort();
    // The loader closes over the values listed in `deps`; `key` captures them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const settled = result.key === key;
  return {
    data: settled || keepPrevious ? result.data : null,
    error: settled ? result.error : null,
    loading: !settled,
    reload: () => setReloadCount((count) => count + 1),
  };
}
