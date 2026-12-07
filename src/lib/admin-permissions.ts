import type { AdminDepartment } from '@/hooks/useAuth';
import type { AppLanguage } from '@/hooks/useLanguage';

export type AdminSection =
  | 'overview'
  | 'carriers'
  | 'customers'
  | 'invoices'
  | 'ledger'
  | 'audit'
  | 'livemap'
  | 'domain'
  | 'leads';

export const ALL_SECTIONS: AdminSection[] = [
  'overview',
  'carriers',
  'customers',
  'invoices',
  'ledger',
  'audit',
  'livemap',
  'domain',
  'leads',
];

export const departmentPermissions: Record<string, AdminSection[]> = {
  super_admin: ALL_SECTIONS,
  mudur: ALL_SECTIONS,
  yazilim: ALL_SECTIONS,
  muhasebe: ['invoices', 'ledger', 'audit'],
  operasyon: ['overview', 'carriers', 'customers', 'livemap'],
  hukuk: ['overview', 'audit'],
  pazarlama: ['overview', 'customers', 'carriers', 'livemap', 'leads'],
  satis: ['overview', 'customers', 'carriers', 'livemap', 'leads'],
};

export function getDepartmentSections(
  dept: AdminDepartment | null,
  custom?: Map<string, AdminSection[]> | null
): AdminSection[] {
  if (!dept) return ALL_SECTIONS;
  return custom?.get(dept) ?? departmentPermissions[dept] ?? [];
}

export function canAccess(
  dept: AdminDepartment | null,
  section: AdminSection,
  custom?: Map<string, AdminSection[]> | null
): boolean {
  if (!dept) return true;
  return getDepartmentSections(dept, custom).includes(section);
}

export const departmentLabels: Record<string, string> = {
  super_admin: 'Süper Yönetici',
  mudur: 'Müdür',
  muhasebe: 'Muhasebe ve Finans',
  operasyon: 'Operasyon ve Saha Denetimi',
  hukuk: 'Uyuşmazlık ve Hukuk Birimi',
  yazilim: 'Yazılım ve Teknik Destek',
  pazarlama: 'Pazarlama ve Büyüme',
  satis: 'Satış',
};

export const departmentLabelsEn: Record<string, string> = {
  super_admin: 'Super Admin',
  mudur: 'Manager',
  muhasebe: 'Accounting & Finance',
  operasyon: 'Operations & Field Audit',
  hukuk: 'Disputes & Legal',
  yazilim: 'Engineering & Tech Support',
  pazarlama: 'Marketing & Growth',
  satis: 'Sales',
};

export const departmentLabel = (key: string, lang: AppLanguage = 'tr') =>
  lang === 'en'
    ? departmentLabelsEn[key] ?? key
    : departmentLabels[key] ?? key;
