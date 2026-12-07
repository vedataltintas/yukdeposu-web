import { sortBidsReverseAuction } from '@/lib/identifiers';

export type MarketplaceRole = 'customer' | 'driver' | 'company';
export type LoadStatus = 'open' | 'assigned' | 'in_transit' | 'completed';
export type BidStatus = 'pending' | 'accepted' | 'rejected';

export interface AuctionUser {
  id: string;
  name: string;
  role: MarketplaceRole;
  company_id: string | null;
  rating: number;
  phone: string;
  city: string;
  vehicleSummary?: string;
}

export interface AuctionVehicle {
  id: string;
  company_id: string;
  plate_number: string;
  vehicle_type: string;
  model: string;
  assigned_driver_id: string | null;
  status: 'boşta' | 'seferde';
}

export interface AuctionLoad {
  id: string;
  request_code: string;
  customer_id: string;
  origin: string;
  destination: string;
  cargo_info: string;
  cargo_type: string;
  weight: number;
  vehicle_type: string;
  target_date: string;
  status: LoadStatus;
  accepted_bid_id: string | null;
  assigned_vehicle_id: string | null;
  assigned_driver_id: string | null;
  driver_notified_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface AuctionBid {
  id: string;
  load_id: string;
  bidder_id: string;
  bidder_role: 'driver' | 'company';
  amount: number;
  estimated_delivery: string;
  vehicle_info: string;
  note: string;
  status: BidStatus;
  created_at: string;
  updated_at: string;
}

export interface DriverAlert {
  id: string;
  driver_id: string;
  load_id: string;
  title: string;
  body: string;
  created_at: string;
  read: boolean;
}

export interface ReverseAuctionState {
  activeUserId: string;
  users: AuctionUser[];
  vehicles: AuctionVehicle[];
  loads: AuctionLoad[];
  bids: AuctionBid[];
  alerts: DriverAlert[];
}

const STORAGE_KEY = 'yukdeposu_reverse_auction_state_v1';

export function createInitialReverseAuctionState(): ReverseAuctionState {
  const users: AuctionUser[] = [
    {
      id: 'usr-cust-1',
      name: 'Anadolu Gıda Sanayi A.Ş.',
      role: 'customer',
      company_id: null,
      rating: 4.9,
      phone: '+90 532 410 20 10',
      city: 'İstanbul',
    },
    {
      id: 'usr-cust-2',
      name: 'Ege Makina İmalat Ltd.',
      role: 'customer',
      company_id: null,
      rating: 4.8,
      phone: '+90 533 612 45 90',
      city: 'İzmir',
    },
    {
      id: 'usr-drv-ind-1',
      name: 'Murat Demir (Bireysel)',
      role: 'driver',
      company_id: null,
      rating: 4.8,
      phone: '+90 542 331 18 44',
      city: 'Kocaeli',
      vehicleSummary: '41 MRD 782 · 13.60 Tenteli Tır',
    },
    {
      id: 'usr-drv-ind-2',
      name: 'Hasan Kaya (Bireysel)',
      role: 'driver',
      company_id: null,
      rating: 4.6,
      phone: '+90 535 719 88 12',
      city: 'Bursa',
      vehicleSummary: '16 HKY 409 · 10 Teker Kamyon',
    },
    {
      id: 'usr-comp-1',
      name: 'Marmara Ekspres Lojistik A.Ş.',
      role: 'company',
      company_id: null,
      rating: 4.9,
      phone: '+90 216 444 08 34',
      city: 'İstanbul',
    },
    {
      id: 'usr-comp-2',
      name: 'Toros Nakliyat & Filo Ltd.',
      role: 'company',
      company_id: null,
      rating: 4.7,
      phone: '+90 312 444 06 71',
      city: 'Ankara',
    },
    {
      id: 'usr-drv-emp-1',
      name: 'Kemal Arslan',
      role: 'driver',
      company_id: 'usr-comp-1',
      rating: 4.9,
      phone: '+90 536 810 44 21',
      city: 'İstanbul',
    },
    {
      id: 'usr-drv-emp-2',
      name: 'Emre Yıldız',
      role: 'driver',
      company_id: 'usr-comp-1',
      rating: 4.7,
      phone: '+90 537 920 11 63',
      city: 'İstanbul',
    },
    {
      id: 'usr-drv-emp-3',
      name: 'Serkan Çelik',
      role: 'driver',
      company_id: 'usr-comp-2',
      rating: 4.8,
      phone: '+90 538 405 77 19',
      city: 'Ankara',
    },
  ];

  const vehicles: AuctionVehicle[] = [
    {
      id: 'veh-1',
      company_id: 'usr-comp-1',
      plate_number: '34 MRM 104',
      vehicle_type: 'tir',
      model: 'Mercedes Actros 1848 · Tenteli Tır',
      assigned_driver_id: null,
      status: 'boşta',
    },
    {
      id: 'veh-2',
      company_id: 'usr-comp-1',
      plate_number: '34 MRM 285',
      vehicle_type: 'kamyon',
      model: 'Ford F-MAX · 10 Teker Kamyon',
      assigned_driver_id: null,
      status: 'boşta',
    },
    {
      id: 'veh-3',
      company_id: 'usr-comp-1',
      plate_number: '34 MRM 912',
      vehicle_type: 'kamyonet',
      model: 'Iveco Daily Frigo · Kamyonet',
      assigned_driver_id: 'usr-drv-emp-2',
      status: 'boşta',
    },
    {
      id: 'veh-4',
      company_id: 'usr-comp-2',
      plate_number: '06 TRS 551',
      vehicle_type: 'tir',
      model: 'Scania R450 · Tenteli Tır',
      assigned_driver_id: 'usr-drv-emp-3',
      status: 'boşta',
    },
  ];

  const loads: AuctionLoad[] = [
    {
      id: 'load-101',
      request_code: 'TLP-101A84',
      customer_id: 'usr-cust-1',
      origin: 'İstanbul · Tuzla Lojistik Merkezi',
      destination: 'Ankara · Kahramankazan OSB',
      cargo_info: '18 Palet Ambalajlı Kuru Gıda · Komple Araç',
      cargo_type: 'Kuru Gıda',
      weight: 14500,
      vehicle_type: 'tir',
      target_date: '2026-12-10',
      status: 'open',
      accepted_bid_id: null,
      assigned_vehicle_id: null,
      assigned_driver_id: null,
      driver_notified_at: null,
      started_at: null,
      completed_at: null,
      created_at: '2026-12-06T08:15:00.000Z',
    },
    {
      id: 'load-102',
      request_code: 'TLP-102B91',
      customer_id: 'usr-cust-2',
      origin: 'İzmir · Kemalpaşa OSB',
      destination: 'Bursa · Nilüfer Sanayi Bölgesi',
      cargo_info: '8 Palet CNC Yedek Parça · Forklift ile Yükleme',
      cargo_type: 'Makina / Sanayi',
      weight: 6200,
      vehicle_type: 'kamyon',
      target_date: '2026-12-09',
      status: 'open',
      accepted_bid_id: null,
      assigned_vehicle_id: null,
      assigned_driver_id: null,
      driver_notified_at: null,
      started_at: null,
      completed_at: null,
      created_at: '2026-12-06T09:00:00.000Z',
    },
    {
      id: 'load-103',
      request_code: 'TLP-103C42',
      customer_id: 'usr-cust-1',
      origin: 'Gebze · GOSB Depo 4',
      destination: 'Antalya · Döşemealtı Lojistik Parkı',
      cargo_info: '14 Palet İçecek & Paketli Ürün · Sigortalı Taşıma',
      cargo_type: 'Gıda & İçecek',
      weight: 12000,
      vehicle_type: 'tir',
      target_date: '2026-12-08',
      status: 'assigned',
      accepted_bid_id: 'bid-301',
      assigned_vehicle_id: null,
      assigned_driver_id: null,
      driver_notified_at: null,
      started_at: null,
      completed_at: null,
      created_at: '2026-12-05T14:20:00.000Z',
    },
  ];

  const bids: AuctionBid[] = [
    // Load 101: 4 competing bids showing 1st (green), 2nd & 3rd (yellow), 4th (gray)
    {
      id: 'bid-101',
      load_id: 'load-101',
      bidder_id: 'usr-comp-1',
      bidder_role: 'company',
      amount: 24500,
      estimated_delivery: '14 Saat',
      vehicle_info: '34 MRM 104 · Mercedes Actros Tenteli Tır',
      note: 'Tuzla depodan aynı gün yükleme, çift şoförlü hızlı teslimat.',
      status: 'pending',
      created_at: '2026-12-06T08:30:00.000Z',
      updated_at: '2026-12-06T08:30:00.000Z',
    },
    {
      id: 'bid-102',
      load_id: 'load-101',
      bidder_id: 'usr-drv-ind-1',
      bidder_role: 'driver',
      amount: 25800,
      estimated_delivery: '16 Saat',
      vehicle_info: '41 MRD 782 · 13.60 Tenteli Tır',
      note: 'Kocaeli çıkışlı aracım boş, 2 saat içinde yükleme noktasında olurum.',
      status: 'pending',
      created_at: '2026-12-06T08:42:00.000Z',
      updated_at: '2026-12-06T08:42:00.000Z',
    },
    {
      id: 'bid-103',
      load_id: 'load-101',
      bidder_id: 'usr-comp-2',
      bidder_role: 'company',
      amount: 25800,
      estimated_delivery: '18 Saat',
      vehicle_info: '06 TRS 551 · Scania R450 Tenteli Tır',
      note: 'Eşit fiyatta zaman damgası testi (daha geç verildiği için 3. sırada).',
      status: 'pending',
      created_at: '2026-12-06T09:05:00.000Z',
      updated_at: '2026-12-06T09:05:00.000Z',
    },
    {
      id: 'bid-104',
      load_id: 'load-101',
      bidder_id: 'usr-drv-ind-2',
      bidder_role: 'driver',
      amount: 27400,
      estimated_delivery: '20 Saat',
      vehicle_info: '16 HKY 409 · 10 Teker Kamyon',
      note: 'Tam sigortalı ve GPS takipli teslimat.',
      status: 'pending',
      created_at: '2026-12-06T09:18:00.000Z',
      updated_at: '2026-12-06T09:18:00.000Z',
    },
    // Load 102: 2 competing bids
    {
      id: 'bid-201',
      load_id: 'load-102',
      bidder_id: 'usr-drv-ind-2',
      bidder_role: 'driver',
      amount: 16200,
      estimated_delivery: '10 Saat',
      vehicle_info: '16 HKY 409 · 10 Teker Kamyon',
      note: 'Kemalpaşa-Bursa düzenli hattım, ertesi sabah teslim.',
      status: 'pending',
      created_at: '2026-12-06T09:30:00.000Z',
      updated_at: '2026-12-06T09:30:00.000Z',
    },
    {
      id: 'bid-202',
      load_id: 'load-102',
      bidder_id: 'usr-comp-1',
      bidder_role: 'company',
      amount: 17500,
      estimated_delivery: '9 Saat',
      vehicle_info: '34 MRM 285 · Ford F-MAX Kamyon',
      note: 'Ekspres taşıma ve yükleme desteği dahil.',
      status: 'pending',
      created_at: '2026-12-06T09:45:00.000Z',
      updated_at: '2026-12-06T09:45:00.000Z',
    },
    // Load 103: Already won by Marmara Ekspres Lojistik A.Ş., awaiting company vehicle+driver assignment!
    {
      id: 'bid-301',
      load_id: 'load-103',
      bidder_id: 'usr-comp-1',
      bidder_role: 'company',
      amount: 31900,
      estimated_delivery: '22 Saat',
      vehicle_info: 'Marmara Ekspres Filo · Tenteli Tır',
      note: 'Kazanılan ihale — araç ve sürücü ataması bekleniyor.',
      status: 'accepted',
      created_at: '2026-12-05T15:10:00.000Z',
      updated_at: '2026-12-05T16:00:00.000Z',
    },
    {
      id: 'bid-302',
      load_id: 'load-103',
      bidder_id: 'usr-drv-ind-1',
      bidder_role: 'driver',
      amount: 33400,
      estimated_delivery: '24 Saat',
      vehicle_info: '41 MRD 782 · 13.60 Tenteli Tır',
      note: 'Doğrudan sefer.',
      status: 'rejected',
      created_at: '2026-12-05T15:25:00.000Z',
      updated_at: '2026-12-05T16:00:00.000Z',
    },
  ];

  return {
    activeUserId: 'usr-cust-1',
    users,
    vehicles,
    loads,
    bids,
    alerts: [],
  };
}

export function loadReverseAuctionState(): ReverseAuctionState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialReverseAuctionState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialReverseAuctionState();
    const parsed = JSON.parse(raw) as ReverseAuctionState;
    if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.loads)) {
      return createInitialReverseAuctionState();
    }
    return parsed;
  } catch {
    return createInitialReverseAuctionState();
  }
}

export function saveReverseAuctionState(state: ReverseAuctionState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function resetReverseAuctionState(): ReverseAuctionState {
  const initial = createInitialReverseAuctionState();
  saveReverseAuctionState(initial);
  return initial;
}

export interface RankedAuctionBid extends AuctionBid {
  rank: number;
  isBestPrice: boolean;
}

export function getRankedBidsForLoad(bids: AuctionBid[], loadId: string): RankedAuctionBid[] {
  const forLoad = bids.filter((b) => b.load_id === loadId);
  const sorted = sortBidsReverseAuction(
    forLoad.map((b) => ({
      ...b,
      createdAt: b.created_at,
    }))
  );
  return sorted.map((b, idx) => ({
    id: b.id,
    load_id: b.load_id,
    bidder_id: b.bidder_id,
    bidder_role: b.bidder_role,
    amount: b.amount,
    estimated_delivery: b.estimated_delivery,
    vehicle_info: b.vehicle_info,
    note: b.note,
    status: b.status,
    created_at: b.created_at,
    updated_at: b.updated_at,
    rank: idx + 1,
    isBestPrice: idx === 0,
  }));
}

export function getBidderLiveStanding(
  bids: AuctionBid[],
  loadId: string,
  bidderId: string
): {
  myBid: RankedAuctionBid | null;
  rank: number | null;
  totalBids: number;
  leaderAmount: number | null;
} {
  const ranked = getRankedBidsForLoad(
    bids.filter((b) => b.status !== 'rejected'),
    loadId
  );
  const myBid = ranked.find((b) => b.bidder_id === bidderId) ?? null;
  return {
    myBid,
    rank: myBid ? myBid.rank : null,
    totalBids: ranked.length,
    leaderAmount: ranked.length > 0 ? ranked[0].amount : null,
  };
}

export function submitOrUpdateBid(
  state: ReverseAuctionState,
  params: {
    load_id: string;
    bidder_id: string;
    amount: number;
    estimated_delivery: string;
    note: string;
    vehicle_info?: string;
  }
): ReverseAuctionState {
  const bidder = state.users.find((u) => u.id === params.bidder_id);
  if (!bidder) throw new Error('Kullanıcı bulunamadı.');
  if (bidder.role === 'customer') throw new Error('Müşteri hesapları teklif veremez.');
  if (bidder.role === 'driver' && bidder.company_id) {
    throw new Error('Lojistik şirketine bağlı sürücüler ihale teklifi veremez.');
  }

  const load = state.loads.find((l) => l.id === params.load_id);
  if (!load || load.status !== 'open') {
    throw new Error('Bu ilan yeni tekliflere kapalı.');
  }
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new Error('Geçerli bir teklif tutarı girin.');
  }

  const now = new Date().toISOString();
  const existing = state.bids.find(
    (b) => b.load_id === params.load_id && b.bidder_id === params.bidder_id && b.status === 'pending'
  );

  let nextBids: AuctionBid[];
  if (existing) {
    nextBids = state.bids.map((b) =>
      b.id === existing.id
        ? {
            ...b,
            amount: Math.round(params.amount),
            estimated_delivery: params.estimated_delivery.trim() || b.estimated_delivery,
            note: params.note.trim() || b.note,
            vehicle_info: params.vehicle_info?.trim() || b.vehicle_info,
            updated_at: now,
          }
        : b
    );
  } else {
    const defaultVehicle =
      params.vehicle_info?.trim() ||
      bidder.vehicleSummary ||
      state.vehicles.find((v) => v.company_id === bidder.id)?.plate_number ||
      'Filo Aracı';
    const newBid: AuctionBid = {
      id: `bid-${Date.now().toString(36)}`,
      load_id: params.load_id,
      bidder_id: bidder.id,
      bidder_role: bidder.role === 'company' ? 'company' : 'driver',
      amount: Math.round(params.amount),
      estimated_delivery: params.estimated_delivery.trim() || '24 Saat',
      vehicle_info: defaultVehicle,
      note: params.note.trim(),
      status: 'pending',
      created_at: now,
      updated_at: now,
    };
    nextBids = [...state.bids, newBid];
  }

  return {
    ...state,
    bids: nextBids,
  };
}

export function acceptLoadBid(
  state: ReverseAuctionState,
  loadId: string,
  bidId: string
): ReverseAuctionState {
  const winningBid = state.bids.find((b) => b.id === bidId && b.load_id === loadId);
  if (!winningBid) throw new Error('Teklif bulunamadı.');
  const bidder = state.users.find((u) => u.id === winningBid.bidder_id);
  const now = new Date().toISOString();

  // If an independent driver won directly, auto-bind them as the driver so they can start transit
  const autoDriverId =
    bidder && bidder.role === 'driver' && !bidder.company_id ? bidder.id : null;

  const nextBids: AuctionBid[] = state.bids.map((b) => {
    if (b.load_id !== loadId) return b;
    if (b.id === bidId) return { ...b, status: 'accepted', updated_at: now };
    return { ...b, status: 'rejected', updated_at: now };
  });

  const nextLoads: AuctionLoad[] = state.loads.map((l) =>
    l.id === loadId
      ? {
          ...l,
          status: 'assigned',
          accepted_bid_id: bidId,
          assigned_driver_id: autoDriverId,
          driver_notified_at: autoDriverId ? now : null,
        }
      : l
  );

  const nextAlerts = autoDriverId
    ? [
        {
          id: `alrt-${Date.now().toString(36)}`,
          driver_id: autoDriverId,
          load_id: loadId,
          title: 'Teklifiniz Kabul Edildi!',
          body: 'Yeni seferiniz onaylandı. Görevi teslim alıp başlatabilirsiniz.',
          created_at: now,
          read: false,
        },
        ...state.alerts,
      ]
    : state.alerts;

  return {
    ...state,
    loads: nextLoads,
    bids: nextBids,
    alerts: nextAlerts,
  };
}

export function assignFleetToWonLoad(
  state: ReverseAuctionState,
  params: {
    load_id: string;
    vehicle_id: string;
    driver_id: string;
  }
): ReverseAuctionState {
  const load = state.loads.find((l) => l.id === params.load_id);
  const vehicle = state.vehicles.find((v) => v.id === params.vehicle_id);
  const driver = state.users.find((u) => u.id === params.driver_id);
  if (!load || !vehicle || !driver) {
    throw new Error('İlan, araç veya sürücü bilgisi eksik.');
  }
  const now = new Date().toISOString();

  const nextVehicles = state.vehicles.map((v) =>
    v.id === vehicle.id
      ? { ...v, assigned_driver_id: driver.id }
      : v
  );

  const nextLoads = state.loads.map((l) =>
    l.id === load.id
      ? {
          ...l,
          assigned_vehicle_id: vehicle.id,
          assigned_driver_id: driver.id,
          driver_notified_at: now,
        }
      : l
  );

  const nextAlert: DriverAlert = {
    id: `alrt-${Date.now().toString(36)}`,
    driver_id: driver.id,
    load_id: load.id,
    title: 'Yeni Atanan Sefer',
    body: `${vehicle.plate_number} plakalı araç ile ${load.origin} → ${load.destination} görevi size atandı.`,
    created_at: now,
    read: false,
  };

  return {
    ...state,
    vehicles: nextVehicles,
    loads: nextLoads,
    alerts: [nextAlert, ...state.alerts],
  };
}

export function driverStartShipment(
  state: ReverseAuctionState,
  loadId: string
): ReverseAuctionState {
  const load = state.loads.find((l) => l.id === loadId);
  if (!load) return state;
  const now = new Date().toISOString();

  return {
    ...state,
    loads: state.loads.map((l) =>
      l.id === loadId ? { ...l, status: 'in_transit', started_at: now } : l
    ),
    vehicles: state.vehicles.map((v) =>
      v.id === load.assigned_vehicle_id ? { ...v, status: 'seferde' } : v
    ),
    alerts: state.alerts.map((a) =>
      a.load_id === loadId ? { ...a, read: true } : a
    ),
  };
}

export function completeShipment(
  state: ReverseAuctionState,
  loadId: string
): ReverseAuctionState {
  const load = state.loads.find((l) => l.id === loadId);
  if (!load) return state;
  const now = new Date().toISOString();

  return {
    ...state,
    loads: state.loads.map((l) =>
      l.id === loadId ? { ...l, status: 'completed', completed_at: now } : l
    ),
    vehicles: state.vehicles.map((v) =>
      v.id === load.assigned_vehicle_id ? { ...v, status: 'boşta' } : v
    ),
  };
}

export function createCustomerLoad(
  state: ReverseAuctionState,
  params: {
    customer_id: string;
    origin: string;
    destination: string;
    cargo_type: string;
    cargo_info: string;
    weight: number;
    vehicle_type: string;
    target_date: string;
  }
): ReverseAuctionState {
  const now = new Date().toISOString();
  const shortCode = Math.random().toString(36).slice(2, 8).toUpperCase();
  const newLoad: AuctionLoad = {
    id: `load-${Date.now().toString(36)}`,
    request_code: `TLP-${shortCode}`,
    customer_id: params.customer_id,
    origin: params.origin.trim(),
    destination: params.destination.trim(),
    cargo_type: params.cargo_type.trim() || 'Genel Yük',
    cargo_info: params.cargo_info.trim(),
    weight: Math.max(1, Math.round(params.weight)),
    vehicle_type: params.vehicle_type,
    target_date: params.target_date,
    status: 'open',
    accepted_bid_id: null,
    assigned_vehicle_id: null,
    assigned_driver_id: null,
    driver_notified_at: null,
    started_at: null,
    completed_at: null,
    created_at: now,
  };

  return {
    ...state,
    loads: [newLoad, ...state.loads],
  };
}
