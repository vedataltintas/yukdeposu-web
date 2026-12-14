import { sortBidsReverseAuction } from '@/lib/identifiers';
import { evaluateFleetAssignmentCompliance } from '@/lib/fleet-compliance';
import {
  DEFAULT_SERVICE_CONTRACT_HTML,
  computeContractSha256,
  formatTurkishDate,
  loadLocalContractTemplate,
  renderContractFromTemplate,
  sanitizeContractHtml,
  saveLocalContractTemplate,
  type ContractPartyDetails,
  type ContractTemplateRecord,
} from '@/lib/service-contract';
import {
  getPaymentBadgeLabel,
  getPaymentTermShortLabel,
  isDeferredPaymentTerm,
  normalizeLoadPaymentMethod,
  normalizeLoadPaymentTerm,
  validateCarrierBankProfile,
  type LoadPaymentMethod,
  type LoadPaymentTerm,
} from '@/lib/payment-terms';
import {
  formatAmountInWords,
  formatCurrency,
  getActiveCurrency,
  normalizeCurrency,
  type AppCurrency,
} from '@/lib/currency';
import {
  DEFAULT_FALLBACK_EUR_TO_TRY,
  convertCurrencyAmount,
} from '@/lib/exchange-rates';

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
  email: string;
  taxId: string;
  mersisNo?: string;
  licenseNo?: string;
  address: string;
  city: string;
  vehicleSummary?: string;
  srcApproved?: boolean;
  psikoteknikApproved?: boolean;
  isCorporateVerified?: boolean;
  bankAccountHolder?: string;
  bankName?: string;
  iban?: string;
}

export interface AuctionVehicle {
  id: string;
  company_id: string;
  plate_number: string;
  vehicle_type: string;
  model: string;
  capacity_kg?: number;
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
  payment_status?: 'pending_payment' | 'escrow_held';
  payment_method?: LoadPaymentMethod | string | null;
  payment_term?: LoadPaymentTerm | string | null;
  payment_reference?: string | null;
  paid_at?: string | null;
  pickup_pin?: string | null;
  delivery_pin?: string | null;
  currency?: AppCurrency;
  budget_amount?: number | null;
}

export interface AuctionBid {
  id: string;
  load_id: string;
  bidder_id: string;
  bidder_role: 'driver' | 'company';
  amount: number;
  currency?: AppCurrency;
  targetCurrency?: AppCurrency;
  exchangeRate?: number;
  convertedAmount?: number;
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

export interface AuctionContract {
  id: string;
  requestId: string;
  requestCode: string;
  tripCode: string;
  loadTitle: string;
  customerId: string;
  carrierId: string;
  price: number;
  currency?: AppCurrency;
  templateVersion: number;
  contentHtml: string;
  content: string;
  status: 'pending' | 'waiting_counterparty' | 'finalized';
  partyDetails: ContractPartyDetails;
  customerApprovedAt: string | null;
  customerApprovedBy: string | null;
  customerApprovedIp: string | null;
  carrierApprovedAt: string | null;
  carrierApprovedBy: string | null;
  carrierApprovedIp: string | null;
  fullySignedAt: string | null;
  documentHash: string | null;
  pdfFileName: string | null;
  createdAt: string;
}

export interface AuctionTenderFile {
  id: string;
  requestId: string;
  requestCode: string;
  contractId: string;
  customerId: string;
  carrierId: string;
  title: string;
  fileName: string;
  documentHash: string;
  templateVersion: number;
  finalizedAt: string;
  createdAt: string;
}

export interface ReverseAuctionState {
  activeUserId: string;
  users: AuctionUser[];
  vehicles: AuctionVehicle[];
  loads: AuctionLoad[];
  bids: AuctionBid[];
  alerts: DriverAlert[];
  contractTemplate: ContractTemplateRecord;
  contracts: AuctionContract[];
  tenderFiles: AuctionTenderFile[];
}

const STORAGE_KEY = 'yukdeposu_reverse_auction_state_v2';

function extractPlateFromVehicleInfo(info?: string | null): string {
  if (!info) return 'Sefer atamasında belirlenecek';
  const m = info.match(/\b\d{2}\s?[A-ZÇĞİÖŞÜ]{1,3}\s?\d{2,4}\b/i);
  return m ? m[0].toUpperCase() : info.split('·')[0].trim() || 'Sefer atamasında belirlenecek';
}

function buildAuctionContractFromBid(params: {
  template: ContractTemplateRecord;
  load: AuctionLoad;
  bid: AuctionBid;
  customer: AuctionUser;
  carrier: AuctionUser;
  assignedPlate?: string | null;
  createdAt?: string;
}): AuctionContract {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const tripCode = `TRP-${params.load.request_code.replace(/^TLP-/, '')}`;
  const plate =
    params.assignedPlate ||
    extractPlateFromVehicleInfo(params.bid.vehicle_info || params.carrier.vehicleSummary);

  const paymentMethod = normalizeLoadPaymentMethod(params.load.payment_method);
  const paymentTerm = normalizeLoadPaymentTerm(params.load.payment_term, paymentMethod);
  const currency = normalizeCurrency(params.bid.currency ?? params.load.currency, 'TRY');
  const targetCurrency = normalizeCurrency(params.bid.targetCurrency ?? params.load.currency, currency);
  const vatSuffix = currency === 'EUR' ? '+ VAT' : '+ KDV';
  const formattedPrice = `${formatCurrency(params.bid.amount, currency)} ${vatSuffix} (${formatAmountInWords(params.bid.amount, currency)})`;

  const partyDetails: ContractPartyDetails = {
    contractDate: formatTurkishDate(createdAt),
    requestCode: params.load.request_code,
    tripCode,
    customerTitle: params.customer.name,
    customerTaxId: params.customer.taxId,
    customerMersis: params.customer.mersisNo || '0068-0412-9010-0014',
    customerAddress: params.customer.address,
    customerContact: `${params.customer.phone} / ${params.customer.email}`,
    carrierTitle: params.carrier.name,
    carrierTaxId: params.carrier.taxId,
    carrierPlate: plate,
    carrierLicenseNo: params.carrier.licenseNo || 'K1 / L1 Yetki Belgesi',
    carrierAddress: params.carrier.address,
    carrierContact: `${params.carrier.phone} / ${params.carrier.email}`,
    pickupAddress: params.load.origin,
    deliveryAddress: params.load.destination,
    cargoType: `${params.load.cargo_type} (${params.load.cargo_info})`,
    weightKg: `${params.load.weight.toLocaleString('tr-TR')} kg`,
    agreedPrice: formattedPrice,
    currency,
    targetCurrency,
    exchangeRate: params.bid.exchangeRate ?? 1,
    convertedPrice: params.bid.convertedAmount ?? params.bid.amount,
    targetDate: params.load.target_date,
    paymentMethod,
    paymentTerm,
    paymentSummaryLabel: getPaymentBadgeLabel(paymentMethod, paymentTerm),
    paymentTermLabel: getPaymentTermShortLabel(paymentMethod, paymentTerm),
    carrierBankAccountHolder: params.carrier.bankAccountHolder || params.carrier.name,
    carrierBankName: params.carrier.bankName || 'Türkiye İş Bankası',
    carrierIban: params.carrier.iban || null,
  };

  const { renderedHtml, renderedText } = renderContractFromTemplate(
    params.template.contentHtml,
    partyDetails
  );

  return {
    id: `ctr-${params.load.id}`,
    requestId: params.load.id,
    requestCode: params.load.request_code,
    tripCode,
    loadTitle: `${params.load.origin} → ${params.load.destination}`,
    customerId: params.customer.id,
    carrierId: params.carrier.id,
    price: params.bid.amount,
    currency,
    templateVersion: params.template.version,
    contentHtml: renderedHtml,
    content: renderedText,
    status: 'pending',
    partyDetails,
    customerApprovedAt: null,
    customerApprovedBy: null,
    customerApprovedIp: null,
    carrierApprovedAt: null,
    carrierApprovedBy: null,
    carrierApprovedIp: null,
    fullySignedAt: null,
    documentHash: null,
    pdfFileName: null,
    createdAt,
  };
}

export function createInitialReverseAuctionState(): ReverseAuctionState {
  const users: AuctionUser[] = [
    {
      id: 'usr-cust-1',
      name: 'Anadolu Gıda Sanayi A.Ş.',
      role: 'customer',
      company_id: null,
      rating: 4.9,
      phone: '+90 532 410 20 10',
      email: 'operasyon@anadolugida.com.tr',
      taxId: 'Tuzla V.D. / 0680412901',
      mersisNo: '0068-0412-9010-0019',
      address: 'Tuzla Kimya Sanayicileri OSB, Melek Aras Bulvarı No:14, Tuzla / İstanbul',
      city: 'İstanbul',
      isCorporateVerified: true,
    },
    {
      id: 'usr-cust-2',
      name: 'Ege Makina İmalat Ltd.',
      role: 'customer',
      company_id: null,
      rating: 4.8,
      phone: '+90 533 612 45 90',
      email: 'sevkiyat@egemakina.com.tr',
      taxId: 'Kemalpaşa V.D. / 3250198472',
      mersisNo: '0325-0198-4720-0011',
      address: 'Kemalpaşa OSB İzmir-Ankara Asfaltı 29. Km No:8, Kemalpaşa / İzmir',
      city: 'İzmir',
      isCorporateVerified: false,
    },
    {
      id: 'usr-drv-ind-1',
      name: 'Murat Demir (Bireysel)',
      role: 'driver',
      company_id: null,
      rating: 4.8,
      phone: '+90 542 331 18 44',
      email: 'murat.demir@tasiyici.tr',
      taxId: 'Gebze V.D. / TCKN: 28491035612',
      licenseNo: 'K1* Yetki Belgesi · TR-41-88241',
      address: 'Çayırova Nakliyeciler Sitesi C Blok No:22, Kocaeli',
      city: 'Kocaeli',
      vehicleSummary: '41 MRD 782 · 13.60 Tenteli Tır',
      bankAccountHolder: 'Murat Demir',
      bankName: 'Ziraat Bankası',
      iban: 'TR330001001234567890125001',
    },
    {
      id: 'usr-drv-ind-2',
      name: 'Hasan Kaya (Bireysel)',
      role: 'driver',
      company_id: null,
      rating: 4.6,
      phone: '+90 535 719 88 12',
      email: 'hasan.kaya@tasiyici.tr',
      taxId: 'Nilüfer V.D. / TCKN: 34912067844',
      licenseNo: 'K1 Yetki Belgesi · TR-16-44109',
      address: 'Nilüfer Kamyon Garajı No:11, Bursa',
      city: 'Bursa',
      vehicleSummary: '16 HKY 409 · 10 Teker Kamyon',
      bankAccountHolder: 'Hasan Kaya',
      bankName: 'Garanti BBVA',
      iban: 'TR620006200044100006298741',
    },
    {
      id: 'usr-comp-1',
      name: 'Marmara Ekspres Lojistik A.Ş.',
      role: 'company',
      company_id: null,
      rating: 4.9,
      phone: '+90 216 444 08 34',
      email: 'filo@marmaraekspres.com.tr',
      taxId: 'Pendik V.D. / 6120987450',
      licenseNo: 'L1 / K1 Yetki Belgesi · U-NET 340981',
      address: 'Orhanlı Lojistik Merkezi Demokrasi Cad. No:48, Tuzla / İstanbul',
      city: 'İstanbul',
      bankAccountHolder: 'Marmara Ekspres Lojistik A.Ş.',
      bankName: 'Türkiye İş Bankası',
      iban: 'TR480006400000112340987654',
    },
    {
      id: 'usr-comp-2',
      name: 'Toros Nakliyat & Filo Ltd.',
      role: 'company',
      company_id: null,
      rating: 4.7,
      phone: '+90 312 444 06 71',
      email: 'operasyon@torosnakliyat.com.tr',
      taxId: 'Kazan V.D. / 8540123980',
      licenseNo: 'K1 / C2 Yetki Belgesi · U-NET 065412',
      address: 'Ankara Lojistik Üssü A-12 Blok, Kahramankazan / Ankara',
      city: 'Ankara',
      bankAccountHolder: 'Toros Nakliyat & Filo Ltd. Şti.',
      bankName: 'VakıfBank',
      iban: 'TR120001500158007298451200',
    },
    {
      id: 'usr-drv-emp-1',
      name: 'Kemal Arslan',
      role: 'driver',
      company_id: 'usr-comp-1',
      rating: 4.9,
      phone: '+90 536 810 44 21',
      email: 'kemal.arslan@marmaraekspres.com.tr',
      taxId: 'TCKN: 19283746501',
      address: 'Tuzla / İstanbul',
      city: 'İstanbul',
      srcApproved: true,
      psikoteknikApproved: true,
    },
    {
      id: 'usr-drv-emp-2',
      name: 'Emre Yıldız',
      role: 'driver',
      company_id: 'usr-comp-1',
      rating: 4.7,
      phone: '+90 537 920 11 63',
      email: 'emre.yildiz@marmaraekspres.com.tr',
      taxId: 'TCKN: 47291038462',
      address: 'Pendik / İstanbul',
      city: 'İstanbul',
      srcApproved: true,
      psikoteknikApproved: false,
    },
    {
      id: 'usr-drv-emp-3',
      name: 'Serkan Çelik',
      role: 'driver',
      company_id: 'usr-comp-2',
      rating: 4.8,
      phone: '+90 538 405 77 19',
      email: 'serkan.celik@torosnakliyat.com.tr',
      taxId: 'TCKN: 51829304718',
      address: 'Kahramankazan / Ankara',
      city: 'Ankara',
      srcApproved: true,
      psikoteknikApproved: true,
    },
  ];

  const vehicles: AuctionVehicle[] = [
    {
      id: 'veh-1',
      company_id: 'usr-comp-1',
      plate_number: '34 MRM 104',
      vehicle_type: 'tir',
      model: 'Mercedes Actros 1848 · Tenteli Tır',
      capacity_kg: 24000,
      assigned_driver_id: null,
      status: 'boşta',
    },
    {
      id: 'veh-2',
      company_id: 'usr-comp-1',
      plate_number: '34 MRM 285',
      vehicle_type: 'kamyon',
      model: 'Ford F-MAX · 10 Teker Kamyon',
      capacity_kg: 10000,
      assigned_driver_id: null,
      status: 'boşta',
    },
    {
      id: 'veh-3',
      company_id: 'usr-comp-1',
      plate_number: '34 MRM 912',
      vehicle_type: 'kamyonet',
      model: 'Iveco Daily Frigo · Kamyonet',
      capacity_kg: 3500,
      assigned_driver_id: 'usr-drv-emp-2',
      status: 'boşta',
    },
    {
      id: 'veh-4',
      company_id: 'usr-comp-2',
      plate_number: '06 TRS 551',
      vehicle_type: 'tir',
      model: 'Scania R450 · Tenteli Tır',
      capacity_kg: 24000,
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
      payment_method: 'CREDIT_CARD',
      payment_term: 'UPFRONT',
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
      payment_method: 'BANK_TRANSFER',
      payment_term: 'ON_DELIVERY',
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
      payment_method: 'BANK_TRANSFER',
      payment_term: 'INVOICE_PLUS_30',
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

  const contractTemplate = loadLocalContractTemplate();
  const wonLoad103 = loads.find((l) => l.id === 'load-103');
  const wonBid301 = bids.find((b) => b.id === 'bid-301');
  const cust1 = users.find((u) => u.id === 'usr-cust-1');
  const comp1 = users.find((u) => u.id === 'usr-comp-1');
  const initialContracts: AuctionContract[] =
    wonLoad103 && wonBid301 && cust1 && comp1
      ? [
          buildAuctionContractFromBid({
            template: contractTemplate,
            load: wonLoad103,
            bid: wonBid301,
            customer: cust1,
            carrier: comp1,
            assignedPlate: '34 MRM 104',
            createdAt: '2026-12-05T16:05:00.000Z',
          }),
        ]
      : [];

  return {
    activeUserId: 'usr-cust-1',
    users,
    vehicles,
    loads,
    bids,
    alerts: [],
    contractTemplate,
    contracts: initialContracts,
    tenderFiles: [],
  };
}

export function loadReverseAuctionState(): ReverseAuctionState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialReverseAuctionState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialReverseAuctionState();
    const parsed = JSON.parse(raw) as Partial<ReverseAuctionState>;
    if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.loads)) {
      return createInitialReverseAuctionState();
    }
    const fallback = createInitialReverseAuctionState();
    const fallbackUsersById = new Map(fallback.users.map((u) => [u.id, u]));
    const fallbackVehiclesById = new Map(fallback.vehicles.map((v) => [v.id, v]));
    const hydratedUsers = parsed.users.map((u) => {
      const def = fallbackUsersById.get(u.id);
      return {
        ...u,
        srcApproved: u.srcApproved ?? def?.srcApproved ?? true,
        psikoteknikApproved: u.psikoteknikApproved ?? def?.psikoteknikApproved ?? true,
        isCorporateVerified: u.isCorporateVerified ?? def?.isCorporateVerified ?? false,
        bankAccountHolder: u.bankAccountHolder ?? def?.bankAccountHolder,
        bankName: u.bankName ?? def?.bankName,
        iban: u.iban ?? def?.iban,
      };
    });
    const hydratedVehicles = (Array.isArray(parsed.vehicles) ? parsed.vehicles : fallback.vehicles).map((v) => {
      const def = fallbackVehiclesById.get(v.id);
      return {
        ...v,
        capacity_kg: v.capacity_kg ?? def?.capacity_kg,
      };
    });
    const fallbackLoadsById = new Map(fallback.loads.map((l) => [l.id, l]));
    const hydratedLoads = parsed.loads.map((l) => {
      const def = fallbackLoadsById.get(l.id);
      const pm = normalizeLoadPaymentMethod(l.payment_method ?? def?.payment_method);
      const pt = normalizeLoadPaymentTerm(l.payment_term ?? def?.payment_term, pm);
      return {
        ...l,
        payment_method: pm,
        payment_term: pt,
      };
    });
    return {
      activeUserId: parsed.activeUserId || fallback.activeUserId,
      users: hydratedUsers,
      vehicles: hydratedVehicles,
      loads: hydratedLoads,
      bids: Array.isArray(parsed.bids) ? parsed.bids : fallback.bids,
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : fallback.alerts,
      contractTemplate: parsed.contractTemplate?.contentHtml
        ? parsed.contractTemplate
        : fallback.contractTemplate,
      contracts: Array.isArray(parsed.contracts) ? parsed.contracts : fallback.contracts,
      tenderFiles: Array.isArray(parsed.tenderFiles) ? parsed.tenderFiles : [],
    };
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
      convertedAmount: b.convertedAmount ?? b.amount,
      createdAt: b.created_at,
    }))
  );
  return sorted.map((b, idx) => ({
    id: b.id,
    load_id: b.load_id,
    bidder_id: b.bidder_id,
    bidder_role: b.bidder_role,
    amount: b.amount,
    currency: b.currency,
    targetCurrency: b.targetCurrency,
    exchangeRate: b.exchangeRate,
    convertedAmount: b.convertedAmount ?? b.amount,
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
    leaderAmount: ranked.length > 0 ? (ranked[0].convertedAmount ?? ranked[0].amount) : null,
  };
}

export function submitOrUpdateBid(
  state: ReverseAuctionState,
  params: {
    load_id: string;
    bidder_id: string;
    amount: number;
    currency?: AppCurrency;
    eurToTry?: number;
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

  const bankCheck = validateCarrierBankProfile({
    accountHolder: bidder.bankAccountHolder,
    bankName: bidder.bankName,
    iban: bidder.iban,
  });
  if (!bankCheck.valid) {
    throw new Error(
      `Teklif verebilmek için banka bilgilerinizi (${bankCheck.missingFields.join(', ')}) tamamlamanız gerekmektedir.`
    );
  }

  const load = state.loads.find((l) => l.id === params.load_id);
  if (!load || load.status !== 'open') {
    throw new Error('Bu ilan yeni tekliflere kapalı.');
  }
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new Error('Geçerli bir teklif tutarı girin.');
  }

  const targetCurrency = normalizeCurrency(load.currency, 'TRY');
  const bidCurrency = normalizeCurrency(params.currency ?? targetCurrency, targetCurrency);
  const conv = convertCurrencyAmount(
    params.amount,
    bidCurrency,
    targetCurrency,
    params.eurToTry ?? DEFAULT_FALLBACK_EUR_TO_TRY
  );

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
            amount: conv.amount,
            currency: conv.currency,
            targetCurrency: conv.targetCurrency,
            exchangeRate: conv.exchangeRate,
            convertedAmount: conv.convertedAmount,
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
      amount: conv.amount,
      currency: conv.currency,
      targetCurrency: conv.targetCurrency,
      exchangeRate: conv.exchangeRate,
      convertedAmount: conv.convertedAmount,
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
          payment_status: 'pending_payment',
          pickup_pin: null,
          delivery_pin: null,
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

  const loadObj = state.loads.find((l) => l.id === loadId);
  const customerObj = loadObj ? state.users.find((u) => u.id === loadObj.customer_id) : undefined;
  const alreadyHasContract = state.contracts.some((c) => c.requestId === loadId);

  let nextContracts = state.contracts;
  if (loadObj && customerObj && bidder && !alreadyHasContract) {
    const generatedContract = buildAuctionContractFromBid({
      template: state.contractTemplate,
      load: loadObj,
      bid: winningBid,
      customer: customerObj,
      carrier: bidder,
      createdAt: now,
    });
    nextContracts = [generatedContract, ...state.contracts];
  }

  return {
    ...state,
    loads: nextLoads,
    bids: nextBids,
    alerts: nextAlerts,
    contracts: nextContracts,
  };
}

export function updateAuctionContractTemplate(
  state: ReverseAuctionState,
  params: { title: string; contentHtml: string; updatedByName: string }
): ReverseAuctionState {
  const cleanHtml = sanitizeContractHtml(params.contentHtml || DEFAULT_SERVICE_CONTRACT_HTML);
  const nextTemplate: ContractTemplateRecord = saveLocalContractTemplate({
    title: params.title.trim() || 'Lojistik ve Taşıma Hizmet Sözleşmesi',
    contentHtml: cleanHtml,
    version: (state.contractTemplate?.version ?? 1) + 1,
    updatedAt: new Date().toISOString(),
    updatedByName: params.updatedByName || 'Sistem Yöneticisi',
  });
  return {
    ...state,
    contractTemplate: nextTemplate,
  };
}

export async function approveAuctionContract(
  state: ReverseAuctionState,
  params: { contractId: string; userId: string; clientIp: string }
): Promise<{
  state: ReverseAuctionState;
  finalized: boolean;
  pdfFileName: string | null;
}> {
  const target = state.contracts.find((c) => c.id === params.contractId);
  if (!target) throw new Error('Sözleşme bulunamadı.');
  if (target.fullySignedAt) {
    throw new Error('Bu sözleşme zaten çift taraflı olarak kesinleşti.');
  }

  const now = new Date().toISOString();
  const isCustomer = params.userId === target.customerId;
  const isCarrier = params.userId === target.carrierId;
  if (!isCustomer && !isCarrier) {
    throw new Error('Bu sözleşmeyi yalnızca ilgili Müşteri veya Taşıyıcı onaylayabilir.');
  }
  if (isCustomer && target.customerApprovedAt) {
    throw new Error('Müşteri dijital onayı zaten kaydedildi.');
  }
  if (isCarrier && target.carrierApprovedAt) {
    throw new Error('Taşıyıcı dijital onayı zaten kaydedildi.');
  }

  const nextCustomerAt = isCustomer ? now : target.customerApprovedAt;
  const nextCustomerBy = isCustomer ? params.userId : target.customerApprovedBy;
  const nextCustomerIp = isCustomer ? params.clientIp : target.customerApprovedIp;

  const nextCarrierAt = isCarrier ? now : target.carrierApprovedAt;
  const nextCarrierBy = isCarrier ? params.userId : target.carrierApprovedBy;
  const nextCarrierIp = isCarrier ? params.clientIp : target.carrierApprovedIp;

  const finalized = Boolean(nextCustomerAt && nextCarrierAt);
  let documentHash = target.documentHash;
  let pdfFileName = target.pdfFileName;
  let nextTenderFiles = state.tenderFiles;

  if (finalized) {
    documentHash = await computeContractSha256(
      [
        target.id,
        target.requestCode,
        target.customerId,
        target.carrierId,
        target.price,
        nextCustomerAt,
        nextCarrierAt,
        target.content,
      ].join('|')
    );
    pdfFileName = `Hizmet_Sozlesmesi_${target.requestCode.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;

    const existingFile = state.tenderFiles.some(
      (f) => f.requestId === target.requestId && f.contractId === target.id
    );
    if (!existingFile) {
      const newFile: AuctionTenderFile = {
        id: `tf-${target.requestId}`,
        requestId: target.requestId,
        requestCode: target.requestCode,
        contractId: target.id,
        customerId: target.customerId,
        carrierId: target.carrierId,
        title: `Kesinleşmiş Hizmet Sözleşmesi (${target.requestCode})`,
        fileName: pdfFileName,
        documentHash,
        templateVersion: target.templateVersion,
        finalizedAt: now,
        createdAt: now,
      };
      nextTenderFiles = [newFile, ...state.tenderFiles];
    }
  }

  const updatedContract: AuctionContract = {
    ...target,
    status: finalized ? 'finalized' : 'waiting_counterparty',
    customerApprovedAt: nextCustomerAt,
    customerApprovedBy: nextCustomerBy,
    customerApprovedIp: nextCustomerIp,
    carrierApprovedAt: nextCarrierAt,
    carrierApprovedBy: nextCarrierBy,
    carrierApprovedIp: nextCarrierIp,
    fullySignedAt: finalized ? now : null,
    documentHash,
    pdfFileName,
  };

  return {
    state: {
      ...state,
      contracts: state.contracts.map((c) => (c.id === target.id ? updatedContract : c)),
      tenderFiles: nextTenderFiles,
    },
    finalized,
    pdfFileName,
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

  const compliance = evaluateFleetAssignmentCompliance({
    driver: {
      srcApproved: driver.srcApproved,
      psikoteknikApproved: driver.psikoteknikApproved,
      documentsVerified: Boolean(driver.srcApproved && driver.psikoteknikApproved),
    },
    vehicle: {
      plate: vehicle.plate_number,
      brandModel: vehicle.model,
      vehicleType: vehicle.vehicle_type,
      loadCapacityKg: vehicle.capacity_kg ?? null,
    },
    load: {
      vehicleType: load.vehicle_type,
      weightKg: load.weight,
    },
  });
  if (!compliance.allowed) {
    throw new Error(compliance.errors[0] || 'Atama uyumluluk kontrolünden geçemedi.');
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

export function confirmAuctionLoadPayment(
  state: ReverseAuctionState,
  loadId: string,
  params: { method: string; reference: string }
): { state: ReverseAuctionState; pickupPin: string; deliveryPin: string } {
  const randomPin = () => String(100000 + Math.floor(Math.random() * 900000));
  const pickupPin = randomPin();
  let deliveryPin = randomPin();
  while (deliveryPin === pickupPin) {
    deliveryPin = randomPin();
  }
  const now = new Date().toISOString();
  const nextState: ReverseAuctionState = {
    ...state,
    loads: state.loads.map((l) =>
      l.id === loadId
        ? {
            ...l,
            status: l.status === 'open' ? 'assigned' : l.status,
            payment_status: 'escrow_held',
            payment_method: params.method,
            payment_reference: params.reference,
            paid_at: now,
            pickup_pin: pickupPin,
            delivery_pin: deliveryPin,
          }
        : l
    ),
  };
  saveReverseAuctionState(nextState);
  return { state: nextState, pickupPin, deliveryPin };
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
    payment_method?: LoadPaymentMethod;
    payment_term?: LoadPaymentTerm;
    currency?: AppCurrency;
    budget_amount?: number | null;
  }
): ReverseAuctionState {
  const customer = state.users.find((u) => u.id === params.customer_id);
  const paymentMethod = normalizeLoadPaymentMethod(params.payment_method);
  const paymentTerm = normalizeLoadPaymentTerm(params.payment_term, paymentMethod);
  if (isDeferredPaymentTerm(paymentTerm) && !customer?.isCorporateVerified) {
    throw new Error(
      'Vadeli ilan açabilmek için profilinizden vergi levhanızı yükleyip kurumsal onay almanız gerekmektedir.'
    );
  }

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
    payment_method: paymentMethod,
    payment_term: paymentTerm,
    currency: normalizeCurrency(params.currency, getActiveCurrency()),
    budget_amount:
      typeof params.budget_amount === 'number' && Number.isFinite(params.budget_amount) && params.budget_amount > 0
        ? Math.round(params.budget_amount)
        : null,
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
