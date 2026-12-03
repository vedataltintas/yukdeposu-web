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
  mudur: ALL_SECTIONS,
  yazilim: ALL_SECTIONS,
  muhasebe: ['invoices', 'ledger'],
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
  mudur: 'Müdür',
  muhasebe: 'Muhasebe',
  yazilim: 'Yazılım',
  pazarlama: 'Pazarlama',
  satis: 'Satış',
};

export const departmentLabelsEn: Record<string, string> = {
  mudur: 'Manager',
  muhasebe: 'Accounting',
  yazilim: 'Engineering',
  pazarlama: 'Marketing',
  satis: 'Sales',
};

export const departmentLabel = (key: string, lang: AppLanguage = 'tr') =>
  lang === 'en'
    ? departmentLabelsEn[key] ?? key
    : departmentLabels[key] ?? key;
