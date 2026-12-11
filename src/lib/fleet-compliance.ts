export function normalizeVehicleCategoryKey(value?: string | null): string {
  if (!value) return '';
  return value
    .toLowerCase()
    .trim()
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '_');
}

export function inferVehicleCategoryFromModel(
  vehicleType?: string | null,
  brandModel?: string | null,
  capacityKg?: number | null
): string {
  const direct = normalizeVehicleCategoryKey(vehicleType);
  if (direct) return direct;
  const model = normalizeVehicleCategoryKey(brandModel);
  if (model.includes('tir') || model.includes('actros') || model.includes('fh16') || model.includes('scania') || model.includes('cekici')) {
    return 'tir';
  }
  if (model.includes('kamyon') || model.includes('axor') || model.includes('cargo')) {
    return 'kamyon_orta';
  }
  if (model.includes('panelvan') || model.includes('transit') || model.includes('sprinter') || model.includes('ducato') || model.includes('crafter') || model.includes('doblo')) {
    return 'panelvan';
  }
  if (model.includes('kamyonet') || model.includes('iveco') || model.includes('daily') || model.includes('isuzu')) {
    return 'kamyonet';
  }
  if (typeof capacityKg === 'number' && capacityKg > 0) {
    if (capacityKg >= 16000) return 'tir';
    if (capacityKg >= 6000) return 'kamyon_orta';
    if (capacityKg >= 2000) return 'kamyonet';
    return 'panelvan';
  }
  return '';
}

const VEHICLE_TYPE_ALIASES: Record<string, string[]> = {
  minibus: ['minibus', 'panelvan', 'kapali_van', 'kamyonet'],
  panelvan: ['panelvan', 'kapali_van', 'minibus', 'kamyonet'],
  kapali_van: ['kapali_van', 'panelvan', 'kamyonet'],
  kamyonet: ['kamyonet', 'pickup', 'panelvan', 'kapali_van', 'kamyon_kucuk'],
  kamyon: ['kamyon', 'kamyon_kucuk', 'kamyon_orta', 'kamyon_buyuk', 'tir'],
  kamyon_kucuk: ['kamyon_kucuk', 'kamyon_orta', 'kamyon_buyuk', 'kamyon'],
  kamyon_orta: ['kamyon_orta', 'kamyon_buyuk', 'kamyon', 'tir'],
  kamyon_buyuk: ['kamyon_buyuk', 'tir', 'kamyon'],
  tir: ['tir'],
};

export interface DriverComplianceInput {
  fullName?: string | null;
  srcApproved?: boolean;
  psikoteknikApproved?: boolean;
  documentsVerified?: boolean;
}

export interface VehicleComplianceInput {
  plate?: string | null;
  vehicleType?: string | null;
  brandModel?: string | null;
  loadCapacityKg?: number | null;
}

export interface LoadRequirementInput {
  vehicleType?: string | null;
  weightKg?: number | null;
}

export interface AssignmentComplianceResult {
  allowed: boolean;
  driverOk: boolean;
  vehicleOk: boolean;
  driverError: string | null;
  vehicleError: string | null;
  errors: string[];
}

export function evaluateFleetAssignmentCompliance(params: {
  driver?: DriverComplianceInput | null;
  vehicle?: VehicleComplianceInput | null;
  load: LoadRequirementInput;
}): AssignmentComplianceResult {
  const { driver, vehicle, load } = params;

  let driverOk = true;
  let driverError: string | null = null;
  if (driver) {
    const srcOk = Boolean(driver.srcApproved || driver.documentsVerified);
    const psikoOk = Boolean(driver.psikoteknikApproved || driver.documentsVerified);
    if (!srcOk || !psikoOk) {
      driverOk = false;
      const missing: string[] = [];
      if (!srcOk) missing.push('SRC 3/4');
      if (!psikoOk) missing.push('Psikoteknik');
      driverError = `Şoförün SRC/Psikoteknik onayı eksik (${missing.join(' & ')} onaylanmamış). Atama kilitlendi.`;
    }
  }

  let vehicleOk = true;
  let vehicleError: string | null = null;
  if (vehicle) {
    const reqType = normalizeVehicleCategoryKey(load.vehicleType);
    const vehType = inferVehicleCategoryFromModel(
      vehicle.vehicleType,
      vehicle.brandModel,
      vehicle.loadCapacityKg
    );

    if (reqType && reqType !== 'hepsi' && vehType && vehType !== reqType) {
      const allowedTypes = VEHICLE_TYPE_ALIASES[reqType] ?? [reqType];
      if (!allowedTypes.includes(vehType)) {
        vehicleOk = false;
        vehicleError = `Araç tipi uyumsuz: Yük için "${load.vehicleType}" gerekiyor, seçilen araç (${vehicle.plate || 'Seçili Araç'}) "${vehType}" sınıfında.`;
      }
    }

    const reqWeight = typeof load.weightKg === 'number' ? load.weightKg : 0;
    const capKg = typeof vehicle.loadCapacityKg === 'number' ? vehicle.loadCapacityKg : 0;
    if (vehicleOk && reqWeight > 0 && capKg > 0 && capKg < reqWeight) {
      vehicleOk = false;
      vehicleError = `Araç tonaj kapasitesi yetersiz: Yük ${reqWeight.toLocaleString('tr-TR')} kg, seçilen araç kapasitesi ${capKg.toLocaleString('tr-TR')} kg.`;
    }
  }

  const errors = [driverError, vehicleError].filter((e): e is string => Boolean(e));

  return {
    allowed: driverOk && vehicleOk,
    driverOk,
    vehicleOk,
    driverError,
    vehicleError,
    errors,
  };
}
