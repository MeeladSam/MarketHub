// src/services/access/accessService.js
import { mockDb, MOCK_ADMIN } from './accessMockDb.js';
import { ACCESS_ERROR, ACCESS_STATUS, AccessError, MERCHANT_STATUS } from './accessTypes.js';

/**
 * Store access management API. Components and hooks call ONLY these functions.
 *
 * SECURITY MODEL (read before wiring a backend)
 * - Permissions are separate from authentication. Logging in proves who someone is;
 *   a merchant may manage a store ONLY if an "active" assignment record exists for that
 *   exact (merchantId, storeId). Nothing is implicit and nothing is inherited.
 * - Nothing in this file or in the UI is a security boundary. The backend must
 *   (1) authenticate the caller, (2) check the caller is a platform admin for every
 *   function below, (3) re-check the merchant's active assignment on every merchant
 *   request, and (4) enforce uniqueness in the database, for example a unique index on
 *   (merchant_id, store_id) WHERE status = 'active'.
 * - These functions take no "acting admin" argument on purpose. The backend reads it from
 *   the session. (The mock uses MOCK_ADMIN.)
 *
 * FUTURE ENDPOINTS
 *   getStoreAccess      GET  /api/admin/store-access?storeId=
 *   getMerchantAccess   GET  /api/admin/merchant-access?merchantId=
 *   grantStoreAccess    POST /api/admin/store-access               { merchantId, storeId }
 *   revokeStoreAccess   POST /api/admin/store-access/:id/revoke
 * Replace the bodies below with fetch calls and map HTTP errors to AccessError codes.
 */

const LATENCY_MS = 200;
const wait = (ms = LATENCY_MS) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---------- Response shapers (never leak raw rows) ---------- */

const toMerchant = (m) => ({
  id: m.id,
  name: m.name,
  email: m.email,
  company: m.company,
  status: m.status,
  joinedAt: m.joinedAt,
  avatar: m.avatar,
});

const toStore = (s) => ({
  id: s.id,
  slug: s.slug,
  name: s.name,
  category: s.category,
  location: s.location,
  logo: s.logo,
  status: s.status,
});

const toGrant = (a) => ({
  id: a.id,
  merchantId: a.merchantId,
  storeId: a.storeId,
  status: a.status,
  grantedAt: a.grantedAt,
  grantedBy: a.grantedBy,
  revokedAt: a.revokedAt,
  revokedBy: a.revokedBy,
});

/** Active first, then newest grant first. */
const byStatusThenDate = (a, b) => {
  if (a.status !== b.status) return a.status === ACCESS_STATUS.ACTIVE ? -1 : 1;
  return new Date(b.grantedAt) - new Date(a.grantedAt);
};

function requireId(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new AccessError(ACCESS_ERROR.INVALID_REQUEST, `${field} is required.`);
  }
  return value.trim();
}

/* ---------- Read ---------- */

/**
 * Every store with the merchants assigned to it (active and revoked).
 * Pass { storeId } for a single store.
 * Returns: [{ store, grants: [{ ...grant, merchant }] }]
 */
export async function getStoreAccess({ storeId } = {}) {
  await wait();

  const allStores = mockDb.stores();
  const selected = storeId ? allStores.filter((s) => s.id === storeId) : allStores;
  if (storeId && selected.length === 0) {
    throw new AccessError(ACCESS_ERROR.STORE_NOT_FOUND, 'That store does not exist.');
  }

  const rows = mockDb.access();
  return selected.map((store) => ({
    store: toStore(store),
    grants: rows
      .filter((a) => a.storeId === store.id)
      .flatMap((a) => {
        const merchant = mockDb.findMerchant(a.merchantId);
        return merchant ? [{ ...toGrant(a), merchant: toMerchant(merchant) }] : [];
      })
      .sort(byStatusThenDate),
  }));
}

/**
 * Every merchant with the stores they can (or could) access.
 * Pass { merchantId } for a single merchant.
 * Returns: [{ merchant, grants: [{ ...grant, store }] }]
 */
export async function getMerchantAccess({ merchantId } = {}) {
  await wait();

  const allMerchants = mockDb.merchants();
  const selected = merchantId ? allMerchants.filter((m) => m.id === merchantId) : allMerchants;
  if (merchantId && selected.length === 0) {
    throw new AccessError(ACCESS_ERROR.MERCHANT_NOT_FOUND, 'That merchant does not exist.');
  }

  const rows = mockDb.access();
  return selected
    .map((merchant) => ({
      merchant: toMerchant(merchant),
      grants: rows
        .filter((a) => a.merchantId === merchant.id)
        .flatMap((a) => {
          const store = mockDb.findStore(a.storeId);
          return store ? [{ ...toGrant(a), store: toStore(store) }] : [];
        })
        .sort(byStatusThenDate),
    }))
    .sort((a, b) => a.merchant.name.localeCompare(b.merchant.name));
}

/* ---------- Write ---------- */

/**
 * Grants one merchant access to ONE store.
 * Rejects when the merchant or store is unknown, the merchant account is suspended,
 * or an active assignment for the same pair already exists.
 * A previously revoked pair can be granted again, which creates a new assignment record.
 */
export async function grantStoreAccess({ merchantId, storeId } = {}) {
  await wait();

  const mId = requireId(merchantId, 'merchantId');
  const sId = requireId(storeId, 'storeId');

  // Everything below runs synchronously, so check-then-insert is atomic here.
  // A real backend needs the unique partial index described at the top of this file.
  const merchant = mockDb.findMerchant(mId);
  if (!merchant) throw new AccessError(ACCESS_ERROR.MERCHANT_NOT_FOUND, 'That merchant does not exist.');

  const store = mockDb.findStore(sId);
  if (!store) throw new AccessError(ACCESS_ERROR.STORE_NOT_FOUND, 'That store does not exist.');

  if (merchant.status === MERCHANT_STATUS.SUSPENDED) {
    throw new AccessError(
      ACCESS_ERROR.MERCHANT_SUSPENDED,
      `${merchant.name}’s account is suspended, so they can’t be granted new store access.`
    );
  }

  const duplicate = mockDb
    .access()
    .some((a) => a.merchantId === mId && a.storeId === sId && a.status === ACCESS_STATUS.ACTIVE);
  if (duplicate) {
    throw new AccessError(
      ACCESS_ERROR.DUPLICATE_ASSIGNMENT,
      `${merchant.name} already has access to ${store.name}.`
    );
  }

  const record = mockDb.insertAccess({
    id: mockDb.nextAccessId(),
    merchantId: mId,
    storeId: sId,
    status: ACCESS_STATUS.ACTIVE,
    grantedAt: new Date().toISOString(),
    grantedBy: MOCK_ADMIN.name,
    revokedAt: null,
    revokedBy: null,
  });

  return { grant: toGrant(record), merchant: toMerchant(merchant), store: toStore(store) };
}

/**
 * Revokes one assignment by id. The record is kept (status "revoked") as history.
 * Other assignments of the same merchant are never touched.
 */
export async function revokeStoreAccess({ assignmentId } = {}) {
  await wait();

  const id = requireId(assignmentId, 'assignmentId');
  const record = mockDb.findAccess(id);
  const merchant = record && mockDb.findMerchant(record.merchantId);
  const store = record && mockDb.findStore(record.storeId);

  if (!record || !merchant || !store) {
    throw new AccessError(ACCESS_ERROR.ASSIGNMENT_NOT_FOUND, 'That access assignment no longer exists.');
  }
  if (record.status === ACCESS_STATUS.REVOKED) {
    throw new AccessError(
      ACCESS_ERROR.ALREADY_REVOKED,
      `${merchant.name}’s access to ${store.name} was already revoked.`
    );
  }

  const updated = mockDb.updateAccess(id, {
    status: ACCESS_STATUS.REVOKED,
    revokedAt: new Date().toISOString(),
    revokedBy: MOCK_ADMIN.name,
  });

  return { grant: toGrant(updated), merchant: toMerchant(merchant), store: toStore(store) };
}