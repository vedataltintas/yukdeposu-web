export type EntityCodePrefix = 'DRV' | 'VEH' | 'TLP' | 'TRP' | 'ASN' | 'STL';
export type VehicleStatus = 'boşta' | 'seferde';
export type AssignmentBridgeStatus = 'bekliyor' | 'aktif' | 'tamamlandı';
export type TripStatus = 'bekliyor' | 'aktif' | 'tamamlandı' | 'iptal';
export type CanonicalMarketplaceRole = 'customer' | 'driver' | 'company' | 'admin';

export function isCustomerRole(role?: string | null): boolean {
  return role === 'musteri' || role === 'customer';
}

export function isCompanyRole(role?: string | null): boolean {
  return role === 'tasiyici' || role === 'company';
}

export function isDriverRole(role?: string | null): boolean {
  return role === 'surucu' || role === 'driver';
}

export function isCompanyDriverProfile(profile?: {
  role?: string | null;
  companyId?: string | null;
  linkedDriverId?: string | null;
} | null): boolean {
  if (!profile || !isDriverRole(profile.role)) return false;
  return Boolean(profile.companyId?.trim() || profile.linkedDriverId?.trim());
}

export function isIndependentDriverProfile(profile?: {
  role?: string | null;
  companyId?: string | null;
  linkedDriverId?: string | null;
} | null): boolean {
  if (!profile || !isDriverRole(profile.role)) return false;
  return !isCompanyDriverProfile(profile);
}

export function canPlaceBidProfile(profile?: {
  role?: string | null;
  companyId?: string | null;
  linkedDriverId?: string | null;
} | null): boolean {
  if (!profile) return false;
  if (profile.role === 'admin' || isCompanyRole(profile.role)) return true;
  return isIndependentDriverProfile(profile);
}

export function toCanonicalRole(role?: string | null): CanonicalMarketplaceRole {
  if (role === 'admin') return 'admin';
  if (isCompanyRole(role)) return 'company';
  if (isDriverRole(role)) return 'driver';
  return 'customer';
}

export interface RankableBid {
  id: string;
  amount: number;
  convertedAmount?: number | null;
  createdAt: string;
  status?: string;
}

/**
 * Reverse Auction Ranking Algorithm (Lowest Bid = 1st Place).
 * Sorts by normalized convertedAmount (fallback: amount) ASC, breaking ties by createdAt ASC.
 */
export function sortBidsReverseAuction<T extends RankableBid>(bids: T[]): T[] {
  return [...bids].sort((a, b) => {
    const aNorm =
      typeof a.convertedAmount === 'number' && Number.isFinite(a.convertedAmount) && a.convertedAmount > 0
        ? a.convertedAmount
        : Number(a.amount);
    const bNorm =
      typeof b.convertedAmount === 'number' && Number.isFinite(b.convertedAmount) && b.convertedAmount > 0
        ? b.convertedAmount
        : Number(b.amount);
    const diff = aNorm - bNorm;
    if (diff !== 0) return diff;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

export function computeBidRankMap<T extends RankableBid>(
  bids: T[]
): Map<string, { rank: number; totalActive: number; leaderAmount: number | null }> {
  const active = sortBidsReverseAuction(
    bids.filter((b) => !b.status || b.status === 'pending' || b.status === 'accepted')
  );
  const leaderAmount =
    active.length > 0
      ? typeof active[0].convertedAmount === 'number' &&
        Number.isFinite(active[0].convertedAmount) &&
        active[0].convertedAmount > 0
        ? active[0].convertedAmount
        : active[0].amount
      : null;
  const map = new Map<string, { rank: number; totalActive: number; leaderAmount: number | null }>();
  active.forEach((b, idx) => {
    map.set(b.id, { rank: idx + 1, totalActive: active.length, leaderAmount });
  });
  return map;
}

/**
 * Dynamic rank badge styling:
 * 1. Sıra = yeşil (emerald)
 * 2. ve 3. sıra = sarı (amber)
 * Diğerleri = gri (muted)
 */
export function getRankBadgeClasses(rank: number): string {
  if (rank === 1) {
    return 'border-emerald-500/35 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300';
  }
  if (rank === 2 || rank === 3) {
    return 'border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300';
  }
  return 'border-border bg-muted text-muted-foreground';
}

export function getLiveRankMessage(
  rank: number | null,
  totalBids: number,
  myAmount: number | null,
  leaderAmount: number | null,
  lang: 'tr' | 'en' = 'tr'
): string {
  if (!rank || totalBids === 0) {
    return lang === 'en' ? 'No active bid yet.' : 'Henüz aktif teklifiniz bulunmuyor.';
  }
  if (rank === 1) {
    return lang === 'en'
      ? `You are currently #1 out of ${totalBids} bids — Best price!`
      : `Şu an 1. sıradasınız (${totalBids} teklif içinde) — En iyi teklif sizde!`;
  }
  const hasStrictlyLower =
    leaderAmount !== null && myAmount !== null && leaderAmount < myAmount;
  if (lang === 'en') {
    return hasStrictlyLower
      ? `You are currently #${rank} — The #1 bid is lower than yours.`
      : `You are currently #${rank} — Tied on price with an earlier bid.`;
  }
  return hasStrictlyLower
    ? `Şu an ${rank}. sıradasınız - 1. sıradaki teklif sizden daha düşük`
    : `Şu an ${rank}. sıradasınız - Aynı fiyatta daha erken verilen teklif önde`;
}

const DEVICE_STORAGE_KEY = 'yukdeposu_device_id';

/**
 * Normalizes Turkish and international phone numbers to E.164 format (e.g. +905551234567).
 * Returns null if the input does not contain enough digits to represent a valid phone number.
 */
export function normalizePhoneE164(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7) return null;

  // Turkish local formats: 5XXXXXXXXX (10 digits), 05XXXXXXXXX (11 digits), 905XXXXXXXXX (12 digits)
  if (!hasPlus) {
    if (digits.length === 10 && digits.startsWith('5')) {
      return `+90${digits}`;
    }
    if (digits.length === 11 && digits.startsWith('05')) {
      return `+90${digits.slice(1)}`;
    }
    if (digits.length === 12 && digits.startsWith('90')) {
      return `+${digits}`;
    }
    if (digits.length === 14 && digits.startsWith('0090')) {
      return `+${digits.slice(2)}`;
    }
    if (digits.startsWith('00') && digits.length >= 10) {
      return `+${digits.slice(2)}`;
    }
    // Default fallback for Turkish 10-digit landline/mobile
    if (digits.length === 10) {
      return `+90${digits}`;
    }
    return `+${digits}`;
  }

  return `+${digits}`;
}

/**
 * Generates a short, human-readable entity identifier such as:
 * DRV-8F3A21 (Driver_ID), VEH-4C9B12 (Vehicle_ID), TLP-7D1E45 (Talep ID),
 * TRP-2A6C90 (Trip_ID), ASN-5B1E34 (Assignment_ID).
 */
export function generateEntityCode(prefix: EntityCodePrefix, seedId?: string | null): string {
  const cleanSeed = (seedId || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();

  if (cleanSeed.length >= 6) {
    // Mix prefix and trailing/leading chars from the document ID so it stays deterministic per record
    const token = (cleanSeed.slice(0, 3) + cleanSeed.slice(-3)).slice(0, 6);
    return `${prefix}-${token}`;
  }

  const randomToken = Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X');
  return `${prefix}-${randomToken}`;
}

/**
 * Resolves a stored entity code or deterministically derives one from a record ID so legacy records also display clean IDs.
 */
export function resolveEntityCode(
  stored: unknown,
  prefix: EntityCodePrefix,
  fallbackId?: string | null
): string {
  if (typeof stored === 'string' && stored.trim().length > 0) {
    return stored.trim();
  }
  return generateEntityCode(prefix, fallbackId);
}

/**
 * Maps legacy or Turkish assignment status values into the bridge-table status enum:
 * 'bekliyor' | 'aktif' | 'tamamlandı'.
 */
export function toAssignmentBridgeStatus(raw?: string | null): AssignmentBridgeStatus {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'tamamlandı' || val === 'tamamlandi' || val === 'completed') {
    return 'tamamlandı';
  }
  if (val === 'aktif' || val === 'in_transit' || val === 'accepted') {
    return 'aktif';
  }
  return 'bekliyor';
}

/**
 * Maps vehicle status into the canonical enum: 'boşta' | 'seferde'.
 */
export function toVehicleStatus(raw?: string | null, fallbackOnRoad = false): VehicleStatus {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'seferde' || val === 'in_transit' || val === 'active') return 'seferde';
  if (val === 'boşta' || val === 'bosta' || val === 'idle') return 'boşta';
  return fallbackOnRoad ? 'seferde' : 'boşta';
}

/**
 * Builds a concise cargo_details string for the trips table from load request fields.
 */
export function buildCargoDetails(params: {
  requestCode?: string | null;
  title?: string | null;
  vehicleType?: string | null;
  weightKg?: number | null;
  description?: string | null;
}): string {
  const parts: string[] = [];
  if (params.requestCode) parts.push(`Talep ID: ${params.requestCode}`);
  if (params.title) parts.push(String(params.title).trim());
  if (params.vehicleType) parts.push(`Araç Tipi: ${params.vehicleType}`);
  if (typeof params.weightKg === 'number' && params.weightKg > 0) {
    parts.push(`${params.weightKg} kg`);
  }
  if (params.description && String(params.description).trim()) {
    parts.push(String(params.description).trim());
  }
  return (parts.join(' · ') || 'Yük Sevkiyatı').slice(0, 2000);
}

/**
 * Returns a stable device identifier for the current browser / mobile web client.
 * Used when a driver logs in with their phone number to pair their device to their Driver_ID.
 */
export function getOrCreateClientDeviceId(): string {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 'DEV-WEB-SERVER';
  }
  try {
    const existing = window.localStorage.getItem(DEVICE_STORAGE_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.toUpperCase().slice(0, 12);
    const created = `DEV-${randomPart}`;
    window.localStorage.setItem(DEVICE_STORAGE_KEY, created);
    return created;
  } catch {
    return 'DEV-MOBILE-CLIENT';
  }
}
