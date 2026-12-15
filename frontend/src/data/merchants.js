// src/data/merchants.js
import { img } from '../utils/data.js';

/**
 * Merchant ACCOUNTS only. Which stores a merchant can manage is NOT stored here;
 * it lives in storeAccess.js as explicit assignment records.
 * `status` is the account status (a suspended merchant cannot be granted new access).
 */
export const merchants = [
  {
    id: 'm1',
    name: 'Elena Marsh',
    email: 'elena@urbanthread.example',
    company: 'Urban Thread LLC',
    status: 'active',
    joinedAt: '2025-02-11T09:30:00Z',
    avatar: img('merchant-elena', 160, 160),
  },
  {
    id: 'm2',
    name: 'Marcus Lindqvist',
    email: 'marcus@nestandoak.example',
    company: 'Nest & Oak ApS',
    status: 'active',
    joinedAt: '2025-03-02T14:05:00Z',
    avatar: img('merchant-marcus', 160, 160),
  },
  {
    id: 'm3',
    name: 'Daniel Ortiz',
    email: 'daniel@voltix.example',
    company: 'Voltix Holdings',
    status: 'active',
    joinedAt: '2025-01-20T08:15:00Z',
    avatar: img('merchant-daniel', 160, 160),
  },
  {
    id: 'm4',
    name: 'Ji-woo Han',
    email: 'jiwoo@glowbotanics.example',
    company: 'Glow Botanics Co.',
    status: 'active',
    joinedAt: '2025-04-17T03:40:00Z',
    avatar: img('merchant-jiwoo', 160, 160),
  },
  {
    id: 'm5',
    name: 'Tomás Ferreira',
    email: 'tomas@paperandink.example',
    company: 'Paper & Ink Lda',
    status: 'active',
    joinedAt: '2025-05-06T11:20:00Z',
    avatar: img('merchant-tomas', 160, 160),
  },
  {
    id: 'm6',
    name: 'Rachel Okafor',
    email: 'rachel@summitgear.example',
    company: 'Summit Gear Co.',
    status: 'active',
    joinedAt: '2025-02-28T16:45:00Z',
    avatar: img('merchant-rachel', 160, 160),
  },
  {
    id: 'm7',
    name: 'Sofia Bianchi',
    email: 'sofia@brightops.example',
    company: 'Bright Ops Agency',
    status: 'active',
    joinedAt: '2025-07-09T10:00:00Z',
    avatar: img('merchant-sofia', 160, 160),
  },
  {
    id: 'm8',
    name: 'Noah Bergström',
    email: 'noah.b@freelance.example',
    company: 'Freelance',
    status: 'suspended',
    joinedAt: '2025-06-01T13:10:00Z',
    avatar: img('merchant-noah', 160, 160),
  },
  {
    id: 'm9',
    name: 'Amara Nwosu',
    email: 'amara@independent.example',
    company: 'Independent',
    status: 'active',
    joinedAt: '2026-11-02T09:00:00Z',
    avatar: img('merchant-amara', 160, 160),
  },
];