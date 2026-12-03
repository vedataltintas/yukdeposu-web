export const VEHICLE_TYPES = [
  { value: "panelvan", label: "Panelvan" },
  { value: "kamyonet", label: "Kamyonet" },
  { value: "kamyon_kucuk", label: "Küçük Kamyon (3.5 t)" },
  { value: "kamyon_orta", label: "Orta Kamyon (7.5 t)" },
  { value: "kamyon_buyuk", label: "Büyük Kamyon (15 t)" },
  { value: "tir", label: "TIR" },
  { value: "soguk_zincir", label: "Soğuk Zincir" },
  { value: "acik_kasa", label: "Açık Kasa" },
  { value: "pickup", label: "Pickup" },
] as const;

export const vehicleLabel = (value: string) =>
  VEHICLE_TYPES.find((v) => v.value === value)?.label ?? value;

export const STATUS_LABEL: Record<string, string> = {
  open: "Açık",
  assigned: "Atandı",
  in_transit: "Yolda",
  completed: "Tamamlandı",
  cancelled: "İptal",
};

export const OFFER_STATUS_LABEL: Record<string, string> = {
  pending: "Beklemede",
  accepted: "Kabul Edildi",
  rejected: "Reddedildi",
  withdrawn: "Geri Çekildi",
};
