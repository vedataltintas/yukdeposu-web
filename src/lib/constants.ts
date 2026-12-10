import type { AppLanguage } from '@/hooks/useLanguage';

export const ALL_VEHICLE_OPTION = {
  value: 'hepsi',
  label: 'Hepsi',
  labelEn: 'All',
} as const;

export const VEHICLE_TYPES = [
  { value: 'moto_kurye', label: 'Moto Kurye', labelEn: 'Moto Courier' },
  { value: 'kapali_van', label: 'Kapalı Van / Palet', labelEn: 'Closed Van / Pallet' },
  { value: 'minibus', label: 'Minibüs', labelEn: 'Minibus' },
  { value: 'kamyonet', label: 'Kamyonet', labelEn: 'Pickup Van' },
  { value: 'kamyon_kucuk', label: 'Kamyon (3.5 t)', labelEn: 'Light Truck (3.5 t)' },
  { value: 'kamyon_orta', label: 'Kamyon (7.5 t)', labelEn: 'Medium Truck (7.5 t)' },
  { value: 'kamyon_buyuk', label: 'Kamyon (15 t)', labelEn: 'Heavy Truck (15 t)' },
  { value: 'panelvan', label: 'Panelvan', labelEn: 'Panel Van' },
  { value: 'tir', label: 'TIR', labelEn: 'Semi-Truck (TIR)' },
  { value: 'soguk_zincir', label: 'Soğuk Zincir', labelEn: 'Cold Chain' },
  { value: 'acik_kasa', label: 'Açık Kasa', labelEn: 'Flatbed' },
  { value: 'pickup', label: 'Pickup', labelEn: 'Pickup' },
] as const;

export const LOAD_VEHICLE_TYPES = [ALL_VEHICLE_OPTION, ...VEHICLE_TYPES] as const;

export const vehicleLabel = (value: string, lang: AppLanguage = 'tr') => {
  if (value === ALL_VEHICLE_OPTION.value) {
    return lang === 'en' ? ALL_VEHICLE_OPTION.labelEn : ALL_VEHICLE_OPTION.label;
  }
  const found = VEHICLE_TYPES.find((v) => v.value === value);
  if (!found) return value;
  return lang === 'en' ? found.labelEn : found.label;
};

export const STATUS_LABEL: Record<string, string> = {
  open: 'Açık',
  assigned: 'Atandı',
  in_transit: 'Yolda',
  delivered: 'Teslim Edildi',
  completed: 'Tamamlandı',
  cancelled: 'İptal',
  pending_driver: 'Sürücü Onayı Bekliyor',
  auto_assigned: 'Otomatik Atandı',
  accepted: 'Kabul Edildi',
  rejected: 'Reddedildi',
  bekliyor: 'Bekliyor',
  aktif: 'Aktif',
  tamamlandı: 'Tamamlandı',
  iptal: 'İptal',
  boşta: 'Boşta',
  seferde: 'Seferde',
};

export const STATUS_LABEL_EN: Record<string, string> = {
  open: 'Open',
  assigned: 'Assigned',
  in_transit: 'In Transit',
  delivered: 'Delivered',
  completed: 'Completed',
  cancelled: 'Cancelled',
  pending_driver: 'Pending Driver',
  auto_assigned: 'Auto-Assigned',
  accepted: 'Accepted',
  rejected: 'Rejected',
  bekliyor: 'Pending',
  aktif: 'Active',
  tamamlandı: 'Completed',
  iptal: 'Cancelled',
  boşta: 'Idle',
  seferde: 'On Trip',
};

export const statusLabel = (value: string, lang: AppLanguage = 'tr') =>
  lang === 'en'
    ? STATUS_LABEL_EN[value] ?? value
    : STATUS_LABEL[value] ?? value;

export const OFFER_STATUS_LABEL: Record<string, string> = {
  pending: 'Beklemede',
  accepted: 'Kabul Edildi',
  rejected: 'Reddedildi',
  withdrawn: 'Geri Çekildi',
};

export const OFFER_STATUS_LABEL_EN: Record<string, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

export const offerStatusLabel = (value: string, lang: AppLanguage = 'tr') =>
  lang === 'en'
    ? OFFER_STATUS_LABEL_EN[value] ?? value
    : OFFER_STATUS_LABEL[value] ?? value;
