const dateFormatter = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });
const moneyFormatters = new Map();

export function formatDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : dateFormatter.format(date);
}

export function formatYear(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : String(date.getFullYear());
}

export const pluralize = (count, singular, plural = `${singular}s`) =>
  `${count} ${count === 1 ? singular : plural}`;

/**
 * Formats a money amount in the store's currency (ISO 4217 code from the API).
 * Returns '' for a missing amount so callers never print "NaN".
 */
export function formatMoney(amount, currency) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '';
  const code = typeof currency === 'string' && /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : 'USD';

  try {
    if (!moneyFormatters.has(code)) {
      moneyFormatters.set(code, new Intl.NumberFormat('en-US', { style: 'currency', currency: code }));
    }
    return moneyFormatters.get(code).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${code}`;
  }
}