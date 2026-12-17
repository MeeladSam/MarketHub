// src/services/access/accessMockDb.js
import { merchants as seedMerchants } from '../../data/merchants.js';
import { storeAccess as seedAccess } from '../../data/storeAccess.js';
import { stores } from '../../data/stores.js';

/**
 * In-memory stand-in for the database. ONLY accessService.js should import this file.
 * Delete it when the real API is connected.
 *
 * MOCK_ADMIN stands in for the authenticated admin. In production the backend
 * derives this identity from the session or token; the browser never sends it.
 */
export const MOCK_ADMIN = Object.freeze({ id: 'admin-1', name: 'Dana Whitfield' });

const clone = (value) => JSON.parse(JSON.stringify(value));

let merchantRows = clone(seedMerchants);
let accessRows = clone(seedAccess);
let sequence = accessRows.length;

export const mockDb = {
  merchants: () => merchantRows,
  stores: () => stores,
  access: () => accessRows,

  findMerchant: (id) => merchantRows.find((m) => m.id === id),
  findStore: (id) => stores.find((s) => s.id === id),
  findAccess: (id) => accessRows.find((a) => a.id === id),

  insertAccess(record) {
    accessRows = [...accessRows, record];
    return record;
  },

  updateAccess(id, patch) {
    let updated = null;
    accessRows = accessRows.map((row) => {
      if (row.id !== id) return row;
      updated = { ...row, ...patch };
      return updated;
    });
    return updated;
  },

  nextAccessId() {
    sequence += 1;
    return `a${sequence}`;
  },

  reset() {
    merchantRows = clone(seedMerchants);
    accessRows = clone(seedAccess);
    sequence = accessRows.length;
  },
};