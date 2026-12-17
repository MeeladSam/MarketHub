// src/data/storeAccess.js

/**
 * Explicit merchant-to-store assignments. A merchant has access to a store ONLY
 * while an assignment with status "active" exists for that exact (merchantId, storeId).
 * Revoked assignments are kept as history (audit trail).
 *
 * Shape: { id, merchantId, storeId, status, grantedAt, grantedBy, revokedAt, revokedBy }
 */
export const storeAccess = [
  { id: 'a1', merchantId: 'm1', storeId: 's1', status: 'active', grantedAt: '2025-02-12T10:00:00Z', grantedBy: 'Dana Whitfield', revokedAt: null, revokedBy: null },
  { id: 'a2', merchantId: 'm2', storeId: 's3', status: 'active', grantedAt: '2025-03-03T09:20:00Z', grantedBy: 'Dana Whitfield', revokedAt: null, revokedBy: null },
  { id: 'a3', merchantId: 'm3', storeId: 's2', status: 'active', grantedAt: '2025-01-21T15:30:00Z', grantedBy: 'Marco Silva', revokedAt: null, revokedBy: null },
  { id: 'a4', merchantId: 'm4', storeId: 's4', status: 'active', grantedAt: '2025-04-18T07:45:00Z', grantedBy: 'Dana Whitfield', revokedAt: null, revokedBy: null },
  { id: 'a5', merchantId: 'm5', storeId: 's6', status: 'active', grantedAt: '2025-05-07T12:00:00Z', grantedBy: 'Marco Silva', revokedAt: null, revokedBy: null },
  { id: 'a6', merchantId: 'm6', storeId: 's5', status: 'active', grantedAt: '2025-03-01T10:10:00Z', grantedBy: 'Dana Whitfield', revokedAt: null, revokedBy: null },
  { id: 'a7', merchantId: 'm7', storeId: 's1', status: 'active', grantedAt: '2025-07-10T09:30:00Z', grantedBy: 'Marco Silva', revokedAt: null, revokedBy: null },
  { id: 'a8', merchantId: 'm7', storeId: 's3', status: 'active', grantedAt: '2025-07-10T09:32:00Z', grantedBy: 'Marco Silva', revokedAt: null, revokedBy: null },
  { id: 'a9', merchantId: 'm7', storeId: 's6', status: 'active', grantedAt: '2025-09-15T14:00:00Z', grantedBy: 'Dana Whitfield', revokedAt: null, revokedBy: null },
  { id: 'a10', merchantId: 'm8', storeId: 's5', status: 'revoked', grantedAt: '2025-06-03T08:00:00Z', grantedBy: 'Dana Whitfield', revokedAt: '2026-08-19T16:20:00Z', revokedBy: 'Dana Whitfield' },
  { id: 'a11', merchantId: 'm3', storeId: 's4', status: 'revoked', grantedAt: '2025-08-12T11:00:00Z', grantedBy: 'Marco Silva', revokedAt: '2026-04-02T10:05:00Z', revokedBy: 'Marco Silva' },
];