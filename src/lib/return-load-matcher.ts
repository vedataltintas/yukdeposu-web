/**
 * Shared Turkish return-load matching engine used by both the server-side
 * Gemini `searchReturnLoads` tool and the proactive client delivery watcher.
 */

export interface AssistantLoadCandidate {
  id: string;
  requestCode?: string | null;
  title: string;
  pickupAddress: string;
  deliveryAddress: string;
  vehicleType: string;
  weightKg: number | null;
  cargoType?: string | null;
  status: string;
  isOfficial?: boolean | null;
  paymentMethod?: string | null;
  paymentTerm?: string | null;
  auctionEndsAt?: string | null;
  lowestOffer?: number | null;
  offerCount?: number | null;
  targetDate?: string | null;
  source?: 'firestore' | 'auction' | 'sql';
}

export interface MatchedReturnLoad {
  id: string;
  requestCode: string;
  title: string;
  pickupAddress: string;
  deliveryAddress: string;
  originCity: string;
  destinationCity: string;
  vehicleType: string;
  weightKg: number | null;
  cargoType: string | null;
  isOfficial: boolean;
  auctionEndsAt: string | null;
  lowestOffer: number | null;
  offerCount: number;
  targetPath: string;
  matchQuality: 'exact' | 'corridor_alternative';
  matchReason: string;
}

export interface CarrierAuthContext {
  role?: string | null;
  documentsVerified?: boolean;
  srcApproved?: boolean;
  psikoteknikApproved?: boolean;
  ruhsatK1K2Approved?: boolean;
  isCorporateVerified?: boolean;
}

export interface ReturnLoadSearchCriteria {
  originCity?: string | null;
  destinationCity?: string | null;
  vehicleType?: string | null;
  officialFilter?: 'official' | 'informal' | 'all' | null;
  limit?: number;
}

export interface ReturnLoadSearchResult {
  matchedLoads: MatchedReturnLoad[];
  matchType: 'exact' | 'corridor_alternative' | 'none';
  originCityResolved: string | null;
  destinationCityResolved: string | null;
  vehicleTypeResolved: string | null;
  carrierCanTakeOfficial: boolean;
  filteredOutOfficialCount: number;
  offerAlertSubscription: boolean;
}

export function foldTurkish(input: string): string {
  return input
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const TURKISH_PROVINCES: string[] = [
  'Adana', 'Adıyaman', 'Afyonkarahisar', 'Ağrı', 'Aksaray', 'Amasya', 'Ankara', 'Antalya',
  'Ardahan', 'Artvin', 'Aydın', 'Balıkesir', 'Bartın', 'Batman', 'Bayburt', 'Bilecik',
  'Bingöl', 'Bitlis', 'Bolu', 'Burdur', 'Bursa', 'Çanakkale', 'Çankırı', 'Çorum',
  'Denizli', 'Diyarbakır', 'Düzce', 'Edirne', 'Elazığ', 'Erzincan', 'Erzurum', 'Eskişehir',
  'Gaziantep', 'Giresun', 'Gümüşhane', 'Hakkari', 'Hatay', 'Iğdır', 'Isparta', 'İstanbul',
  'İzmir', 'Kahramanmaraş', 'Karabük', 'Karaman', 'Kars', 'Kastamonu', 'Kayseri', 'Kırıkkale',
  'Kırklareli', 'Kırşehir', 'Kilis', 'Kocaeli', 'Konya', 'Kütahya', 'Malatya', 'Manisa',
  'Mardin', 'Mersin', 'Muğla', 'Muş', 'Nevşehir', 'Niğde', 'Ordu', 'Osmaniye',
  'Rize', 'Sakarya', 'Samsun', 'Siirt', 'Sinop', 'Sivas', 'Şanlıurfa', 'Şırnak',
  'Tekirdağ', 'Tokat', 'Trabzon', 'Tunceli', 'Uşak', 'Van', 'Yalova', 'Yozgat', 'Zonguldak',
];

const PROVINCE_LOOKUP = new Map<string, string>(
  TURKISH_PROVINCES.map((p) => [foldTurkish(p), p])
);

const DISTRICT_TO_PROVINCE: Record<string, string> = {
  gebze: 'Kocaeli',
  dilovasi: 'Kocaeli',
  izmit: 'Kocaeli',
  korfez: 'Kocaeli',
  cayirova: 'Kocaeli',
  tuzla: 'İstanbul',
  pendik: 'İstanbul',
  kartal: 'İstanbul',
  hadimkoy: 'İstanbul',
  ikitelli: 'İstanbul',
  esenyurt: 'İstanbul',
  beylikduzu: 'İstanbul',
  arnavutkoy: 'İstanbul',
  catalca: 'İstanbul',
  umraniye: 'İstanbul',
  dudullu: 'İstanbul',
  basaksehir: 'İstanbul',
  nilufer: 'Bursa',
  inegol: 'Bursa',
  gemlik: 'Bursa',
  osmangazi: 'Bursa',
  yildirim: 'Bursa',
  corlu: 'Tekirdağ',
  cerkezkoy: 'Tekirdağ',
  kapakli: 'Tekirdağ',
  sincan: 'Ankara',
  ostim: 'Ankara',
  kahramankazan: 'Ankara',
  kazan: 'Ankara',
  polatli: 'Ankara',
  ivedik: 'Ankara',
  aliaga: 'İzmir',
  kemalpasa: 'İzmir',
  torbali: 'İzmir',
  bornova: 'İzmir',
  cigli: 'İzmir',
  menemen: 'İzmir',
  tarsus: 'Mersin',
  iskenderun: 'Hatay',
  antakya: 'Hatay',
  dortyol: 'Hatay',
  adapazari: 'Sakarya',
  hendek: 'Sakarya',
  arifiye: 'Sakarya',
  turgutlu: 'Manisa',
  akhisar: 'Manisa',
  salihli: 'Manisa',
  bandirma: 'Balıkesir',
  edremit: 'Balıkesir',
  alanya: 'Antalya',
  manavgat: 'Antalya',
  bodrum: 'Muğla',
  fethiye: 'Muğla',
  marmaris: 'Muğla',
  afyon: 'Afyonkarahisar',
  antep: 'Gaziantep',
  maras: 'Kahramanmaraş',
  urfa: 'Şanlıurfa',
  icel: 'Mersin',
};

const CITY_NEIGHBORS: Record<string, string[]> = {
  İstanbul: ['Kocaeli', 'Tekirdağ', 'Yalova', 'Bursa', 'Sakarya', 'Kırklareli'],
  Kocaeli: ['İstanbul', 'Sakarya', 'Yalova', 'Bursa', 'Düzce', 'Bilecik'],
  Bursa: ['Yalova', 'Kocaeli', 'İstanbul', 'Balıkesir', 'Bilecik', 'Kütahya', 'Eskişehir'],
  Yalova: ['Bursa', 'Kocaeli', 'İstanbul'],
  Tekirdağ: ['İstanbul', 'Kırklareli', 'Edirne', 'Çanakkale', 'Bursa'],
  Sakarya: ['Kocaeli', 'Düzce', 'Bolu', 'Bilecik', 'Bursa', 'İstanbul'],
  Ankara: ['Eskişehir', 'Konya', 'Kırıkkale', 'Bolu', 'Çankırı', 'Aksaray', 'Kırşehir'],
  İzmir: ['Manisa', 'Aydın', 'Balıkesir', 'Denizli', 'Uşak', 'Muğla'],
  Manisa: ['İzmir', 'Balıkesir', 'Uşak', 'Denizli', 'Aydın', 'Kütahya'],
  Balıkesir: ['Bursa', 'Çanakkale', 'Manisa', 'İzmir', 'Kütahya'],
  Eskişehir: ['Bilecik', 'Bursa', 'Kütahya', 'Afyonkarahisar', 'Ankara', 'Konya'],
  Konya: ['Ankara', 'Aksaray', 'Karaman', 'Antalya', 'Isparta', 'Afyonkarahisar', 'Eskişehir', 'Niğde'],
  Antalya: ['Burdur', 'Isparta', 'Konya', 'Muğla', 'Karaman', 'Mersin', 'Denizli'],
  Adana: ['Mersin', 'Osmaniye', 'Hatay', 'Gaziantep', 'Kahramanmaraş', 'Niğde', 'Kayseri'],
  Mersin: ['Adana', 'Karaman', 'Niğde', 'Konya', 'Antalya'],
  Gaziantep: ['Adana', 'Osmaniye', 'Hatay', 'Kahramanmaraş', 'Şanlıurfa', 'Kilis', 'Adıyaman'],
  Kayseri: ['Nevşehir', 'Niğde', 'Adana', 'Kahramanmaraş', 'Sivas', 'Yozgat', 'Kırşehir'],
  Samsun: ['Ordu', 'Amasya', 'Tokat', 'Çorum', 'Sinop'],
  Trabzon: ['Rize', 'Giresun', 'Gümüşhane', 'Bayburt', 'Ordu'],
  Denizli: ['Aydın', 'Muğla', 'Burdur', 'Afyonkarahisar', 'Uşak', 'Manisa', 'İzmir'],
  Aydın: ['İzmir', 'Manisa', 'Denizli', 'Muğla'],
  Muğla: ['Aydın', 'Denizli', 'Burdur', 'Antalya'],
  Hatay: ['Adana', 'Osmaniye', 'Gaziantep'],
  Kahramanmaraş: ['Gaziantep', 'Osmaniye', 'Adana', 'Kayseri', 'Sivas', 'Malatya', 'Adıyaman'],
  Şanlıurfa: ['Gaziantep', 'Adıyaman', 'Diyarbakır', 'Mardin'],
  Diyarbakır: ['Şanlıurfa', 'Mardin', 'Batman', 'Elazığ', 'Malatya', 'Adıyaman'],
  Malatya: ['Elazığ', 'Kahramanmaraş', 'Adıyaman', 'Sivas', 'Diyarbakır'],
  Erzurum: ['Erzincan', 'Trabzon', 'Rize', 'Kars', 'Ağrı', 'Bingöl', 'Muş'],
  Afyonkarahisar: ['Eskişehir', 'Kütahya', 'Uşak', 'Denizli', 'Burdur', 'Isparta', 'Konya'],
  Bolu: ['Düzce', 'Sakarya', 'Ankara', 'Bilecik', 'Eskişehir', 'Karabük', 'Zonguldak'],
  Düzce: ['Sakarya', 'Bolu', 'Zonguldak', 'Kocaeli'],
  Bilecik: ['Bursa', 'Sakarya', 'Eskişehir', 'Kütahya', 'Bolu'],
  Kütahya: ['Bursa', 'Bilecik', 'Eskişehir', 'Afyonkarahisar', 'Uşak', 'Manisa', 'Balıkesir'],
  Çanakkale: ['Balıkesir', 'Tekirdağ', 'Edirne'],
  Edirne: ['Tekirdağ', 'Kırklareli', 'Çanakkale'],
  Kırklareli: ['Edirne', 'Tekirdağ', 'İstanbul'],
};

export function extractTurkishCity(rawText: string | null | undefined): string | null {
  if (!rawText) return null;
  const folded = foldTurkish(rawText);
  if (!folded) return null;

  // Direct full match
  const exact = PROVINCE_LOOKUP.get(folded);
  if (exact) return exact;

  // Word-boundary check against 81 provinces (prefer longest match first)
  const sortedProvinces = Array.from(PROVINCE_LOOKUP.entries()).sort(
    (a, b) => b[0].length - a[0].length
  );
  for (const [slug, canonical] of sortedProvinces) {
    const regex = new RegExp(`(?:^|\\s)${slug}(?:\\s|$|dan|den|tan|ten|a|e|ya|ye|da|de|ta|te|li|lu)`);
    if (regex.test(folded)) {
      return canonical;
    }
  }

  // Known industrial/logistics districts
  for (const [districtSlug, province] of Object.entries(DISTRICT_TO_PROVINCE)) {
    const regex = new RegExp(`(?:^|\\s)${districtSlug}(?:\\s|$|dan|den|tan|ten|a|e|da|de)`);
    if (regex.test(folded)) {
      return province;
    }
  }

  return null;
}

export function normalizeVehicleTypeFamily(raw?: string | null): string | null {
  if (!raw) return null;
  const f = foldTurkish(raw);
  if (!f || f === 'hepsi' || f === 'fark etmez' || f === 'tumu' || f === 'all') return null;
  if (f.includes('tir') || f.includes('cekici') || f.includes('dorse') || f.includes('tenteli')) {
    return 'tir';
  }
  if (f.includes('soguk') || f.includes('frigo') || f.includes('termoking')) {
    return 'soguk_zincir';
  }
  if (f.includes('acik kasa') || f.includes('acik_kasa') || f.includes('sal kasa') || f.includes('flatbed')) {
    return 'acik_kasa';
  }
  if (f.includes('kamyonet') || f.includes('pickup') || f.includes('pikap')) {
    return 'kamyonet';
  }
  if (f.includes('panelvan') || f.includes('kapali van') || f.includes('kapali_van') || f.includes('doblo') || f.includes('van')) {
    return 'panelvan';
  }
  if (f.includes('minibus')) {
    return 'minibus';
  }
  if (f.includes('moto') || f.includes('kurye')) {
    return 'moto_kurye';
  }
  if (f.includes('kamyon') || f.includes('kirkayak') || f.includes('on teker')) {
    return 'kamyon';
  }
  return f;
}

export function vehicleTypeMatchesQuery(loadVehicleType: string, requestedFamily: string | null): boolean {
  if (!requestedFamily) return true;
  const loadFam = normalizeVehicleTypeFamily(loadVehicleType);
  if (!loadFam) return true; // 'hepsi' matches any vehicle
  return loadFam === requestedFamily;
}

export function inferIsOfficialLoad(load: Pick<AssistantLoadCandidate, 'isOfficial' | 'paymentTerm' | 'weightKg' | 'vehicleType' | 'title'>): boolean {
  if (typeof load.isOfficial === 'boolean') return load.isOfficial;
  const term = (load.paymentTerm || '').toUpperCase();
  if (term === 'INVOICE_PLUS_15' || term === 'INVOICE_PLUS_30') return true;
  const titleFolded = foldTurkish(load.title || '');
  if (titleFolded.includes('gayriresmi') || titleFolded.includes('bireysel') || titleFolded.includes('ev esya') || titleFolded.includes('parca esya')) {
    return false;
  }
  if (titleFolded.includes('faturali') || titleFolded.includes('resmi') || titleFolded.includes('osb') || titleFolded.includes('fabrika')) {
    return true;
  }
  const fam = normalizeVehicleTypeFamily(load.vehicleType);
  if (fam === 'tir' || fam === 'soguk_zincir' || (typeof load.weightKg === 'number' && load.weightKg >= 2000)) {
    return true;
  }
  return false;
}

export function canCarrierTakeOfficialLoads(carrier?: CarrierAuthContext | null): boolean {
  if (!carrier) return true;
  const role = (carrier.role || '').toLowerCase();
  if (role === 'admin' || role === 'musteri' || role === 'customer') return true;
  if (carrier.documentsVerified) return true;
  if (carrier.srcApproved && carrier.psikoteknikApproved && carrier.ruhsatK1K2Approved) {
    return true;
  }
  return false;
}

export function getNeighborCities(city: string | null): string[] {
  if (!city) return [];
  return CITY_NEIGHBORS[city] ?? [];
}

export function matchReturnLoads(
  candidates: AssistantLoadCandidate[],
  criteria: ReturnLoadSearchCriteria,
  carrier?: CarrierAuthContext | null
): ReturnLoadSearchResult {
  const originCityResolved = extractTurkishCity(criteria.originCity ?? null);
  const destinationCityResolved = extractTurkishCity(criteria.destinationCity ?? null);
  const vehicleTypeResolved = normalizeVehicleTypeFamily(criteria.vehicleType ?? null);
  const carrierCanTakeOfficial = canCarrierTakeOfficialLoads(carrier);
  const requestedOfficialFilter = criteria.officialFilter ?? 'all';
  const maxItems = Math.min(Math.max(criteria.limit ?? 6, 1), 10);

  const nowMs = Date.now();
  const activeLoads = candidates.filter((load) => {
    if (load.status !== 'open') return false;
    if (load.auctionEndsAt) {
      const endMs = new Date(load.auctionEndsAt).getTime();
      if (Number.isFinite(endMs) && endMs < nowMs - 60_000) return false;
    }
    return true;
  });

  let filteredOutOfficialCount = 0;
  const authorizedLoads = activeLoads.filter((load) => {
    const isOff = inferIsOfficialLoad(load);
    if (requestedOfficialFilter === 'official' && !isOff) return false;
    if (requestedOfficialFilter === 'informal' && isOff) return false;

    // For drivers/carriers who do NOT have full official approval, hide official-only loads
    // unless they explicitly asked to inspect official loads.
    if (
      !carrierCanTakeOfficial &&
      isOff &&
      requestedOfficialFilter !== 'official' &&
      (carrier?.role === 'surucu' || carrier?.role === 'driver' || carrier?.role === 'tasiyici' || carrier?.role === 'company')
    ) {
      filteredOutOfficialCount += 1;
      return false;
    }
    return true;
  });

  const vehicleFiltered = authorizedLoads.filter((load) =>
    vehicleTypeMatchesQuery(load.vehicleType, vehicleTypeResolved)
  );

  const toMatched = (
    load: AssistantLoadCandidate,
    quality: 'exact' | 'corridor_alternative',
    reason: string
  ): MatchedReturnLoad => {
    const orig = extractTurkishCity(load.pickupAddress) || load.pickupAddress;
    const dest = extractTurkishCity(load.deliveryAddress) || load.deliveryAddress;
    const targetPath =
      load.source === 'auction'
        ? `/ihale?load=${encodeURIComponent(load.id)}`
        : `/talepler?selected=${encodeURIComponent(load.id)}`;
    return {
      id: load.id,
      requestCode: load.requestCode || `TLP-${load.id.slice(0, 6).toUpperCase()}`,
      title: load.title,
      pickupAddress: load.pickupAddress,
      deliveryAddress: load.deliveryAddress,
      originCity: orig,
      destinationCity: dest,
      vehicleType: load.vehicleType,
      weightKg: load.weightKg ?? null,
      cargoType: load.cargoType ?? null,
      isOfficial: inferIsOfficialLoad(load),
      auctionEndsAt: load.auctionEndsAt ?? null,
      lowestOffer: typeof load.lowestOffer === 'number' ? load.lowestOffer : null,
      offerCount: typeof load.offerCount === 'number' ? load.offerCount : 0,
      targetPath,
      matchQuality: quality,
      matchReason: reason,
    };
  };

  // 1. Exact Route Matches
  const exactMatches: MatchedReturnLoad[] = [];
  for (const load of vehicleFiltered) {
    const loadOrig = extractTurkishCity(load.pickupAddress);
    const loadDest = extractTurkishCity(load.deliveryAddress);
    const origOk = !originCityResolved || loadOrig === originCityResolved;
    const destOk = !destinationCityResolved || loadDest === destinationCityResolved;

    if (origOk && destOk) {
      const reason =
        originCityResolved && destinationCityResolved
          ? `${originCityResolved} → ${destinationCityResolved} tam güzergah eşleşmesi`
          : originCityResolved
            ? `${originCityResolved} çıkışlı aktif yük`
            : destinationCityResolved
              ? `${destinationCityResolved} varışlı aktif yük`
              : 'Aktif ihale ilanı';
      exactMatches.push(toMatched(load, 'exact', reason));
    }
  }

  if (exactMatches.length > 0) {
    return {
      matchedLoads: exactMatches.slice(0, maxItems),
      matchType: 'exact',
      originCityResolved,
      destinationCityResolved,
      vehicleTypeResolved,
      carrierCanTakeOfficial,
      filteredOutOfficialCount,
      offerAlertSubscription: false,
    };
  }

  // 2. Corridor / Neighboring Province Alternatives
  const originNeighbors = new Set(getNeighborCities(originCityResolved));
  const destNeighbors = new Set(getNeighborCities(destinationCityResolved));
  const scoredAlternatives: Array<{ score: number; item: MatchedReturnLoad }> = [];

  for (const load of authorizedLoads) {
    const loadOrig = extractTurkishCity(load.pickupAddress);
    const loadDest = extractTurkishCity(load.deliveryAddress);
    const vehOk = vehicleTypeMatchesQuery(load.vehicleType, vehicleTypeResolved);

    let score = 0;
    let reason = '';

    if (originCityResolved && loadOrig === originCityResolved) {
      score += 60;
      reason = `${originCityResolved} çıkışlı alternatif güzergah`;
    } else if (originCityResolved && loadOrig && originNeighbors.has(loadOrig)) {
      score += 40;
      reason = `${originCityResolved} yakınındaki ${loadOrig} çıkışlı alternatif`;
    }

    if (destinationCityResolved && loadDest === destinationCityResolved) {
      score += 50;
      reason = reason
        ? `${reason} (${destinationCityResolved} varışlı)`
        : `${destinationCityResolved} varışlı çevre il yükü`;
    } else if (destinationCityResolved && loadDest && destNeighbors.has(loadDest)) {
      score += 25;
      reason = reason
        ? `${reason} (${loadDest} koridoru)`
        : `${destinationCityResolved} yakınındaki ${loadDest} varışlı`;
    }

    if (score > 0) {
      if (vehOk) score += 15;
      scoredAlternatives.push({
        score,
        item: toMatched(load, 'corridor_alternative', reason || 'Yakın koridor alternatifi'),
      });
    }
  }

  scoredAlternatives.sort((a, b) => b.score - a.score);
  const alternatives = scoredAlternatives.slice(0, maxItems).map((s) => s.item);

  if (alternatives.length > 0) {
    return {
      matchedLoads: alternatives,
      matchType: 'corridor_alternative',
      originCityResolved,
      destinationCityResolved,
      vehicleTypeResolved,
      carrierCanTakeOfficial,
      filteredOutOfficialCount,
      offerAlertSubscription: true,
    };
  }

  return {
    matchedLoads: [],
    matchType: 'none',
    originCityResolved,
    destinationCityResolved,
    vehicleTypeResolved,
    carrierCanTakeOfficial,
    filteredOutOfficialCount,
    offerAlertSubscription: true,
  };
}
