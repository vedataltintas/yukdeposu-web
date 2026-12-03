import type { AdminDepartment } from "@/hooks/useAuth";

export type AdminSection =
  | "overview"
  | "carriers"
  | "customers"
  | "invoices"
  | "ledger"
  | "audit"
  | "livemap"
  | "domain"
  | "leads";

export const ALL_SECTIONS: AdminSection[] = [
  "overview", "carriers", "customers", "invoices", "ledger", "audit", "livemap", "domain", "leads",
];

// Built-in fallback when DB-backed custom_departments is not yet loaded.
export const departmentPermissions: Record<string, AdminSection[]> = {
  mudur: ["overview", "carriers", "customers", "invoices", "ledger", "audit", "livemap", "domain", "leads"],
  yazilim: ["overview", "carriers", "customers", "invoices", "ledger", "audit", "livemap", "domain", "leads"],
  muhasebe: ["invoices", "ledger"],
  pazarlama: ["overview", "customers", "carriers", "livemap", "leads"],
  satis: ["overview", "customers", "carriers", "livemap", "leads"],
};

export function getDepartmentSections(
  dept: AdminDepartment | null,
  custom?: Map<string, AdminSection[]> | null,
): AdminSection[] {
  if (!dept) return ALL_SECTIONS;
  return custom?.get(dept) ?? departmentPermissions[dept] ?? [];
}

export function canAccess(
  dept: AdminDepartment | null,
  section: AdminSection,
  custom?: Map<string, AdminSection[]> | null,
): boolean {
  if (!dept) return true; // legacy admins without department: full access
  return getDepartmentSections(dept, custom).includes(section);
}

export const departmentLabels: Record<string, string> = {
  mudur: "Müdür",
  muhasebe: "Muhasebe",
  yazilim: "Yazılım",
  pazarlama: "Pazarlama",
  satis: "Satış",
};

export const departmentScopes: Record<string, { title: string; items: string[] }> = {
  mudur: {
    title: "Tüm yetkiler",
    items: ["Genel bakış", "Taşıyıcılar", "Müşteriler", "Faturalar", "Admin kasa", "Denetim logu"],
  },
  muhasebe: {
    title: "Sadece finans",
    items: ["Faturalar (oluştur/listele)", "Ciro & admin kasa", "Yazılıma müdahale edemez"],
  },
  yazilim: {
    title: "Teknik tam erişim",
    items: ["Tüm panel verilerini görebilir", "Sistem denetim logu"],
  },
  pazarlama: {
    title: "Müşteri & pazar verisi",
    items: ["Genel bakış", "Müşteri listesi", "Taşıyıcı listesi", "Finansa erişimi yok"],
  },
  satis: {
    title: "Satış operasyonu",
    items: ["Genel bakış", "Müşteriler", "Taşıyıcılar", "Finansa erişimi yok"],
  },
};

export const SECTION_LABELS: Record<AdminSection, string> = {
  overview: "Genel Bakış",
  carriers: "Taşıyıcılar",
  customers: "Müşteriler",
  invoices: "Faturalar",
  ledger: "Admin Kasa",
  audit: "Denetim Logu",
  livemap: "Canlı Harita",
  domain: "Alan Adı",
  leads: "İletişim Talepleri",
};
