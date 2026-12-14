import { collection, getDocs, limit, query, Timestamp, where } from 'firebase/firestore';
import {
  DEMO_PERSONAS,
  DEMO_SANDBOX_STORAGE_KEY,
  getStoredDemoSession,
  updateStoredDemoProfile,
  type DemoSessionRecord,
} from './demo-session';
import { ensureFirebaseReady, getFirebaseAuthOrNull, getFirestoreDb } from './firebase';
import {
  calculateVatBreakdown,
  round2,
  type FinanceCard,
  type FinanceDashboardResponse,
  type FinanceTransaction,
  type VatRate,
} from './finance-accounting';
import {
  DEFAULT_SERVICE_CONTRACT_HTML,
  computeContractSha256,
  formatTurkishDate,
  renderContractFromTemplate,
  type ContractPartyDetails,
} from './service-contract';
import {
  normalizeLoadPaymentMethod,
  normalizeLoadPaymentTerm,
} from './payment-terms';
import { sortBidsReverseAuction } from './identifiers';
import {
  formatAmountInWords,
  formatCurrency,
  getActiveCurrency,
  normalizeCurrency,
  type AppCurrency,
} from './currency';
import {
  convertCurrencyAmount,
  getDailyExchangeRate,
} from './exchange-rates';

interface DemoLoadRecord {
  id: string;
  requestCode: string;
  tripCode: string | null;
  customerId: string;
  assignedCarrierId: string | null;
  assignedDriverUserId: string | null;
  acceptedBidId: string | null;
  title: string;
  cargoType: string | null;
  targetDate: string | null;
  description: string | null;
  vehicleType: string;
  pickupAddress: string;
  deliveryAddress: string;
  pickupLat: number | null;
  pickupLng: number | null;
  deliveryLat: number | null;
  deliveryLng: number | null;
  weightKg: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  auctionDurationMinutes: number | null;
  auctionEndsAt: string | null;
  auctionExtendedCount: number;
  lastExtensionAt: string | null;
  finalPrice: number | null;
  budgetAmount?: number | null;
  currency?: AppCurrency;
  paymentStatus: string | null;
  paymentMethod: string | null;
  paymentTerm: string | null;
  paymentReference: string | null;
  paidAt: string | null;
  pickupPin: string | null;
  deliveryPin: string | null;
  pickupVerifiedAt: string | null;
  deliveredAt: string | null;
  deliveredLat: number | null;
  deliveredLng: number | null;
  deliveryDistanceMeters: number | null;
  deliveryProximityWarning: boolean | null;
  podPhotoUrl: string | null;
  recipientName: string | null;
  recipientPhone: string | null;
  status: string;
  customerName: string;
  carrierName: string | null;
  carrierCompany: string | null;
  carrierPhone: string | null;
  createdAt: string;
  isLiveReadOnly?: boolean;
}

interface DemoOfferRecord {
  id: string;
  requestId: string;
  carrierId: string;
  carrierName: string;
  carrierCompany: string | null;
  bidderRole: 'company' | 'driver';
  bidderRating: number;
  estimatedDelivery: string | null;
  vehiclePlate: string | null;
  vehicleBrandModel: string | null;
  price: number;
  amount?: number;
  currency?: AppCurrency;
  targetCurrency?: AppCurrency;
  exchangeRate?: number;
  convertedAmount?: number;
  counterPrice: number | null;
  counterBy: string | null;
  message: string | null;
  status: string;
  createdAt: string;
}

interface DemoMessageRecord {
  id: string;
  requestId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  body: string;
  createdAt: string;
}

interface DemoContractRecord {
  id: string;
  requestId: string;
  requestCode: string;
  tripCode: string | null;
  loadTitle: string;
  customerId: string;
  carrierId: string;
  price: number;
  currency?: AppCurrency;
  templateVersion: number;
  contentHtml: string;
  content: string;
  status: 'pending' | 'waiting_counterparty' | 'finalized';
  partyDetails: Partial<ContractPartyDetails>;
  customerApprovedAt: string | null;
  customerApprovedBy: string | null;
  customerApprovedIp: string | null;
  carrierApprovedAt: string | null;
  carrierApprovedBy: string | null;
  carrierApprovedIp: string | null;
  fullySignedAt: string | null;
  documentHash: string | null;
  pdfFileName: string | null;
  driverName?: string | null;
  vehiclePlate?: string | null;
  createdAt: string;
}

interface DemoVehicleRecord {
  id: string;
  vehicleCode: string;
  plate: string;
  brandModel: string | null;
  vehicleType: string | null;
  status: 'boşta' | 'seferde';
  loadCapacityKg: number | null;
  chassisNo: string | null;
  trackerDeviceNo: string | null;
}

interface DemoDriverRecord {
  id: string;
  driverCode: string;
  fullName: string;
  phone: string | null;
  phoneNormalized: string | null;
  licenseNo: string | null;
  driverEmail: string | null;
  driverUserId: string | null;
  pairedDeviceId: string | null;
  pairedAt: string | null;
  licensePhotoUrl: string | null;
  vehicleId: string | null;
  srcApproved: boolean;
  psikoteknikApproved: boolean;
  documentsVerified: boolean;
}

interface DemoAssignmentRecord {
  id: string;
  assignmentCode: string;
  requestId: string;
  requestCode: string;
  tripCode: string | null;
  vehicleId: string | null;
  vehicleCode: string | null;
  vehiclePlate: string | null;
  vehicleBrandModel: string | null;
  driverId: string | null;
  driverCode: string | null;
  driverUserId: string | null;
  driverEmail: string | null;
  driverName: string | null;
  pickupAddress: string | null;
  deliveryAddress: string | null;
  weightKg: number | null;
  status: string;
  bridgeStatus: 'bekliyor' | 'aktif' | 'tamamlandı';
  assignedAt: string;
  acceptedAt: string | null;
  notes: string | null;
}

interface DemoLiveLocationRecord {
  id: string;
  carrierId: string;
  vehicleId: string | null;
  vehiclePlate: string | null;
  driverName: string | null;
  latitude: number;
  longitude: number;
  speedKmh: number | null;
  heading: number | null;
  updatedAt: string;
}

interface DemoNotificationRecord {
  id: string;
  title: string;
  body: string;
  link: string | null;
  isRead: number;
  createdAt: string;
}

interface DemoSandboxState {
  loads: DemoLoadRecord[];
  offers: DemoOfferRecord[];
  messages: DemoMessageRecord[];
  contracts: DemoContractRecord[];
  vehicles: DemoVehicleRecord[];
  drivers: DemoDriverRecord[];
  assignments: DemoAssignmentRecord[];
  liveLocations: DemoLiveLocationRecord[];
  financeCards: FinanceCard[];
  financeTransactions: FinanceTransaction[];
  notifications: DemoNotificationRecord[];
}

function isoOffset(minutesAgo: number): string {
  return new Date(Date.now() - minutesAgo * 60_000).toISOString();
}

function isoAhead(minutesAhead: number): string {
  return new Date(Date.now() + minutesAhead * 60_000).toISOString();
}

function buildDemoContractHtml(params: {
  requestCode: string;
  title: string;
  pickupAddress: string;
  deliveryAddress: string;
  vehicleType: string;
  weightKg: number | null;
  price: number;
  currency?: AppCurrency;
  partyDetails: Partial<ContractPartyDetails>;
}): string {
  const currency = normalizeCurrency(params.currency ?? params.partyDetails.currency, 'TRY');
  const fullDetails: ContractPartyDetails = {
    contractDate: formatTurkishDate(new Date()),
    requestCode: params.requestCode,
    tripCode: params.partyDetails.tripCode || 'SFR-DEMO',
    customerTitle: params.partyDetails.customerTitle || 'Demo Müşteri',
    customerTaxId: params.partyDetails.customerTaxId || '-',
    customerMersis: params.partyDetails.customerMersis || '-',
    customerAddress: params.partyDetails.customerAddress || '-',
    customerContact: params.partyDetails.customerContact || '-',
    carrierTitle: params.partyDetails.carrierTitle || 'Demo Taşıyıcı',
    carrierTaxId: params.partyDetails.carrierTaxId || '-',
    carrierPlate: params.partyDetails.carrierPlate || '34 DEMO 01',
    carrierLicenseNo: params.partyDetails.carrierLicenseNo || 'K1-DEMO',
    carrierAddress: params.partyDetails.carrierAddress || '-',
    carrierContact: params.partyDetails.carrierContact || '-',
    carrierBankAccountHolder: params.partyDetails.carrierBankAccountHolder ?? null,
    carrierBankName: params.partyDetails.carrierBankName ?? null,
    carrierIban: params.partyDetails.carrierIban ?? null,
    pickupAddress: params.pickupAddress,
    deliveryAddress: params.deliveryAddress,
    cargoType: params.title,
    weightKg: params.weightKg ? `${params.weightKg.toLocaleString('tr-TR')} kg` : '-',
    agreedPrice: `${formatCurrency(params.price, currency)} (${formatAmountInWords(params.price, currency)})`,
    currency,
    targetDate: params.partyDetails.targetDate || formatTurkishDate(new Date()),
    paymentMethod: params.partyDetails.paymentMethod,
    paymentTerm: params.partyDetails.paymentTerm,
  };
  const { renderedHtml } = renderContractFromTemplate(DEFAULT_SERVICE_CONTRACT_HTML, fullDetails);
  return renderedHtml;
}

function createInitialSandboxState(): DemoSandboxState {
  const shipper = DEMO_PERSONAS.shipper.profile;
  const carrier = DEMO_PERSONAS.carrier.profile;
  const fleet = DEMO_PERSONAS.fleet.profile;

  const loads: DemoLoadRecord[] = [
    {
      id: 'demo-load-101',
      requestCode: 'YD-DEMO-101',
      tripCode: null,
      customerId: shipper.uid,
      assignedCarrierId: null,
      assignedDriverUserId: null,
      acceptedBidId: null,
      title: 'İstanbul (İkitelli OSB) → Ankara (OSTİM) 14 Palet Sanayi Makine Parçası',
      cargoType: 'Paletli Sanayi Ürünü',
      targetDate: new Date(Date.now() + 24 * 3600_000).toISOString().slice(0, 10),
      description:
        'Forklift ile rampadan yükleme yapılır. Resmi e-Fatura kesilecektir. Kuru yük, brandalı veya kapalı kasa.',
      vehicleType: 'tir',
      pickupAddress: 'İkitelli OSB, Başakşehir / İstanbul',
      deliveryAddress: 'OSTİM OSB, Yenimahalle / Ankara',
      pickupLat: 41.0766,
      pickupLng: 28.8021,
      deliveryLat: 39.9696,
      deliveryLng: 32.7399,
      weightKg: 18500,
      lengthCm: 1360,
      widthCm: 245,
      heightCm: 265,
      auctionDurationMinutes: 180,
      auctionEndsAt: isoAhead(145),
      auctionExtendedCount: 0,
      lastExtensionAt: null,
      finalPrice: null,
      paymentStatus: 'unpaid',
      paymentMethod: 'CREDIT_CARD',
      paymentTerm: 'UPFRONT',
      paymentReference: null,
      paidAt: null,
      pickupPin: null,
      deliveryPin: null,
      pickupVerifiedAt: null,
      deliveredAt: null,
      deliveredLat: null,
      deliveredLng: null,
      deliveryDistanceMeters: null,
      deliveryProximityWarning: null,
      podPhotoUrl: null,
      recipientName: 'Hakan Özdemir',
      recipientPhone: '+90 532 555 11 22',
      status: 'open',
      customerName: shipper.companyName || shipper.fullName || 'Demo Müşteri',
      carrierName: null,
      carrierCompany: null,
      carrierPhone: null,
      createdAt: isoOffset(95),
    },
    {
      id: 'demo-load-102',
      requestCode: 'YD-DEMO-102',
      tripCode: 'SFR-DEMO-202',
      customerId: shipper.uid,
      assignedCarrierId: fleet.uid,
      assignedDriverUserId: null,
      acceptedBidId: 'demo-offer-201',
      title: 'Kocaeli (Gebze) → İzmir (Kemalpaşa) 12 Ton Ambalaj & Koli Sevkiyatı',
      cargoType: 'Koli / Ambalaj',
      targetDate: new Date().toISOString().slice(0, 10),
      description:
        'Kurumsal onaylı Fatura +15 Gün Vadeli Havale/EFT anlaşmalı sevkiyat. Teslimatta QR/PIN doğrulama aktiftir.',
      vehicleType: 'kamyon',
      pickupAddress: 'Gebze OSB, Kocaeli',
      deliveryAddress: 'Kemalpaşa OSB, İzmir',
      pickupLat: 40.8245,
      pickupLng: 29.4314,
      deliveryLat: 38.4265,
      deliveryLng: 27.4175,
      weightKg: 12000,
      lengthCm: 720,
      widthCm: 245,
      heightCm: 260,
      auctionDurationMinutes: 120,
      auctionEndsAt: null,
      auctionExtendedCount: 0,
      lastExtensionAt: null,
      finalPrice: 28500,
      paymentStatus: 'pending_payment',
      paymentMethod: 'BANK_TRANSFER',
      paymentTerm: 'INVOICE_PLUS_15',
      paymentReference: null,
      paidAt: null,
      pickupPin: '482910',
      deliveryPin: '739154',
      pickupVerifiedAt: isoOffset(180),
      deliveredAt: null,
      deliveredLat: null,
      deliveredLng: null,
      deliveryDistanceMeters: null,
      deliveryProximityWarning: null,
      podPhotoUrl: null,
      recipientName: 'Burak Şahin',
      recipientPhone: '+90 535 222 44 88',
      status: 'in_transit',
      customerName: shipper.companyName || shipper.fullName || 'Demo Müşteri',
      carrierName: fleet.fullName,
      carrierCompany: fleet.companyName,
      carrierPhone: fleet.phone,
      createdAt: isoOffset(420),
    },
    {
      id: 'demo-load-103',
      requestCode: 'YD-DEMO-103',
      tripCode: null,
      customerId: 'demo-ext-customer-1',
      assignedCarrierId: null,
      assignedDriverUserId: null,
      acceptedBidId: null,
      title: 'Ankara (Sincan) → İstanbul (Tuzla) Dönüş Yükü — 9 Ton Yedek Parça',
      cargoType: 'Otomotiv Yedek Parça',
      targetDate: new Date(Date.now() + 18 * 3600_000).toISOString().slice(0, 10),
      description:
        'Ankara çıkışlı İstanbul Anadolu Yakası dönüş yükü. Kredi kartı ile Yük Deposu Güvencesi (Escrow) ödemeli.',
      vehicleType: 'kamyon',
      pickupAddress: 'Sincan OSB, Ankara',
      deliveryAddress: 'Tuzla Deri OSB, İstanbul',
      pickupLat: 39.974,
      pickupLng: 32.583,
      deliveryLat: 40.876,
      deliveryLng: 29.381,
      weightKg: 9200,
      lengthCm: 700,
      widthCm: 240,
      heightCm: 240,
      auctionDurationMinutes: 240,
      auctionEndsAt: isoAhead(210),
      auctionExtendedCount: 0,
      lastExtensionAt: null,
      finalPrice: null,
      paymentStatus: 'unpaid',
      paymentMethod: 'CREDIT_CARD',
      paymentTerm: 'UPFRONT',
      paymentReference: null,
      paidAt: null,
      pickupPin: null,
      deliveryPin: null,
      pickupVerifiedAt: null,
      deliveredAt: null,
      deliveredLat: null,
      deliveredLng: null,
      deliveryDistanceMeters: null,
      deliveryProximityWarning: null,
      podPhotoUrl: null,
      recipientName: 'Kemal Arslan',
      recipientPhone: '+90 532 888 99 00',
      status: 'open',
      customerName: 'Başkent Otomotiv A.Ş. (Demo)',
      carrierName: null,
      carrierCompany: null,
      carrierPhone: null,
      createdAt: isoOffset(55),
    },
    {
      id: 'demo-load-104',
      requestCode: 'YD-DEMO-104',
      tripCode: null,
      customerId: 'demo-ext-customer-2',
      assignedCarrierId: null,
      assignedDriverUserId: null,
      acceptedBidId: null,
      title: 'Bursa (Nilüfer) → Mersin (Serbest Bölge) 22 Ton Tekstil Rulosu',
      cargoType: 'Tekstil / İplik',
      targetDate: new Date(Date.now() + 36 * 3600_000).toISOString().slice(0, 10),
      description:
        'Teslim anında peşin Havale/EFT ile ödeme. Resmi faturalı taşıma.',
      vehicleType: 'tir',
      pickupAddress: 'Nilüfer OSB, Bursa',
      deliveryAddress: 'Mersin Serbest Bölge, Akdeniz / Mersin',
      pickupLat: 40.231,
      pickupLng: 28.947,
      deliveryLat: 36.801,
      deliveryLng: 34.655,
      weightKg: 22000,
      lengthCm: 1360,
      widthCm: 245,
      heightCm: 270,
      auctionDurationMinutes: 180,
      auctionEndsAt: isoAhead(165),
      auctionExtendedCount: 0,
      lastExtensionAt: null,
      finalPrice: null,
      paymentStatus: 'unpaid',
      paymentMethod: 'BANK_TRANSFER',
      paymentTerm: 'ON_DELIVERY',
      paymentReference: null,
      paidAt: null,
      pickupPin: null,
      deliveryPin: null,
      pickupVerifiedAt: null,
      deliveredAt: null,
      deliveredLat: null,
      deliveredLng: null,
      deliveryDistanceMeters: null,
      deliveryProximityWarning: null,
      podPhotoUrl: null,
      recipientName: 'Elif Çelik',
      recipientPhone: '+90 533 777 66 55',
      status: 'open',
      customerName: 'Uludağ Tekstil San. Tic. A.Ş. (Demo)',
      carrierName: null,
      carrierCompany: null,
      carrierPhone: null,
      createdAt: isoOffset(35),
    },
    {
      id: 'demo-load-105',
      requestCode: 'YD-DEMO-105',
      tripCode: 'SFR-DEMO-205',
      customerId: shipper.uid,
      assignedCarrierId: carrier.uid,
      assignedDriverUserId: carrier.uid,
      acceptedBidId: 'demo-offer-205',
      title: 'İstanbul (Hadımköy) → Bursa (Gemlik) 3.5 Ton Elektronik Ekipman',
      cargoType: 'Elektronik / Koli',
      targetDate: new Date().toISOString().slice(0, 10),
      description:
        'Kapalı kasa kamyonet ile kapıdan kapıya hızlı teslimat. Kredi kartı Escrow ödemesi onaylandı.',
      vehicleType: 'kamyonet',
      pickupAddress: 'Hadımköy Sanayi Sitesi, Arnavutköy / İstanbul',
      deliveryAddress: 'Gemlik Liman Yolu, Bursa',
      pickupLat: 41.158,
      pickupLng: 28.622,
      deliveryLat: 40.431,
      deliveryLng: 29.156,
      weightKg: 3500,
      lengthCm: 420,
      widthCm: 210,
      heightCm: 220,
      auctionDurationMinutes: 90,
      auctionEndsAt: null,
      auctionExtendedCount: 0,
      lastExtensionAt: null,
      finalPrice: 11800,
      paymentStatus: 'escrow_held',
      paymentMethod: 'CREDIT_CARD',
      paymentTerm: 'UPFRONT',
      paymentReference: 'DEMO-ESC-205',
      paidAt: isoOffset(150),
      pickupPin: '619402',
      deliveryPin: '842519',
      pickupVerifiedAt: null,
      deliveredAt: null,
      deliveredLat: null,
      deliveredLng: null,
      deliveryDistanceMeters: null,
      deliveryProximityWarning: null,
      podPhotoUrl: null,
      recipientName: 'Caner Aydın',
      recipientPhone: '+90 536 333 12 90',
      status: 'assigned',
      customerName: shipper.companyName || shipper.fullName || 'Demo Müşteri',
      carrierName: carrier.fullName,
      carrierCompany: carrier.companyName,
      carrierPhone: carrier.phone,
      createdAt: isoOffset(260),
    },
  ];

  const offers: DemoOfferRecord[] = [
    {
      id: 'demo-offer-101a',
      requestId: 'demo-load-101',
      carrierId: fleet.uid,
      carrierName: fleet.fullName || 'Selin Demir (Demo)',
      carrierCompany: fleet.companyName,
      bidderRole: 'company',
      bidderRating: 4.96,
      estimatedDelivery: 'Yarın 14:00',
      vehiclePlate: '34 MRX 418',
      vehicleBrandModel: 'Mercedes-Benz Actros 1848 (Tır)',
      price: 31500,
      counterPrice: null,
      counterBy: null,
      message: 'K1 yetki belgeli, GPS takipli özmal tırımız İkitelli çıkışına hazırdır.',
      status: 'pending',
      createdAt: isoOffset(60),
    },
    {
      id: 'demo-offer-101b',
      requestId: 'demo-load-101',
      carrierId: carrier.uid,
      carrierName: carrier.fullName || 'Mehmet Kaya (Demo)',
      carrierCompany: carrier.companyName,
      bidderRole: 'driver',
      bidderRating: 4.92,
      estimatedDelivery: 'Yarın 15:30',
      vehiclePlate: '41 KY 904',
      vehicleBrandModel: 'Ford F-Max 500 (Tır)',
      price: 29900,
      counterPrice: null,
      counterBy: null,
      message: 'SRC + Psikoteknik belgelerim onaylı, bugün yüklemeye hazırım.',
      status: 'pending',
      createdAt: isoOffset(30),
    },
    {
      id: 'demo-offer-201',
      requestId: 'demo-load-102',
      carrierId: fleet.uid,
      carrierName: fleet.fullName || 'Selin Demir (Demo)',
      carrierCompany: fleet.companyName,
      bidderRole: 'company',
      bidderRating: 4.96,
      estimatedDelivery: 'Bugün 18:00',
      vehiclePlate: '34 MRX 522',
      vehicleBrandModel: 'Volvo FH 460',
      price: 28500,
      counterPrice: null,
      counterBy: null,
      message: 'Fatura +15 gün vade koşulu tarafımızca onaylanmıştır.',
      status: 'accepted',
      createdAt: isoOffset(390),
    },
    {
      id: 'demo-offer-205',
      requestId: 'demo-load-105',
      carrierId: carrier.uid,
      carrierName: carrier.fullName || 'Mehmet Kaya (Demo)',
      carrierCompany: carrier.companyName,
      bidderRole: 'driver',
      bidderRating: 4.92,
      estimatedDelivery: 'Bugün 16:30',
      vehiclePlate: '41 KY 904',
      vehicleBrandModel: 'Iveco Daily Kapalı Kasa',
      price: 11800,
      counterPrice: null,
      counterBy: null,
      message: 'Kapalı kasa araçla sigortalı taşıma.',
      status: 'accepted',
      createdAt: isoOffset(210),
    },
  ];

  const contract102Party: Partial<ContractPartyDetails> = {
    customerTitle: shipper.companyName || shipper.fullName || 'Anadolu Sanayi A.Ş.',
    customerTaxId: shipper.taxNo || '1234567890',
    customerAddress: shipper.address || 'Başakşehir / İstanbul',
    carrierTitle: fleet.companyName || fleet.fullName || 'Marmara Ekspres Lojistik A.Ş.',
    carrierTaxId: fleet.taxNo || '8901234567',
    carrierAddress: fleet.address || 'Tuzla / İstanbul',
    carrierBankName: fleet.bankName || 'Türkiye İş Bankası',
    carrierBankAccountHolder: fleet.bankAccountHolder || 'Marmara Ekspres Lojistik A.Ş.',
    carrierIban: fleet.iban || 'TR640006400000112345678901',
    paymentMethod: 'BANK_TRANSFER',
    paymentTerm: 'INVOICE_PLUS_15',
  };

  const contract105Party: Partial<ContractPartyDetails> = {
    customerTitle: shipper.companyName || shipper.fullName || 'Anadolu Sanayi A.Ş.',
    customerTaxId: shipper.taxNo || '1234567890',
    customerAddress: shipper.address || 'Başakşehir / İstanbul',
    carrierTitle: carrier.companyName || carrier.fullName || 'Mehmet Kaya',
    carrierTaxId: carrier.taxNo || '3456789012',
    carrierAddress: carrier.address || 'Gebze / Kocaeli',
    carrierBankName: carrier.bankName || 'T.C. Ziraat Bankası',
    carrierBankAccountHolder: carrier.bankAccountHolder || 'Mehmet Kaya',
    carrierIban: carrier.iban || 'TR330001001234567890123456',
    paymentMethod: 'CREDIT_CARD',
    paymentTerm: 'UPFRONT',
  };

  const contracts: DemoContractRecord[] = [
    {
      id: 'demo-contract-102',
      requestId: 'demo-load-102',
      requestCode: 'YD-DEMO-102',
      tripCode: 'SFR-DEMO-202',
      loadTitle: loads[1].title,
      customerId: shipper.uid,
      carrierId: fleet.uid,
      price: 28500,
      templateVersion: 2,
      contentHtml: buildDemoContractHtml({
        requestCode: 'YD-DEMO-102',
        title: loads[1].title,
        pickupAddress: loads[1].pickupAddress,
        deliveryAddress: loads[1].deliveryAddress,
        vehicleType: loads[1].vehicleType,
        weightKg: loads[1].weightKg,
        price: 28500,
        partyDetails: contract102Party,
      }),
      content:
        'Demo Önizleme Hizmet Sözleşmesi — Gebze OSB → Kemalpaşa OSB (Fatura +15 Gün Vadeli Havale/EFT)',
      status: 'waiting_counterparty',
      partyDetails: contract102Party,
      customerApprovedAt: isoOffset(360),
      customerApprovedBy: shipper.uid,
      customerApprovedIp: 'Demo Önizleme Oturumu',
      carrierApprovedAt: null,
      carrierApprovedBy: null,
      carrierApprovedIp: null,
      fullySignedAt: null,
      documentHash: null,
      pdfFileName: 'YD-DEMO-102_sozlesme.pdf',
      driverName: 'Orhan Karaca',
      vehiclePlate: '34 MRX 522',
      createdAt: isoOffset(380),
    },
    {
      id: 'demo-contract-105',
      requestId: 'demo-load-105',
      requestCode: 'YD-DEMO-105',
      tripCode: 'SFR-DEMO-205',
      loadTitle: loads[4].title,
      customerId: shipper.uid,
      carrierId: carrier.uid,
      price: 11800,
      templateVersion: 2,
      contentHtml: buildDemoContractHtml({
        requestCode: 'YD-DEMO-105',
        title: loads[4].title,
        pickupAddress: loads[4].pickupAddress,
        deliveryAddress: loads[4].deliveryAddress,
        vehicleType: loads[4].vehicleType,
        weightKg: loads[4].weightKg,
        price: 11800,
        partyDetails: contract105Party,
      }),
      content:
        'Demo Önizleme Hizmet Sözleşmesi — Hadımköy → Gemlik (Kredi Kartı Escrow Güvencesi)',
      status: 'pending',
      partyDetails: contract105Party,
      customerApprovedAt: null,
      customerApprovedBy: null,
      customerApprovedIp: null,
      carrierApprovedAt: null,
      carrierApprovedBy: null,
      carrierApprovedIp: null,
      fullySignedAt: null,
      documentHash: null,
      pdfFileName: 'YD-DEMO-105_sozlesme.pdf',
      driverName: carrier.fullName,
      vehiclePlate: '41 KY 904',
      createdAt: isoOffset(200),
    },
  ];

  const vehicles: DemoVehicleRecord[] = [
    {
      id: 'demo-veh-1',
      vehicleCode: 'ARC-DEMO-01',
      plate: '34 MRX 418',
      brandModel: 'Mercedes-Benz Actros 1848 (Tır)',
      vehicleType: 'tir',
      status: 'boşta',
      loadCapacityKg: 24000,
      chassisNo: 'WDB9634031L998811',
      trackerDeviceNo: 'GPS-TR-418',
    },
    {
      id: 'demo-veh-2',
      vehicleCode: 'ARC-DEMO-02',
      plate: '34 MRX 522',
      brandModel: 'Volvo FH 460 (Kamyon)',
      vehicleType: 'kamyon',
      status: 'seferde',
      loadCapacityKg: 15000,
      chassisNo: 'YV2RT40A2LB774422',
      trackerDeviceNo: 'GPS-TR-522',
    },
    {
      id: 'demo-veh-3',
      vehicleCode: 'ARC-DEMO-03',
      plate: '41 KY 904',
      brandModel: 'Ford F-Max 500 (Tır)',
      vehicleType: 'tir',
      status: 'boşta',
      loadCapacityKg: 22000,
      chassisNo: 'NM0KXXTTGK990041',
      trackerDeviceNo: 'GPS-TR-904',
    },
  ];

  const drivers: DemoDriverRecord[] = [
    {
      id: 'demo-drv-1',
      driverCode: 'DRV-MRX-01',
      fullName: 'Orhan Karaca',
      phone: '+90 534 210 44 12',
      phoneNormalized: '+905342104412',
      licenseNo: 'CE-892410',
      driverEmail: 'orhan.karaca@marmaraekspres.demo',
      driverUserId: null,
      pairedDeviceId: 'DEV-ORHAN-01',
      pairedAt: isoOffset(1440),
      licensePhotoUrl: null,
      vehicleId: 'demo-veh-2',
      srcApproved: true,
      psikoteknikApproved: true,
      documentsVerified: true,
    },
    {
      id: 'demo-drv-2',
      driverCode: 'DRV-MRX-02',
      fullName: 'Mustafa Koç',
      phone: '+90 535 612 78 30',
      phoneNormalized: '+905356127830',
      licenseNo: 'CE-771204',
      driverEmail: 'mustafa.koc@marmaraekspres.demo',
      driverUserId: null,
      pairedDeviceId: 'DEV-MUSTAFA-02',
      pairedAt: isoOffset(2880),
      licensePhotoUrl: null,
      vehicleId: 'demo-veh-1',
      srcApproved: true,
      psikoteknikApproved: true,
      documentsVerified: true,
    },
  ];

  const assignments: DemoAssignmentRecord[] = [
    {
      id: 'demo-asgn-1',
      assignmentCode: 'ATN-DEMO-202',
      requestId: 'demo-load-102',
      requestCode: 'YD-DEMO-102',
      tripCode: 'SFR-DEMO-202',
      vehicleId: 'demo-veh-2',
      vehicleCode: 'ARC-DEMO-02',
      vehiclePlate: '34 MRX 522',
      vehicleBrandModel: 'Volvo FH 460 (Kamyon)',
      driverId: 'demo-drv-1',
      driverCode: 'DRV-MRX-01',
      driverUserId: null,
      driverEmail: 'orhan.karaca@marmaraekspres.demo',
      driverName: 'Orhan Karaca',
      pickupAddress: 'Gebze OSB, Kocaeli',
      deliveryAddress: 'Kemalpaşa OSB, İzmir',
      weightKg: 12000,
      status: 'in_transit',
      bridgeStatus: 'aktif',
      assignedAt: isoOffset(300),
      acceptedAt: isoOffset(285),
      notes: 'İzmir otoyolu üzerinden planlı teslimat.',
    },
  ];

  const liveLocations: DemoLiveLocationRecord[] = [
    {
      id: 'demo-loc-1',
      carrierId: fleet.uid,
      vehicleId: 'demo-veh-2',
      vehiclePlate: '34 MRX 522',
      driverName: 'Orhan Karaca',
      latitude: 39.6484,
      longitude: 27.8826,
      speedKmh: 82,
      heading: 215,
      updatedAt: isoOffset(2),
    },
    {
      id: 'demo-loc-2',
      carrierId: carrier.uid,
      vehicleId: 'demo-veh-3',
      vehiclePlate: '41 KY 904',
      driverName: carrier.fullName,
      latitude: 40.7992,
      longitude: 29.4307,
      speedKmh: 64,
      heading: 180,
      updatedAt: isoOffset(4),
    },
  ];

  const nowIso = new Date().toISOString();
  const todayDate = nowIso.slice(0, 10);
  const financeCards: FinanceCard[] = [
    {
      cardId: 'demo-card-master',
      ownerId: fleet.uid,
      parentCardId: null,
      cardType: 'COMPANY_MASTER',
      title: 'Marmara Ekspres Ana Kasa (Demo)',
      plateNumber: null,
      driverId: null,
      totalIncome: 468500,
      totalExpense: 125700,
      netBalance: 342800,
      createdAt: isoOffset(43200),
      updatedAt: nowIso,
    },
    {
      cardId: 'demo-card-veh-1',
      ownerId: fleet.uid,
      parentCardId: 'demo-card-master',
      cardType: 'VEHICLE',
      title: '34 MRX 418 · Actros 1848',
      plateNumber: '34 MRX 418',
      driverId: null,
      totalIncome: 248000,
      totalExpense: 68400,
      netBalance: 179600,
      createdAt: isoOffset(43200),
      updatedAt: nowIso,
    },
    {
      cardId: 'demo-card-veh-2',
      ownerId: fleet.uid,
      parentCardId: 'demo-card-master',
      cardType: 'VEHICLE',
      title: '34 MRX 522 · Volvo FH 460',
      plateNumber: '34 MRX 522',
      driverId: null,
      totalIncome: 220500,
      totalExpense: 57300,
      netBalance: 163200,
      createdAt: isoOffset(43200),
      updatedAt: nowIso,
    },
    {
      cardId: 'demo-card-drv-1',
      ownerId: fleet.uid,
      parentCardId: 'demo-card-master',
      cardType: 'DRIVER',
      title: 'Orhan Karaca (Sürücü Harcırah)',
      plateNumber: null,
      driverId: 'demo-drv-1',
      totalIncome: 0,
      totalExpense: 14200,
      netBalance: -14200,
      createdAt: isoOffset(43200),
      updatedAt: nowIso,
    },
    {
      cardId: 'demo-card-solo',
      ownerId: carrier.uid,
      parentCardId: null,
      cardType: 'SOLO_DRIVER',
      title: '41 KY 904 · Bağımsız Taşıyıcı Kasası (Demo)',
      plateNumber: '41 KY 904',
      driverId: carrier.uid,
      totalIncome: 82500,
      totalExpense: 33750,
      netBalance: 48750,
      createdAt: isoOffset(20000),
      updatedAt: nowIso,
    },
  ];

  const tx1 = calculateVatBreakdown(28500, 20);
  const tx2 = calculateVatBreakdown(9800, 20);
  const tx3 = calculateVatBreakdown(2450, 20);
  const tx4 = calculateVatBreakdown(11800, 20);
  const tx5 = calculateVatBreakdown(3600, 20);

  const financeTransactions: FinanceTransaction[] = [
    {
      txId: 'demo-tx-1',
      ownerId: fleet.uid,
      cardId: 'demo-card-veh-2',
      vehicleCardId: 'demo-card-veh-2',
      driverCardId: null,
      shipmentId: 'demo-load-102',
      type: 'INCOME',
      source: 'PLATFORM_SETTLEMENT',
      category: 'Platform İhale Geliri (Net)',
      amount: 28500,
      vatRate: 20,
      vatAmount: tx1.vatAmount,
      netAmount: tx1.netAmount,
      transactionDate: todayDate,
      odometerKm: 284500,
      receiptUrl: null,
      status: 'APPROVED',
      description: 'YD-DEMO-102 Gebze → İzmir kurumsal faturalı navlun geliri',
      submittedByUid: fleet.uid,
      submittedByName: fleet.fullName,
      approvedAt: isoOffset(120),
      createdAt: isoOffset(120),
      updatedAt: isoOffset(120),
    },
    {
      txId: 'demo-tx-2',
      ownerId: fleet.uid,
      cardId: 'demo-card-veh-2',
      vehicleCardId: 'demo-card-veh-2',
      driverCardId: 'demo-card-drv-1',
      shipmentId: 'demo-load-102',
      type: 'EXPENSE',
      source: 'MANUAL_ENTRY',
      category: 'Akaryakıt (Motorin/Benzin)',
      amount: 9800,
      vatRate: 20,
      vatAmount: tx2.vatAmount,
      netAmount: tx2.netAmount,
      transactionDate: todayDate,
      odometerKm: 284710,
      receiptUrl: null,
      status: 'APPROVED',
      description: 'Bursa Oksijen istasyonu motorin alımı (e-Arşiv fiş)',
      submittedByUid: 'demo-drv-1',
      submittedByName: 'Orhan Karaca',
      approvedAt: isoOffset(90),
      createdAt: isoOffset(95),
      updatedAt: isoOffset(90),
    },
    {
      txId: 'demo-tx-3',
      ownerId: fleet.uid,
      cardId: 'demo-card-veh-1',
      vehicleCardId: 'demo-card-veh-1',
      driverCardId: 'demo-card-drv-1',
      shipmentId: null,
      type: 'EXPENSE',
      source: 'MANUAL_ENTRY',
      category: 'HGS / OGS / Köprü / Otoyol',
      amount: 2450,
      vatRate: 20,
      vatAmount: tx3.vatAmount,
      netAmount: tx3.netAmount,
      transactionDate: todayDate,
      odometerKm: null,
      receiptUrl: null,
      status: 'PENDING_APPROVAL',
      description: 'Osmangazi Köprüsü & İstanbul-İzmir otoyol geçişi (Onay bekliyor)',
      submittedByUid: 'demo-drv-1',
      submittedByName: 'Orhan Karaca',
      approvedAt: null,
      createdAt: isoOffset(25),
      updatedAt: isoOffset(25),
    },
    {
      txId: 'demo-tx-4',
      ownerId: carrier.uid,
      cardId: 'demo-card-solo',
      vehicleCardId: 'demo-card-solo',
      driverCardId: null,
      shipmentId: 'demo-load-105',
      type: 'INCOME',
      source: 'PLATFORM_SETTLEMENT',
      category: 'Platform İhale Geliri (Net)',
      amount: 11800,
      vatRate: 20,
      vatAmount: tx4.vatAmount,
      netAmount: tx4.netAmount,
      transactionDate: todayDate,
      odometerKm: 192300,
      receiptUrl: null,
      status: 'APPROVED',
      description: 'YD-DEMO-105 Hadımköy → Gemlik taşıma hakedişi',
      submittedByUid: carrier.uid,
      submittedByName: carrier.fullName,
      approvedAt: isoOffset(80),
      createdAt: isoOffset(80),
      updatedAt: isoOffset(80),
    },
    {
      txId: 'demo-tx-5',
      ownerId: carrier.uid,
      cardId: 'demo-card-solo',
      vehicleCardId: 'demo-card-solo',
      driverCardId: null,
      shipmentId: 'demo-load-105',
      type: 'EXPENSE',
      source: 'MANUAL_ENTRY',
      category: 'Akaryakıt (Motorin/Benzin)',
      amount: 3600,
      vatRate: 20,
      vatAmount: tx5.vatAmount,
      netAmount: tx5.netAmount,
      transactionDate: todayDate,
      odometerKm: 192420,
      receiptUrl: null,
      status: 'APPROVED',
      description: 'Gebze istasyonu yakıt ikmali',
      submittedByUid: carrier.uid,
      submittedByName: carrier.fullName,
      approvedAt: isoOffset(60),
      createdAt: isoOffset(60),
      updatedAt: isoOffset(60),
    },
  ];

  const notifications: DemoNotificationRecord[] = [
    {
      id: 'demo-notif-1',
      title: 'Kayıtsız Demo Modu Aktif',
      body: 'Tüm ilan, teklif, filo ve finans ekranlarını gerçek veritabanına dokunmadan güvenle test edebilirsiniz.',
      link: '/panel',
      isRead: 0,
      createdAt: isoOffset(1),
    },
    {
      id: 'demo-notif-2',
      title: 'Yeni Ters İhale Teklifi · YD-DEMO-101',
      body: 'İstanbul → Ankara yükü için 29.900 ₺ rekabetçi teklif geldi.',
      link: '/gelen-teklifler',
      isRead: 0,
      createdAt: isoOffset(20),
    },
  ];

  return {
    loads,
    offers,
    messages: [
      {
        id: 'demo-msg-1',
        requestId: 'demo-load-101',
        senderId: carrier.uid,
        senderName: carrier.fullName || 'Mehmet Kaya (Demo)',
        senderRole: 'surucu',
        body: 'Merhaba, rampa yüklemesi sabah 09:00 itibarıyla uygun mudur?',
        createdAt: isoOffset(25),
      },
    ],
    contracts,
    vehicles,
    drivers,
    assignments,
    liveLocations,
    financeCards,
    financeTransactions,
    notifications,
  };
}

function loadSandboxState(): DemoSandboxState {
  if (typeof window === 'undefined') return createInitialSandboxState();
  try {
    const raw = window.sessionStorage.getItem(DEMO_SANDBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoSandboxState;
      if (parsed && Array.isArray(parsed.loads) && Array.isArray(parsed.offers)) {
        return parsed;
      }
    }
  } catch {
    // fallback to fresh state
  }
  const fresh = createInitialSandboxState();
  saveSandboxState(fresh);
  return fresh;
}

function saveSandboxState(state: DemoSandboxState): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(DEMO_SANDBOX_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

function toIsoSafe(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

/**
 * Silently reads active open loads from Firestore if anonymous auth succeeded,
 * so Demo Carrier/Fleet users & the AI Assistant can also discover live open routes.
 * Never throws or writes to Firestore.
 */
async function readLiveOpenLoadsReadOnly(): Promise<DemoLoadRecord[]> {
  try {
    const ready = await ensureFirebaseReady();
    if (!ready) return [];
    const auth = getFirebaseAuthOrNull();
    if (!auth?.currentUser) return [];
    const db = getFirestoreDb();
    const snap = await getDocs(
      query(collection(db, 'load_requests'), where('status', '==', 'open'), limit(20))
    );
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        requestCode: String(data.requestCode ?? d.id.slice(0, 8).toUpperCase()),
        tripCode: data.tripCode ? String(data.tripCode) : null,
        customerId: String(data.customerId ?? 'live-customer'),
        assignedCarrierId: data.assignedCarrierId ? String(data.assignedCarrierId) : null,
        assignedDriverUserId: data.assignedDriverUserId ? String(data.assignedDriverUserId) : null,
        acceptedBidId: data.acceptedBidId ? String(data.acceptedBidId) : null,
        title: String(data.title ?? 'Açık Yük İlanı'),
        cargoType: data.cargoType ? String(data.cargoType) : null,
        targetDate: data.targetDate ? String(data.targetDate) : null,
        description: data.description ? String(data.description) : null,
        vehicleType: String(data.vehicleType ?? 'kamyon'),
        pickupAddress: String(data.pickupAddress ?? ''),
        deliveryAddress: String(data.deliveryAddress ?? ''),
        pickupLat: typeof data.pickupLat === 'number' ? data.pickupLat : null,
        pickupLng: typeof data.pickupLng === 'number' ? data.pickupLng : null,
        deliveryLat: typeof data.deliveryLat === 'number' ? data.deliveryLat : null,
        deliveryLng: typeof data.deliveryLng === 'number' ? data.deliveryLng : null,
        weightKg: typeof data.weightKg === 'number' ? data.weightKg : null,
        lengthCm: typeof data.lengthCm === 'number' ? data.lengthCm : null,
        widthCm: typeof data.widthCm === 'number' ? data.widthCm : null,
        heightCm: typeof data.heightCm === 'number' ? data.heightCm : null,
        auctionDurationMinutes:
          typeof data.auctionDurationMinutes === 'number' ? data.auctionDurationMinutes : null,
        auctionEndsAt: data.auctionEndsAt ? toIsoSafe(data.auctionEndsAt) : null,
        auctionExtendedCount:
          typeof data.auctionExtendedCount === 'number' ? data.auctionExtendedCount : 0,
        lastExtensionAt: data.lastExtensionAt ? toIsoSafe(data.lastExtensionAt) : null,
        finalPrice: typeof data.finalPrice === 'number' ? data.finalPrice : null,
        budgetAmount: typeof data.budgetAmount === 'number' ? data.budgetAmount : null,
        currency: normalizeCurrency(data.currency, 'TRY'),
        paymentStatus: data.paymentStatus ? String(data.paymentStatus) : 'unpaid',
        paymentMethod: data.paymentMethod ? String(data.paymentMethod) : 'CREDIT_CARD',
        paymentTerm: data.paymentTerm ? String(data.paymentTerm) : 'UPFRONT',
        paymentReference: null,
        paidAt: null,
        pickupPin: null,
        deliveryPin: null,
        pickupVerifiedAt: null,
        deliveredAt: null,
        deliveredLat: null,
        deliveredLng: null,
        deliveryDistanceMeters: null,
        deliveryProximityWarning: null,
        podPhotoUrl: null,
        recipientName: null,
        recipientPhone: null,
        status: 'open',
        customerName: String(data.customerName ?? 'Doğrulanmış Yük Veren'),
        carrierName: null,
        carrierCompany: null,
        carrierPhone: null,
        createdAt: toIsoSafe(data.createdAt),
        isLiveReadOnly: true,
      };
    });
  } catch {
    return [];
  }
}

function decorateLoadWithStats(load: DemoLoadRecord, offers: DemoOfferRecord[]) {
  const loadOffers = offers.filter(
    (o) => o.requestId === load.id && o.status !== 'rejected' && o.status !== 'withdrawn'
  );
  const prices = loadOffers
    .map((o) => (typeof o.convertedAmount === 'number' && o.convertedAmount > 0 ? o.convertedAmount : o.price))
    .filter((p) => Number.isFinite(p) && p > 0);
  return {
    ...load,
    currency: normalizeCurrency(load.currency, 'TRY'),
    offerCount: loadOffers.length,
    lowestOffer: prices.length > 0 ? Math.min(...prices) : null,
  };
}

function buildRankedOffers(offers: DemoOfferRecord[]) {
  const ranked = sortBidsReverseAuction(
    offers.map((o) => ({
      ...o,
      amount: o.amount ?? o.price,
      convertedAmount: o.convertedAmount ?? o.price,
      bidder_rating: o.bidderRating ?? 4.8,
      created_at: o.createdAt,
    }))
  );
  return ranked.map((r, idx) => ({
    ...r,
    rank: idx + 1,
    isBestPrice: idx === 0,
  }));
}

function recomputeCardBalances(cards: FinanceCard[], txs: FinanceTransaction[]): FinanceCard[] {
  const approved = txs.filter((t) => t.status === 'APPROVED');
  return cards.map((card) => {
    const relevant =
      card.cardType === 'COMPANY_MASTER'
        ? approved.filter((t) => t.ownerId === card.ownerId)
        : approved.filter(
            (t) =>
              t.cardId === card.cardId ||
              t.vehicleCardId === card.cardId ||
              t.driverCardId === card.cardId
          );
    const inc = round2(
      relevant.filter((t) => t.type === 'INCOME').reduce((sum, t) => sum + t.amount, 0)
    );
    const exp = round2(
      relevant
        .filter((t) => t.type === 'EXPENSE' || t.type === 'ADVANCE')
        .reduce((sum, t) => sum + t.amount, 0)
    );
    // Keep realistic seeded baseline totals + newly added demo transactions
    const totalIncome = Math.max(card.totalIncome, inc);
    const totalExpense = Math.max(card.totalExpense, exp);
    return {
      ...card,
      totalIncome,
      totalExpense,
      netBalance: round2(totalIncome - totalExpense),
    };
  });
}

function getDemoSessionOrThrow(): DemoSessionRecord {
  const session = getStoredDemoSession();
  if (!session) {
    throw new Error('Aktif demo oturumu bulunamadı.');
  }
  return session;
}

function randomSixDigitPin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function handleDemoApiFetch<T>(
  rawPath: string,
  options: RequestInit = {}
): Promise<T> {
  const session = getDemoSessionOrThrow();
  const profile = session.profile;
  const uid = profile.uid;
  const state = loadSandboxState();

  const method = (options.method || 'GET').toUpperCase();
  const url = new URL(rawPath, window.location.origin);
  const pathname = url.pathname;
  const search = url.searchParams;
  const body =
    typeof options.body === 'string' && options.body.trim()
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : {};

  // ---- BLOCK ALL ADMIN WRITES IN DEMO MODE ----
  if (pathname.startsWith('/api/admin')) {
    if (method !== 'GET') {
      throw new Error(
        'Demo modunda yönetici kayıtları değiştirilemez. Gerçek yetki ve işlemler için kurumsal hesap oluşturabilirsiniz.'
      );
    }
    if (pathname === '/api/admin/overview') {
      return {
        totalUsers: 124,
        totalShippers: 78,
        totalCarriers: 46,
        openLoads: state.loads.filter((l) => l.status === 'open').length,
        activeShipments: state.loads.filter((l) => l.status === 'in_transit' || l.status === 'assigned').length,
        completedLoads: state.loads.filter((l) => l.status === 'completed').length,
        totalOffers: state.offers.length,
        totalVolumeTry: 1485000,
        demoReadOnly: true,
      } as unknown as T;
    }
    return ([] as unknown) as T;
  }

  // ---- AUTH & PROFILE ----
  if (pathname === '/api/auth/me' && method === 'GET') {
    return profile as unknown as T;
  }

  if (pathname === '/api/auth/profile' && (method === 'PUT' || method === 'PATCH' || method === 'POST')) {
    const patch: Record<string, unknown> = {};
    const fields = [
      'fullName',
      'phone',
      'companyName',
      'taxNo',
      'taxOffice',
      'address',
      'bankAccountHolder',
      'bankName',
      'iban',
      'taxCertificateFileName',
      'taxCertificateUploadedAt',
    ];
    for (const f of fields) {
      if (body[f] !== undefined) patch[f] = body[f];
    }
    const updated = updateStoredDemoProfile(patch);
    return (updated?.profile ?? profile) as unknown as T;
  }

  // ---- NOTIFICATIONS ----
  if (pathname === '/api/notifications' && method === 'GET') {
    const unreadCount = state.notifications.filter((n) => n.isRead === 0).length;
    return { unreadCount, items: state.notifications } as unknown as T;
  }

  if (pathname === '/api/notifications/read' && method === 'POST') {
    const targetId = typeof body.id === 'string' ? body.id : null;
    state.notifications = state.notifications.map((n) =>
      !targetId || n.id === targetId ? { ...n, isRead: 1 } : n
    );
    saveSandboxState(state);
    return { ok: true } as unknown as T;
  }

  // ---- PUBLIC LOADS ----
  if (pathname === '/api/public/loads' && method === 'GET') {
    const liveOpen = await readLiveOpenLoadsReadOnly();
    const merged = [...state.loads, ...liveOpen.filter((l) => !state.loads.some((s) => s.id === l.id))];
    return merged
      .filter((l) => ['open', 'assigned', 'in_transit'].includes(l.status))
      .map((l) => ({
        id: l.id,
        title: l.title,
        vehicleType: l.vehicleType,
        pickupAddress: l.pickupAddress,
        deliveryAddress: l.deliveryAddress,
        weightKg: l.weightKg,
        status: l.status,
        createdAt: l.createdAt,
      })) as unknown as T;
  }

  if (pathname === '/api/public/leads' && method === 'POST') {
    return { ok: true, id: `demo-lead-${Date.now()}`, demoSimulated: true } as unknown as T;
  }

  // ---- DASHBOARD SUMMARY ----
  if (pathname === '/api/dashboard/summary' && method === 'GET') {
    const myLoads = state.loads.filter((l) => l.customerId === uid);
    const activeShipments = state.loads
      .filter(
        (l) =>
          (l.status === 'assigned' || l.status === 'in_transit') &&
          (session.persona === 'shipper'
            ? l.customerId === uid
            : l.assignedCarrierId === uid || session.persona === 'fleet')
      )
      .map((l) => {
        const loc = state.liveLocations.find((ll) => ll.carrierId === l.assignedCarrierId) ?? state.liveLocations[0] ?? null;
        return {
          id: l.id,
          requestCode: l.requestCode,
          tripCode: l.tripCode,
          title: l.title,
          vehicleType: l.vehicleType,
          pickupAddress: l.pickupAddress,
          deliveryAddress: l.deliveryAddress,
          status: l.status,
          liveLocation: loc
            ? {
                carrierId: loc.carrierId,
                latitude: loc.latitude,
                longitude: loc.longitude,
                speedKmh: loc.speedKmh,
                updatedAt: loc.updatedAt,
              }
            : null,
        };
      });

    const pendingOffers =
      session.persona === 'shipper'
        ? state.offers.filter(
            (o) =>
              o.status === 'pending' &&
              state.loads.some((l) => l.id === o.requestId && l.customerId === uid)
          ).length
        : state.offers.filter((o) => o.carrierId === uid && o.status === 'pending').length;

    const unsignedContracts = state.contracts.filter(
      (c) =>
        c.status !== 'finalized' &&
        (c.customerId === uid || c.carrierId === uid)
    ).length;

    return {
      kpis: {
        openLoads: state.loads.filter((l) => l.status === 'open').length,
        myLoads: myLoads.length,
        activeShipments: activeShipments.length,
        completedJobs: state.loads.filter((l) => l.status === 'completed').length + 14,
        pendingOffers,
        unsignedContracts,
        vehicleCount: session.persona === 'fleet' ? state.vehicles.length : 1,
        driverCount: session.persona === 'fleet' ? state.drivers.length : 1,
        totalVolume: session.demoBalanceTry,
      },
      activeShipments,
    } as unknown as T;
  }

  // ---- LOADS LIST & CREATE ----
  if (pathname === '/api/loads' && method === 'GET') {
    const scope = search.get('scope') || 'all';
    let pool = [...state.loads];

    if (scope === 'open' || scope === 'all') {
      const liveOpen = await readLiveOpenLoadsReadOnly();
      for (const live of liveOpen) {
        if (!pool.some((x) => x.id === live.id)) {
          pool.push(live);
        }
      }
    }

    if (scope === 'open') {
      pool = pool.filter((l) => l.status === 'open');
    } else if (scope === 'mine') {
      pool = pool.filter((l) => l.customerId === uid || l.assignedCarrierId === uid);
    }

    return pool
      .map((l) => decorateLoadWithStats(l, state.offers))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) as unknown as T;
  }

  if (pathname === '/api/loads' && method === 'POST') {
    const id = `demo-load-${Date.now()}`;
    const code = `YD-DEMO-${String(Math.floor(200 + Math.random() * 799))}`;
    const paymentMethod = normalizeLoadPaymentMethod(
      typeof body.paymentMethod === 'string' ? body.paymentMethod : undefined
    );
    const paymentTerm = normalizeLoadPaymentTerm(
      typeof body.paymentTerm === 'string' ? body.paymentTerm : undefined,
      paymentMethod
    );
    const duration = Number(body.auctionDurationMinutes) || 120;

    const newLoad: DemoLoadRecord = {
      id,
      requestCode: code,
      tripCode: null,
      customerId: uid,
      assignedCarrierId: null,
      assignedDriverUserId: null,
      acceptedBidId: null,
      title: String(body.title || 'Demo Yük İlanı').trim(),
      cargoType: body.cargoType ? String(body.cargoType) : 'Genel Yük',
      targetDate: body.targetDate ? String(body.targetDate) : new Date().toISOString().slice(0, 10),
      description: body.description ? String(body.description) : null,
      vehicleType: String(body.vehicleType || 'kamyon'),
      pickupAddress: String(body.pickupAddress || 'İstanbul'),
      deliveryAddress: String(body.deliveryAddress || 'Ankara'),
      pickupLat: typeof body.pickupLat === 'number' ? body.pickupLat : 41.0082,
      pickupLng: typeof body.pickupLng === 'number' ? body.pickupLng : 28.9784,
      deliveryLat: typeof body.deliveryLat === 'number' ? body.deliveryLat : 39.9334,
      deliveryLng: typeof body.deliveryLng === 'number' ? body.deliveryLng : 32.8597,
      weightKg: body.weightKg ? Number(body.weightKg) : null,
      lengthCm: body.lengthCm ? Number(body.lengthCm) : null,
      widthCm: body.widthCm ? Number(body.widthCm) : null,
      heightCm: body.heightCm ? Number(body.heightCm) : null,
      auctionDurationMinutes: duration,
      auctionEndsAt: isoAhead(duration),
      auctionExtendedCount: 0,
      lastExtensionAt: null,
      finalPrice: null,
      budgetAmount:
        body.budgetAmount !== undefined && body.budgetAmount !== null && body.budgetAmount !== ''
          ? Math.max(0, Number(body.budgetAmount)) || null
          : null,
      currency: normalizeCurrency(body.currency, getActiveCurrency()),
      paymentStatus: 'unpaid',
      paymentMethod,
      paymentTerm,
      paymentReference: null,
      paidAt: null,
      pickupPin: null,
      deliveryPin: null,
      pickupVerifiedAt: null,
      deliveredAt: null,
      deliveredLat: null,
      deliveredLng: null,
      deliveryDistanceMeters: null,
      deliveryProximityWarning: null,
      podPhotoUrl: null,
      recipientName: body.recipientName ? String(body.recipientName) : null,
      recipientPhone: body.recipientPhone ? String(body.recipientPhone) : null,
      status: 'open',
      customerName: profile.companyName || profile.fullName || 'Demo Müşteri',
      carrierName: null,
      carrierCompany: null,
      carrierPhone: null,
      createdAt: new Date().toISOString(),
    };

    state.loads.unshift(newLoad);
    state.notifications.unshift({
      id: `demo-notif-${Date.now()}`,
      title: `Demo İlan Oluşturuldu · ${code}`,
      body: `${newLoad.title} (Sadece bu demo oturumunda saklanır).`,
      link: `/talepler?load=${id}`,
      isRead: 0,
      createdAt: new Date().toISOString(),
    });
    saveSandboxState(state);

    return {
      ...decorateLoadWithStats(newLoad, state.offers),
      demoSimulated: true,
    } as unknown as T;
  }

  // ---- LOAD DETAIL / OFFERS / MESSAGES / CHECKOUT / PIN / STATUS ----
  const loadMatch = pathname.match(/^\/api\/loads\/([^/]+)(?:\/(.+))?$/);
  if (loadMatch) {
    const loadId = decodeURIComponent(loadMatch[1]);
    const subAction = loadMatch[2] || '';

    let load = state.loads.find((l) => l.id === loadId);
    if (!load) {
      const liveOpen = await readLiveOpenLoadsReadOnly();
      load = liveOpen.find((l) => l.id === loadId);
    }

    if (!load) {
      throw new Error('İlan kaydı demo oturumunda bulunamadı.');
    }

    // GET /api/loads/:id
    if (!subAction && method === 'GET') {
      const loadOffers = buildRankedOffers(state.offers.filter((o) => o.requestId === load!.id));
      const loadMessages = state.messages.filter((m) => m.requestId === load!.id);
      const contract = state.contracts.find((c) => c.requestId === load!.id) || null;
      const loc =
        state.liveLocations.find((ll) => ll.carrierId === load!.assignedCarrierId) || null;

      return {
        // Supports both LoadsPage (load/offers/messages/contract) & CheckoutPage (flat fields)
        ...decorateLoadWithStats(load, state.offers),
        load: decorateLoadWithStats(load, state.offers),
        offers: loadOffers,
        messages: loadMessages,
        contract,
        liveLocation: loc,
        settlement:
          load.paymentStatus === 'escrow_held' || load.paymentStatus === 'paid'
            ? {
                status: load.status === 'completed' ? 'released' : 'escrow_held',
                grossAmount: load.finalPrice || 0,
                carrierNetAmount: round2((load.finalPrice || 0) * 0.94),
                platformCommission: round2((load.finalPrice || 0) * 0.06),
              }
            : null,
      } as unknown as T;
    }

    // POST /api/loads/:id/offers
    if (subAction === 'offers' && method === 'POST') {
      const price = Number(body.price);
      if (!Number.isFinite(price) || price <= 0) {
        throw new Error('Geçerli bir teklif tutarı girin.');
      }
      // If it was a live read-only load, clone a local sandbox copy so user can inspect their demo bid
      if (load.isLiveReadOnly && !state.loads.some((s) => s.id === load!.id)) {
        state.loads.unshift({ ...load, isLiveReadOnly: false });
      }
      const targetCurrency = normalizeCurrency(load.currency, 'TRY');
      const bidCurrency = normalizeCurrency(body.currency ?? targetCurrency, targetCurrency);
      const rateDoc = await getDailyExchangeRate();
      const conv = convertCurrencyAmount(price, bidCurrency, targetCurrency, rateDoc.eurToTry);

      const offer: DemoOfferRecord = {
        id: `demo-offer-${Date.now()}`,
        requestId: load.id,
        carrierId: uid,
        carrierName: profile.fullName || 'Demo Taşıyıcı',
        carrierCompany: profile.companyName,
        bidderRole: session.persona === 'fleet' ? 'company' : 'driver',
        bidderRating: profile.rating ?? 4.9,
        estimatedDelivery: body.estimatedDelivery ? String(body.estimatedDelivery) : 'Yarın 16:00',
        vehiclePlate: session.persona === 'fleet' ? '34 MRX 418' : '41 KY 904',
        vehicleBrandModel:
          session.persona === 'fleet'
            ? 'Mercedes-Benz Actros 1848'
            : 'Ford F-Max 500',
        price: conv.amount,
        amount: conv.amount,
        currency: conv.currency,
        targetCurrency: conv.targetCurrency,
        exchangeRate: conv.exchangeRate,
        convertedAmount: conv.convertedAmount,
        counterPrice: null,
        counterBy: null,
        message: body.message ? String(body.message) : 'Demo teklif iletildi.',
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      state.offers.unshift(offer);
      saveSandboxState(state);
      return { ok: true, id: offer.id, offer, demoSimulated: true } as unknown as T;
    }

    // POST /api/loads/:id/messages
    if (subAction === 'messages' && method === 'POST') {
      const text = String(body.body ?? body.message ?? '').trim();
      if (!text) throw new Error('Mesaj boş olamaz.');
      const msg: DemoMessageRecord = {
        id: `demo-msg-${Date.now()}`,
        requestId: load.id,
        senderId: uid,
        senderName: profile.fullName || 'Demo Kullanıcı',
        senderRole: profile.role,
        body: text,
        createdAt: new Date().toISOString(),
      };
      state.messages.push(msg);
      saveSandboxState(state);
      return { ok: true, message: msg } as unknown as T;
    }

    // POST /api/loads/:id/checkout-confirm (SIMULATED — NEVER CHARGES REAL CARD OR WRITES LIVE FIRESTORE)
    if (subAction === 'checkout-confirm' && method === 'POST') {
      const idx = state.loads.findIndex((l) => l.id === load!.id);
      const pickupPin = load.pickupPin || randomSixDigitPin();
      const deliveryPin = load.deliveryPin || randomSixDigitPin();
      const paymentReference = `DEMO-PREVIEW-${Date.now().toString().slice(-6)}`;
      if (idx >= 0) {
        state.loads[idx] = {
          ...state.loads[idx],
          paymentStatus: 'escrow_held',
          paymentReference,
          paidAt: new Date().toISOString(),
          pickupPin,
          deliveryPin,
        };
        saveSandboxState(state);
      }
      return {
        ok: true,
        paymentStatus: 'escrow_held',
        paymentReference,
        pickupPin,
        deliveryPin,
        demoSimulated: true,
        message:
          'Demo Önizleme: Gerçek kart çekimi yapılmadan ödeme simülasyonu tamamlandı ve teslimat PIN kodları oluşturuldu.',
      } as unknown as T;
    }

    // POST /api/loads/:id/verify-pickup
    if (subAction === 'verify-pickup' && method === 'POST') {
      const idx = state.loads.findIndex((l) => l.id === load!.id);
      if (idx >= 0) {
        state.loads[idx] = {
          ...state.loads[idx],
          pickupVerifiedAt: new Date().toISOString(),
          status: 'in_transit',
        };
        saveSandboxState(state);
      }
      return { ok: true, status: 'in_transit', demoSimulated: true } as unknown as T;
    }

    // POST /api/loads/:id/verify-delivery
    if (subAction === 'verify-delivery' && method === 'POST') {
      const idx = state.loads.findIndex((l) => l.id === load!.id);
      if (idx >= 0) {
        state.loads[idx] = {
          ...state.loads[idx],
          deliveredAt: new Date().toISOString(),
          status: 'completed',
          paymentStatus: 'paid',
        };
        saveSandboxState(state);
      }
      return { ok: true, status: 'completed', demoSimulated: true } as unknown as T;
    }

    // POST / PATCH /api/loads/:id/status
    if (subAction === 'status' && (method === 'POST' || method === 'PATCH')) {
      const nextStatus = String(body.status || 'in_transit');
      const idx = state.loads.findIndex((l) => l.id === load!.id);
      if (idx >= 0) {
        state.loads[idx] = {
          ...state.loads[idx],
          status: nextStatus,
          deliveredAt: nextStatus === 'completed' ? new Date().toISOString() : state.loads[idx].deliveredAt,
        };
        saveSandboxState(state);
      }
      return { ok: true, status: nextStatus, demoSimulated: true } as unknown as T;
    }
  }

  // ---- OFFERS ----
  if (pathname === '/api/offers/incoming' && method === 'GET') {
    const customerLoadIds = new Set(
      state.loads.filter((l) => l.customerId === uid).map((l) => l.id)
    );
    const rows = state.offers
      .filter((o) => customerLoadIds.has(o.requestId))
      .map((o) => {
        const l = state.loads.find((x) => x.id === o.requestId);
        const sameLoad = buildRankedOffers(
          state.offers.filter((x) => x.requestId === o.requestId && x.status !== 'rejected')
        );
        const rankEntry = sameLoad.find((r) => r.id === o.id);
        return {
          ...o,
          requestCode: l?.requestCode,
          loadTitle: l?.title || 'Demo Yük',
          loadStatus: l?.status,
          pickupAddress: l?.pickupAddress,
          deliveryAddress: l?.deliveryAddress,
          targetDate: l?.targetDate,
          paymentMethod: l?.paymentMethod,
          paymentTerm: l?.paymentTerm,
          currency: normalizeCurrency(o.currency ?? l?.currency, 'TRY'),
          rank: rankEntry?.rank ?? 1,
          totalBids: sameLoad.length,
          totalForLoad: sameLoad.length,
          leaderAmount: sameLoad[0]?.price ?? o.price,
          isBestPrice: rankEntry?.isBestPrice ?? false,
        };
      });
    return rows as unknown as T;
  }

  if (pathname === '/api/offers/mine' && method === 'GET') {
    const rows = state.offers
      .filter((o) => o.carrierId === uid)
      .map((o) => {
        const l = state.loads.find((x) => x.id === o.requestId);
        const sameLoad = buildRankedOffers(
          state.offers.filter((x) => x.requestId === o.requestId && x.status !== 'rejected')
        );
        const rankEntry = sameLoad.find((r) => r.id === o.id);
        return {
          ...o,
          requestCode: l?.requestCode,
          loadTitle: l?.title || 'Demo Yük',
          loadStatus: l?.status,
          pickupAddress: l?.pickupAddress,
          deliveryAddress: l?.deliveryAddress,
          targetDate: l?.targetDate,
          paymentMethod: l?.paymentMethod,
          paymentTerm: l?.paymentTerm,
          currency: normalizeCurrency(o.currency ?? l?.currency, 'TRY'),
          rank: rankEntry?.rank ?? 1,
          totalBids: sameLoad.length,
          totalForLoad: sameLoad.length,
          leaderAmount: sameLoad[0]?.price ?? o.price,
          isBestPrice: rankEntry?.isBestPrice ?? false,
        };
      });
    return rows as unknown as T;
  }

  const offerMatch = pathname.match(/^\/api\/offers\/([^/]+)(?:\/(.+))?$/);
  if (offerMatch) {
    const offerId = decodeURIComponent(offerMatch[1]);
    const subAction = offerMatch[2] || '';
    const idx = state.offers.findIndex((o) => o.id === offerId);
    if (idx < 0) throw new Error('Teklif kaydı bulunamadı.');
    const offer = state.offers[idx];

    if (subAction === 'counter' && (method === 'POST' || method === 'PATCH')) {
      const nextPrice = Number(body.price ?? body.counterPrice);
      if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
        throw new Error('Geçerli bir karşı teklif tutarı girin.');
      }
      const parentLoad = state.loads.find((l) => l.id === offer.requestId);
      const targetCurrency = normalizeCurrency(parentLoad?.currency ?? offer.targetCurrency, 'TRY');
      const bidCurrency = normalizeCurrency(body.currency ?? offer.currency ?? targetCurrency, targetCurrency);
      const rateDoc = await getDailyExchangeRate();
      const conv = convertCurrencyAmount(nextPrice, bidCurrency, targetCurrency, rateDoc.eurToTry);
      state.offers[idx] = {
        ...offer,
        price: session.persona === 'shipper' ? offer.price : conv.amount,
        amount: session.persona === 'shipper' ? (offer.amount ?? offer.price) : conv.amount,
        currency: session.persona === 'shipper' ? offer.currency : conv.currency,
        targetCurrency: conv.targetCurrency,
        exchangeRate: session.persona === 'shipper' ? offer.exchangeRate : conv.exchangeRate,
        convertedAmount: session.persona === 'shipper' ? offer.convertedAmount : conv.convertedAmount,
        counterPrice: nextPrice,
        counterBy: session.persona === 'shipper' ? 'customer' : 'carrier',
      };
      saveSandboxState(state);
      return { ok: true, offer: state.offers[idx] } as unknown as T;
    }

    if (!subAction && (method === 'PATCH' || method === 'PUT')) {
      const action = String(body.status || body.action || 'accepted');
      if (action === 'accepted' || action === 'accept') {
        state.offers = state.offers.map((o) => {
          if (o.requestId !== offer.requestId) return o;
          return { ...o, status: o.id === offer.id ? 'accepted' : 'rejected' };
        });
        const lIdx = state.loads.findIndex((l) => l.id === offer.requestId);
        let contractId = `demo-contract-${Date.now()}`;
        if (lIdx >= 0) {
          const load = state.loads[lIdx];
          state.loads[lIdx] = {
            ...load,
            status: 'assigned',
            assignedCarrierId: offer.carrierId,
            acceptedBidId: offer.id,
            carrierName: offer.carrierName,
            carrierCompany: offer.carrierCompany,
            finalPrice: offer.price,
            paymentStatus: 'pending_payment',
            pickupPin: randomSixDigitPin(),
            deliveryPin: randomSixDigitPin(),
          };
          const existingContract = state.contracts.find((c) => c.requestId === load.id);
          if (existingContract) {
            contractId = existingContract.id;
          } else {
            const normalizedMethod = normalizeLoadPaymentMethod(load.paymentMethod);
            const contractCurrency = normalizeCurrency(offer.currency ?? load.currency, 'TRY');
            const contractTargetCurrency = normalizeCurrency(offer.targetCurrency ?? load.currency, contractCurrency);
            const partyDetails: Partial<ContractPartyDetails> = {
              customerTitle: load.customerName,
              customerTaxId: profile.taxNo || '1234567890',
              customerAddress: profile.address || 'İstanbul',
              carrierTitle: offer.carrierCompany || offer.carrierName,
              carrierTaxId: '8901234567',
              carrierAddress: 'Kocaeli / İstanbul',
              carrierBankName: 'Türkiye İş Bankası',
              carrierBankAccountHolder: offer.carrierCompany || offer.carrierName,
              carrierIban: 'TR640006400000112345678901',
              paymentMethod: normalizedMethod,
              paymentTerm: normalizeLoadPaymentTerm(load.paymentTerm, normalizedMethod),
              currency: contractCurrency,
              targetCurrency: contractTargetCurrency,
              exchangeRate: offer.exchangeRate ?? 1,
              convertedPrice: offer.convertedAmount ?? offer.price,
            };
            state.contracts.unshift({
              id: contractId,
              requestId: load.id,
              requestCode: load.requestCode,
              tripCode: load.tripCode,
              loadTitle: load.title,
              customerId: load.customerId,
              carrierId: offer.carrierId,
              price: offer.price,
              currency: contractCurrency,
              templateVersion: 2,
              contentHtml: buildDemoContractHtml({
                requestCode: load.requestCode,
                title: load.title,
                pickupAddress: load.pickupAddress,
                deliveryAddress: load.deliveryAddress,
                vehicleType: load.vehicleType,
                weightKg: load.weightKg,
                price: offer.price,
                currency: contractCurrency,
                partyDetails,
              }),
              content: `Demo Hizmet Sözleşmesi · ${load.requestCode}`,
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
              pdfFileName: `${load.requestCode}_sozlesme.pdf`,
              createdAt: new Date().toISOString(),
            });
          }
        }
        saveSandboxState(state);
        return { ok: true, status: 'accepted', contractId, demoSimulated: true } as unknown as T;
      }

      state.offers[idx] = { ...offer, status: action };
      saveSandboxState(state);
      return { ok: true, status: action } as unknown as T;
    }
  }

  // ---- CONTRACTS (SIMULATED DIGITAL APPROVAL — NEVER WRITES LIVE LEGAL RECORDS) ----
  if (pathname === '/api/contract-template' && method === 'GET') {
    return {
      title: 'Lojistik ve Taşıma Hizmet Sözleşmesi',
      contentHtml: DEFAULT_SERVICE_CONTRACT_HTML,
      version: 2,
      updatedAt: new Date().toISOString(),
      updatedByName: 'Yük Deposu Hukuk & Uyum',
    } as unknown as T;
  }

  if (pathname === '/api/contract-template' && method !== 'GET') {
    throw new Error('Demo modunda resmi sözleşme şablonu değiştirilemez.');
  }

  if (pathname === '/api/contracts' && method === 'GET') {
    const visible = state.contracts.filter(
      (c) => c.customerId === uid || c.carrierId === uid
    );
    return visible as unknown as T;
  }

  const contractSignMatch = pathname.match(/^\/api\/contracts\/([^/]+)\/sign$/);
  if (contractSignMatch && method === 'POST') {
    const contractId = decodeURIComponent(contractSignMatch[1]);
    const idx = state.contracts.findIndex((c) => c.id === contractId);
    if (idx < 0) throw new Error('Sözleşme bulunamadı.');
    const c = state.contracts[idx];
    const now = new Date().toISOString();
    const isCustomer = c.customerId === uid;
    const isCarrier = c.carrierId === uid;

    const updated: DemoContractRecord = {
      ...c,
      customerApprovedAt: isCustomer ? now : c.customerApprovedAt,
      customerApprovedBy: isCustomer ? uid : c.customerApprovedBy,
      customerApprovedIp: isCustomer ? 'Demo Önizleme Oturumu' : c.customerApprovedIp,
      carrierApprovedAt: isCarrier ? now : c.carrierApprovedAt,
      carrierApprovedBy: isCarrier ? uid : c.carrierApprovedBy,
      carrierApprovedIp: isCarrier ? 'Demo Önizleme Oturumu' : c.carrierApprovedIp,
    };

    const bothSigned = Boolean(updated.customerApprovedAt && updated.carrierApprovedAt);
    updated.status = bothSigned ? 'finalized' : 'waiting_counterparty';
    updated.fullySignedAt = bothSigned ? now : null;
    updated.documentHash = bothSigned
      ? await computeContractSha256(`${updated.id}:${updated.price}:${now}:DEMO`)
      : null;

    state.contracts[idx] = updated;
    saveSandboxState(state);

    return {
      ok: true,
      contract: updated,
      fullySigned: bothSigned,
      demoSimulated: true,
    } as unknown as T;
  }

  // ---- FLEET & DISPATCH ----
  if (pathname === '/api/carrier/fleet' && method === 'GET') {
    const jobs = state.loads
      .filter((l) => l.assignedCarrierId === uid || (session.persona === 'fleet' && l.status !== 'open'))
      .map((l) => {
        const asgn = state.assignments.find((a) => a.requestId === l.id);
        return {
          id: l.id,
          requestCode: l.requestCode,
          tripCode: l.tripCode,
          title: l.title,
          pickupAddress: l.pickupAddress,
          deliveryAddress: l.deliveryAddress,
          weightKg: l.weightKg,
          vehicleType: l.vehicleType,
          paymentStatus: l.paymentStatus,
          status: l.status,
          assignedVehiclePlate: asgn?.vehiclePlate ?? null,
          assignedDriverId: asgn?.driverId ?? null,
          assignedDriverUserId: asgn?.driverUserId ?? null,
          assignedDriverEmail: asgn?.driverEmail ?? null,
          assignedDriverName: asgn?.driverName ?? null,
        };
      });

    const trips = state.assignments.map((a) => ({
      id: `trip-${a.id}`,
      tripId: a.tripCode || a.assignmentCode,
      assignmentId: a.id,
      requestId: a.requestId,
      requestCode: a.requestCode,
      vehicleId: a.vehicleId,
      driverId: a.driverId,
      origin: a.pickupAddress || 'İstanbul',
      destination: a.deliveryAddress || 'İzmir',
      cargoDetails: `${a.weightKg ?? 12000} kg · Kurumsal Taşıma`,
      status: a.status,
      createdAt: a.assignedAt,
      updatedAt: a.assignedAt,
    }));

    return {
      vehicles: session.persona === 'fleet' ? state.vehicles : state.vehicles.slice(2, 3),
      drivers: session.persona === 'fleet' ? state.drivers : [],
      jobs,
      assignments: state.assignments,
      trips,
      liveLocations: state.liveLocations,
      contracts: state.contracts.filter((c) => c.carrierId === uid),
      invoices: [],
    } as unknown as T;
  }

  if (pathname === '/api/carrier/vehicles' && method === 'POST') {
    const veh: DemoVehicleRecord = {
      id: `demo-veh-${Date.now()}`,
      vehicleCode: `ARC-DEMO-${String(state.vehicles.length + 1).padStart(2, '0')}`,
      plate: String(body.plate || '34 DEMO 01').toUpperCase(),
      brandModel: body.brandModel ? String(body.brandModel) : 'Mercedes-Benz Actros',
      vehicleType: body.vehicleType ? String(body.vehicleType) : 'tir',
      status: 'boşta',
      loadCapacityKg: body.loadCapacityKg ? Number(body.loadCapacityKg) : 20000,
      chassisNo: body.chassisNo ? String(body.chassisNo) : null,
      trackerDeviceNo: body.trackerDeviceNo ? String(body.trackerDeviceNo) : null,
    };
    state.vehicles.unshift(veh);
    saveSandboxState(state);
    return { ok: true, id: veh.id, vehicle: veh } as unknown as T;
  }

  const vehMatch = pathname.match(/^\/api\/carrier\/vehicles\/([^/]+)$/);
  if (vehMatch) {
    const vehId = decodeURIComponent(vehMatch[1]);
    if (method === 'DELETE') {
      state.vehicles = state.vehicles.filter((v) => v.id !== vehId);
      saveSandboxState(state);
      return { ok: true } as unknown as T;
    }
    const idx = state.vehicles.findIndex((v) => v.id === vehId);
    if (idx >= 0) {
      state.vehicles[idx] = {
        ...state.vehicles[idx],
        plate: body.plate ? String(body.plate).toUpperCase() : state.vehicles[idx].plate,
        brandModel:
          body.brandModel !== undefined ? String(body.brandModel) : state.vehicles[idx].brandModel,
        status:
          body.status === 'seferde' || body.status === 'boşta'
            ? body.status
            : state.vehicles[idx].status,
        loadCapacityKg:
          body.loadCapacityKg !== undefined
            ? Number(body.loadCapacityKg)
            : state.vehicles[idx].loadCapacityKg,
      };
      saveSandboxState(state);
      return { ok: true, vehicle: state.vehicles[idx] } as unknown as T;
    }
  }

  if (pathname === '/api/carrier/drivers' && method === 'POST') {
    const drv: DemoDriverRecord = {
      id: `demo-drv-${Date.now()}`,
      driverCode: `DRV-DEMO-${String(state.drivers.length + 1).padStart(2, '0')}`,
      fullName: String(body.fullName || 'Demo Sürücü'),
      phone: body.phone ? String(body.phone) : null,
      phoneNormalized: body.phone ? String(body.phone).replace(/\s+/g, '') : null,
      licenseNo: body.licenseNo ? String(body.licenseNo) : 'CE-DEMO',
      driverEmail: body.driverEmail ? String(body.driverEmail) : null,
      driverUserId: null,
      pairedDeviceId: null,
      pairedAt: null,
      licensePhotoUrl: null,
      vehicleId: body.vehicleId ? String(body.vehicleId) : null,
      srcApproved: true,
      psikoteknikApproved: true,
      documentsVerified: true,
    };
    state.drivers.unshift(drv);
    saveSandboxState(state);
    return { ok: true, id: drv.id, driverCode: drv.driverCode } as unknown as T;
  }

  const drvMatch = pathname.match(/^\/api\/carrier\/drivers\/([^/]+)$/);
  if (drvMatch && method === 'DELETE') {
    const drvId = decodeURIComponent(drvMatch[1]);
    state.drivers = state.drivers.filter((d) => d.id !== drvId);
    saveSandboxState(state);
    return { ok: true } as unknown as T;
  }

  if (
    (pathname === '/api/carrier/assignments' || pathname === '/api/dispatch/assign') &&
    method === 'POST'
  ) {
    const vehicle = state.vehicles.find((v) => v.id === body.vehicleId) || null;
    const driver = state.drivers.find((d) => d.id === body.driverId) || null;
    const load = state.loads.find((l) => l.id === body.requestId) || null;
    const asgn: DemoAssignmentRecord = {
      id: `demo-asgn-${Date.now()}`,
      assignmentCode: `ATN-DEMO-${String(state.assignments.length + 1).padStart(3, '0')}`,
      requestId: load?.id || String(body.requestId || 'demo-load-102'),
      requestCode: load?.requestCode || 'YD-DEMO',
      tripCode: load?.tripCode || `SFR-DEMO-${Date.now().toString().slice(-3)}`,
      vehicleId: vehicle?.id ?? null,
      vehicleCode: vehicle?.vehicleCode ?? null,
      vehiclePlate: vehicle?.plate ?? null,
      vehicleBrandModel: vehicle?.brandModel ?? null,
      driverId: driver?.id ?? null,
      driverCode: driver?.driverCode ?? null,
      driverUserId: driver?.driverUserId ?? null,
      driverEmail: driver?.driverEmail ?? null,
      driverName: driver?.fullName ?? null,
      pickupAddress: load?.pickupAddress ?? 'İstanbul',
      deliveryAddress: load?.deliveryAddress ?? 'Ankara',
      weightKg: load?.weightKg ?? null,
      status: 'assigned',
      bridgeStatus: 'aktif',
      assignedAt: new Date().toISOString(),
      acceptedAt: new Date().toISOString(),
      notes: body.notes ? String(body.notes) : 'Demo filo ataması',
    };
    state.assignments.unshift(asgn);
    if (vehicle) {
      vehicle.status = 'seferde';
    }
    saveSandboxState(state);
    return { ok: true, id: asgn.id, assignment: asgn } as unknown as T;
  }

  if (pathname === '/api/dispatch/board' && method === 'GET') {
    const mappedVehicles = state.vehicles.map((v) => ({
      id: v.id,
      carrierId: uid,
      vehicleCode: v.vehicleCode,
      plate: v.plate,
      brandModel: v.brandModel,
      status: v.status,
      isIdle: v.status === 'boşta',
      hasPendingAssignment: false,
      loadCapacityKg: v.loadCapacityKg,
      trackerDeviceNo: v.trackerDeviceNo,
    }));
    const mappedDrivers = state.drivers.map((d) => ({
      id: d.id,
      driverRecordId: d.id,
      driverUserId: d.driverUserId,
      driverCode: d.driverCode,
      fullName: d.fullName,
      phone: d.phone,
      email: d.driverEmail,
      carrierId: uid,
      pairedDeviceId: d.pairedDeviceId,
      source: 'fleet' as const,
      isBusy: state.assignments.some((a) => a.driverId === d.id && a.bridgeStatus === 'aktif'),
    }));
    const mappedAssignments = state.assignments.map((a) => {
      const loc = state.liveLocations.find((ll) => ll.vehicleId === a.vehicleId) ?? null;
      return {
        id: a.id,
        assignmentCode: a.assignmentCode,
        requestId: a.requestId,
        vehicleId: a.vehicleId,
        vehicleCode: a.vehicleCode,
        vehiclePlate: a.vehiclePlate,
        vehicleBrandModel: a.vehicleBrandModel,
        driverId: a.driverId,
        driverUserId: a.driverUserId,
        driver_id: a.driverId,
        driverCode: a.driverCode || 'DRV-DEMO',
        driverName: a.driverName,
        driverPhone: state.drivers.find((d) => d.id === a.driverId)?.phone ?? null,
        status: a.status,
        bridgeStatus: a.bridgeStatus,
        assignedAt: a.assignedAt,
        acceptedAt: a.acceptedAt,
        loadTitle: state.loads.find((l) => l.id === a.requestId)?.title ?? null,
        notes: a.notes,
        liveLocation: loc
          ? {
              latitude: loc.latitude,
              longitude: loc.longitude,
              speedKmh: loc.speedKmh,
              updatedAt: loc.updatedAt,
            }
          : null,
      };
    });
    return {
      idleVehicles: mappedVehicles.filter((v) => v.isIdle),
      allVehicles: mappedVehicles,
      availableDrivers: mappedDrivers.filter((d) => !d.isBusy),
      allDrivers: mappedDrivers,
      assignments: mappedAssignments,
    } as unknown as T;
  }

  if (pathname === '/api/driver/assignments' && method === 'GET') {
    return state.assignments.map((a) => ({
      ...a,
      loadTitle: state.loads.find((l) => l.id === a.requestId)?.title ?? 'Demo Görev',
    })) as unknown as T;
  }

  const drvAsgnMatch = pathname.match(/^\/api\/driver\/assignments\/([^/]+)\/(respond|complete)$/);
  if (drvAsgnMatch && method === 'POST') {
    const asgnId = decodeURIComponent(drvAsgnMatch[1]);
    const action = drvAsgnMatch[2];
    const idx = state.assignments.findIndex((a) => a.id === asgnId);
    if (idx >= 0) {
      if (action === 'complete') {
        state.assignments[idx] = {
          ...state.assignments[idx],
          status: 'completed',
          bridgeStatus: 'tamamlandı',
        };
      } else {
        const decision = String(body.decision || body.action || 'accept');
        state.assignments[idx] = {
          ...state.assignments[idx],
          status: decision === 'reject' ? 'rejected' : 'in_transit',
          bridgeStatus: decision === 'reject' ? 'bekliyor' : 'aktif',
          acceptedAt: new Date().toISOString(),
        };
      }
      saveSandboxState(state);
    }
    return { ok: true } as unknown as T;
  }

  if (pathname === '/api/carrier/location' && method === 'POST') {
    const lat = Number(body.latitude ?? 40.98);
    const lng = Number(body.longitude ?? 29.02);
    const speedKmh = body.speedKmh ? Number(body.speedKmh) : 72;
    const loc: DemoLiveLocationRecord = {
      id: `demo-loc-${uid}`,
      carrierId: uid,
      vehicleId: body.vehicleId ? String(body.vehicleId) : null,
      vehiclePlate: session.persona === 'fleet' ? '34 MRX 522' : '41 KY 904',
      driverName: profile.fullName,
      latitude: lat,
      longitude: lng,
      speedKmh,
      heading: 180,
      updatedAt: new Date().toISOString(),
    };
    const idx = state.liveLocations.findIndex((l) => l.carrierId === uid);
    if (idx >= 0) state.liveLocations[idx] = loc;
    else state.liveLocations.unshift(loc);
    saveSandboxState(state);
    return { ok: true, location: loc } as unknown as T;
  }

  // ---- FINANCE & ACCOUNTING (P&L) ----
  if (pathname === '/api/finance/dashboard' && method === 'GET') {
    const isFleet = session.persona === 'fleet';
    const ownerId = isFleet ? DEMO_PERSONAS.fleet.profile.uid : DEMO_PERSONAS.carrier.profile.uid;
    const allCards = recomputeCardBalances(
      state.financeCards.filter((c) => c.ownerId === ownerId),
      state.financeTransactions
    );
    const txs = state.financeTransactions.filter((t) => t.ownerId === ownerId);
    const masterCard =
      allCards.find((c) => c.cardType === (isFleet ? 'COMPANY_MASTER' : 'SOLO_DRIVER')) ||
      allCards[0] ||
      null;

    const resp: FinanceDashboardResponse = {
      mode: isFleet ? 'company' : 'solo',
      ownerId,
      ownerName: profile.fullName || 'Demo Kullanıcı',
      companyName: profile.companyName,
      masterCard,
      cards: allCards,
      vehicleCards: allCards.filter((c) => c.cardType === 'VEHICLE'),
      driverCards: allCards.filter((c) => c.cardType === 'DRIVER'),
      transactions: txs,
      pendingApprovals: txs.filter((t) => t.status === 'PENDING_APPROVAL'),
      syncedSettlementCount: txs.filter((t) => t.source === 'PLATFORM_SETTLEMENT').length,
      linkedDriverCardId: null,
    };
    return resp as unknown as T;
  }

  if (pathname === '/api/finance/cards' && method === 'POST') {
    const card: FinanceCard = {
      cardId: `demo-card-${Date.now()}`,
      ownerId: uid,
      parentCardId: session.persona === 'fleet' ? 'demo-card-master' : null,
      cardType: (body.cardType as FinanceCard['cardType']) || 'VEHICLE',
      title: String(body.title || 'Yeni Demo Finans Kartı'),
      plateNumber: body.plateNumber ? String(body.plateNumber).toUpperCase() : null,
      driverId: body.driverId ? String(body.driverId) : null,
      totalIncome: 0,
      totalExpense: 0,
      netBalance: 0,
      currency: normalizeCurrency(body.currency, getActiveCurrency()),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    state.financeCards.push(card);
    saveSandboxState(state);
    return { ok: true, cardId: card.cardId, card } as unknown as T;
  }

  if (pathname === '/api/finance/transactions' && method === 'POST') {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Geçerli bir tutar girin.');
    }
    const vatRate = (Number(body.vatRate ?? 20) as VatRate) || 0;
    const { vatAmount, netAmount } = calculateVatBreakdown(amount, vatRate);
    const now = new Date().toISOString();
    const tx: FinanceTransaction = {
      txId: `demo-tx-${Date.now()}`,
      ownerId: uid,
      cardId: String(body.cardId || (session.persona === 'fleet' ? 'demo-card-master' : 'demo-card-solo')),
      vehicleCardId: body.vehicleCardId ? String(body.vehicleCardId) : null,
      driverCardId: body.driverCardId ? String(body.driverCardId) : null,
      shipmentId: body.shipmentId ? String(body.shipmentId) : null,
      type: (body.type as FinanceTransaction['type']) || 'EXPENSE',
      source: (body.source as FinanceTransaction['source']) || 'MANUAL_ENTRY',
      category: String(body.category || 'Diğer Giderler'),
      amount: round2(amount),
      currency: normalizeCurrency(body.currency, getActiveCurrency()),
      vatRate,
      vatAmount,
      netAmount,
      transactionDate: String(body.transactionDate || now.slice(0, 10)),
      odometerKm: body.odometerKm ? Number(body.odometerKm) : null,
      receiptUrl: null,
      status: 'APPROVED',
      description: String(body.description || 'Demo finans kaydı'),
      submittedByUid: uid,
      submittedByName: profile.fullName,
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    state.financeTransactions.unshift(tx);
    saveSandboxState(state);
    return { ok: true, txId: tx.txId, status: tx.status } as unknown as T;
  }

  const txApproveMatch = pathname.match(/^\/api\/finance\/transactions\/([^/]+)\/approve$/);
  if (txApproveMatch && method === 'POST') {
    const txId = decodeURIComponent(txApproveMatch[1]);
    const idx = state.financeTransactions.findIndex((t) => t.txId === txId);
    if (idx >= 0) {
      state.financeTransactions[idx] = {
        ...state.financeTransactions[idx],
        status: 'APPROVED',
        approvedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      saveSandboxState(state);
    }
    return { ok: true } as unknown as T;
  }

  const txDeleteMatch = pathname.match(/^\/api\/finance\/transactions\/([^/]+)$/);
  if (txDeleteMatch && method === 'DELETE') {
    const txId = decodeURIComponent(txDeleteMatch[1]);
    state.financeTransactions = state.financeTransactions.filter((t) => t.txId !== txId);
    saveSandboxState(state);
    return { ok: true } as unknown as T;
  }

  return { ok: true, demoSimulated: true } as unknown as T;
}
