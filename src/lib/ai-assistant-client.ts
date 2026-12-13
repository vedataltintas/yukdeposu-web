import { apiFetch } from '@/lib/api';
import { getFirebaseAuthOrNull } from '@/lib/firebase';
import { loadReverseAuctionState } from '@/lib/reverse-auction-store';
import {
  extractTurkishCity,
  inferIsOfficialLoad,
  matchReturnLoads,
  type AssistantLoadCandidate,
  type CarrierAuthContext,
  type MatchedReturnLoad,
} from '@/lib/return-load-matcher';
import type { DbUserProfile } from '@/hooks/useAuth';

export interface AssistantChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AssistantQuickLoadDraft {
  title: string;
  pickupAddress: string;
  deliveryAddress: string;
  cargoType: string;
  weightKg: number | null;
  vehicleType: string;
  isOfficial: boolean;
  description: string;
}

export interface AssistantApiResponse {
  reply: string;
  matchedLoads: MatchedReturnLoad[];
  matchType: 'exact' | 'corridor_alternative' | 'none' | null;
  searchCriteria: {
    originCity: string | null;
    destinationCity: string | null;
    vehicleType: string | null;
  } | null;
  offerAlertSubscription: boolean;
  quickLoadDraft: AssistantQuickLoadDraft | null;
  model?: string;
}

export interface ReturnLoadAlertSubscription {
  id: string;
  originCity: string | null;
  destinationCity: string | null;
  vehicleType: string | null;
  createdAt: string;
}

export interface ProactiveReturnLoadBannerData {
  loadId: string;
  city: string;
  count: number;
  triggerType: 'delivered' | 'arriving';
  matchedLoads: MatchedReturnLoad[];
}

const ALERT_STORAGE_KEY = 'yukdeposu_return_load_alerts_v1';

interface RawLoadDto {
  id: string;
  requestCode?: string | null;
  title?: string;
  pickupAddress?: string;
  deliveryAddress?: string;
  vehicleType?: string;
  weightKg?: number | null;
  cargoType?: string | null;
  status?: string;
  isOfficial?: boolean | null;
  paymentMethod?: string | null;
  paymentTerm?: string | null;
  auctionEndsAt?: string | null;
  lowestOffer?: number | null;
  offerCount?: number | null;
  targetDate?: string | null;
  assignedCarrierId?: string | null;
  assignedDriverUserId?: string | null;
  assignedDriverEmail?: string | null;
  deliveredAt?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
}

export async function collectLiveOpenLoads(isSignedIn: boolean): Promise<AssistantLoadCandidate[]> {
  const byId = new Map<string, AssistantLoadCandidate>();

  if (isSignedIn) {
    try {
      const firestoreLoads = await apiFetch<RawLoadDto[]>('/api/loads?scope=open');
      if (Array.isArray(firestoreLoads)) {
        for (const l of firestoreLoads) {
          if (!l?.id || l.status !== 'open') continue;
          byId.set(l.id, {
            id: l.id,
            requestCode: l.requestCode ?? null,
            title: l.title || 'Aktif Yük İlanı',
            pickupAddress: l.pickupAddress || '',
            deliveryAddress: l.deliveryAddress || '',
            vehicleType: l.vehicleType || 'hepsi',
            weightKg: typeof l.weightKg === 'number' ? l.weightKg : null,
            cargoType: l.cargoType ?? null,
            status: 'open',
            isOfficial: typeof l.isOfficial === 'boolean' ? l.isOfficial : null,
            paymentMethod: l.paymentMethod ?? null,
            paymentTerm: l.paymentTerm ?? null,
            auctionEndsAt: l.auctionEndsAt ?? null,
            lowestOffer: typeof l.lowestOffer === 'number' ? l.lowestOffer : null,
            offerCount: typeof l.offerCount === 'number' ? l.offerCount : 0,
            targetDate: l.targetDate ?? null,
            source: 'firestore',
          });
        }
      }
    } catch {
      // Fall through to reverse auction store loads
    }
  }

  // Merge active open loads from Reverse Auction module so users always see live auctions too
  try {
    const auctionState = loadReverseAuctionState();
    for (const l of auctionState.loads) {
      if (l.status !== 'open' || byId.has(l.id)) continue;
      const loadBids = auctionState.bids.filter((b) => b.load_id === l.id);
      const lowest =
        loadBids.length > 0 ? Math.min(...loadBids.map((b) => b.amount)) : null;
      byId.set(l.id, {
        id: l.id,
        requestCode: l.request_code,
        title: `${l.origin} → ${l.destination} · ${l.cargo_type}`,
        pickupAddress: l.origin,
        deliveryAddress: l.destination,
        vehicleType: l.vehicle_type,
        weightKg: l.weight,
        cargoType: l.cargo_type,
        status: 'open',
        isOfficial: inferIsOfficialLoad({
          isOfficial: null,
          paymentTerm: l.payment_term ?? null,
          weightKg: l.weight,
          vehicleType: l.vehicle_type,
          title: `${l.cargo_type} ${l.cargo_info}`,
        }),
        paymentMethod: l.payment_method ?? null,
        paymentTerm: l.payment_term ?? null,
        auctionEndsAt: null,
        lowestOffer: lowest,
        offerCount: loadBids.length,
        targetDate: l.target_date,
        source: 'auction',
      });
    }
  } catch {
    // Ignore local auction parse errors
  }

  return Array.from(byId.values()).slice(0, 80);
}

export async function sendAssistantMessage(params: {
  message: string;
  history: AssistantChatHistoryTurn[];
  dbUser: DbUserProfile | null;
  isSignedIn: boolean;
}): Promise<AssistantApiResponse> {
  const [liveLoads, idToken] = await Promise.all([
    collectLiveOpenLoads(params.isSignedIn),
    (async () => {
      try {
        const auth = getFirebaseAuthOrNull();
        return auth?.currentUser ? await auth.currentUser.getIdToken() : null;
      } catch {
        return null;
      }
    })(),
  ]);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const res = await fetch('/api/ai-assistant', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      message: params.message,
      history: params.history.slice(-10),
      userContext: {
        role: params.dbUser?.role ?? 'guest',
        fullName: params.dbUser?.fullName ?? null,
        documentsVerified: Boolean(params.dbUser?.documentsVerified),
        srcApproved: Boolean(params.dbUser?.srcApproved),
        psikoteknikApproved: Boolean(params.dbUser?.psikoteknikApproved),
        ruhsatK1K2Approved: Boolean(params.dbUser?.ruhsatK1K2Approved),
        isCorporateVerified: Boolean(params.dbUser?.isCorporateVerified),
      },
      liveLoads,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<AssistantApiResponse> & {
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.error || 'Yükdeposu Asistanı yanıt verirken bir hata oluştu.');
  }

  return {
    reply: data.reply || 'Size nasıl yardımcı olabilirim?',
    matchedLoads: Array.isArray(data.matchedLoads) ? data.matchedLoads : [],
    matchType: data.matchType ?? null,
    searchCriteria: data.searchCriteria ?? null,
    offerAlertSubscription: Boolean(data.offerAlertSubscription),
    quickLoadDraft: data.quickLoadDraft ?? null,
    model: data.model,
  };
}

export async function detectProactiveReturnLoads(
  dbUser: DbUserProfile | null
): Promise<ProactiveReturnLoadBannerData | null> {
  if (!dbUser) return null;
  const role = String(dbUser.role || '').toLowerCase();
  const isCarrierOrDriver =
    role === 'tasiyici' || role === 'company' || role === 'surucu' || role === 'driver';
  if (!isCarrierOrDriver) return null;

  const carrierContext: CarrierAuthContext = {
    role: dbUser.role,
    documentsVerified: Boolean(dbUser.documentsVerified),
    srcApproved: Boolean(dbUser.srcApproved),
    psikoteknikApproved: Boolean(dbUser.psikoteknikApproved),
    ruhsatK1K2Approved: Boolean(dbUser.ruhsatK1K2Approved),
    isCorporateVerified: Boolean(dbUser.isCorporateVerified),
  };

  try {
    const [allLoads, openLoads] = await Promise.all([
      apiFetch<RawLoadDto[]>('/api/loads?scope=all').catch(() => [] as RawLoadDto[]),
      collectLiveOpenLoads(true),
    ]);

    if (openLoads.length === 0) return null;

    const myEmail = (dbUser.email || '').toLowerCase();
    const myLoads = (Array.isArray(allLoads) ? allLoads : []).filter((l) => {
      const assignedToMe =
        l.assignedCarrierId === dbUser.uid ||
        l.assignedCarrierId === dbUser.id ||
        l.assignedDriverUserId === dbUser.uid ||
        (myEmail && l.assignedDriverEmail?.toLowerCase() === myEmail);
      return assignedToMe && (l.status === 'delivered' || l.status === 'in_transit');
    });

    // Prioritize delivered shipments first, then in_transit shipments approaching destination
    myLoads.sort((a, b) => {
      if (a.status === 'delivered' && b.status !== 'delivered') return -1;
      if (b.status === 'delivered' && a.status !== 'delivered') return 1;
      return String(b.deliveredAt || b.updatedAt || b.createdAt || '').localeCompare(
        String(a.deliveredAt || a.updatedAt || a.createdAt || '')
      );
    });

    for (const shipment of myLoads) {
      const destCity = extractTurkishCity(shipment.deliveryAddress);
      if (!destCity) continue;
      const result = matchReturnLoads(
        openLoads,
        { originCity: destCity, limit: 6 },
        carrierContext
      );
      if (result.matchedLoads.length > 0 && result.matchType === 'exact') {
        return {
          loadId: shipment.id,
          city: destCity,
          count: result.matchedLoads.length,
          triggerType: shipment.status === 'delivered' ? 'delivered' : 'arriving',
          matchedLoads: result.matchedLoads,
        };
      }
    }

    // Fallback check against reverse-auction completed/in-transit shipments
    const auctionState = loadReverseAuctionState();
    const auctionShipments = auctionState.loads.filter(
      (l) => l.status === 'completed' || l.status === 'in_transit'
    );
    for (const shipment of auctionShipments) {
      const destCity = extractTurkishCity(shipment.destination);
      if (!destCity) continue;
      const result = matchReturnLoads(
        openLoads,
        { originCity: destCity, limit: 6 },
        carrierContext
      );
      if (result.matchedLoads.length > 0 && result.matchType === 'exact') {
        return {
          loadId: shipment.id,
          city: destCity,
          count: result.matchedLoads.length,
          triggerType: shipment.status === 'completed' ? 'delivered' : 'arriving',
          matchedLoads: result.matchedLoads,
        };
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function getSavedReturnLoadAlerts(): ReturnLoadAlertSubscription[] {
  try {
    const raw = localStorage.getItem(ALERT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveReturnLoadAlert(criteria: {
  originCity?: string | null;
  destinationCity?: string | null;
  vehicleType?: string | null;
}): ReturnLoadAlertSubscription {
  const existing = getSavedReturnLoadAlerts();
  const next: ReturnLoadAlertSubscription = {
    id: `rla-${Date.now()}`,
    originCity: criteria.originCity ?? null,
    destinationCity: criteria.destinationCity ?? null,
    vehicleType: criteria.vehicleType ?? null,
    createdAt: new Date().toISOString(),
  };
  const updated = [next, ...existing].slice(0, 10);
  try {
    localStorage.setItem(ALERT_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore quota errors
  }
  return next;
}
