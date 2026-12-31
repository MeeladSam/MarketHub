/** Reads ?page= from the URL safely; anything invalid becomes page 1. */
export function parsePageParam(raw) {
  const n = Number.parseInt(raw ?? '', 10);
  return Number.isSafeInteger(n) && n >= 1 ? n : 1;
}
