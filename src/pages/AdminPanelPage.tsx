import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Users,
  Truck,
  Receipt,
  Wallet,
  ShieldAlert,
  History,
  Radio,
  Inbox,
  Package,
  UserCog,
  Plus,
  ChevronRight,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MapTracker } from '@/components/MapTracker';
import { RoleDispatchPanel } from '@/components/RoleDispatchPanel';
import { ServiceContractTemplateCard } from '@/components/ServiceContractTemplateCard';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { apiFetch } from '@/lib/api';
import { statusLabel, vehicleLabel } from '@/lib/constants';
import { departmentLabel } from '@/lib/admin-permissions';
import {
  DEFAULT_SERVICE_CONTRACT_HTML,
  type ContractTemplateRecord,
} from '@/lib/service-contract';
import { toast } from 'sonner';

type AdminSectionKey =
  | 'overview'
  | 'service_contract'
  | 'dispatch'
  | 'livemap'
  | 'users'
  | 'carriers'
  | 'customers'
  | 'loads'
  | 'invoices'
  | 'ledger'
  | 'leads'
  | 'audit';

export function AdminPanelPage() {
  const { role, department } = useAuth();
  const { lang, t } = useLanguage();
  const qc = useQueryClient();
  const [section, setSection] = useState<AdminSectionKey>('overview');
  const [selectedCarrierId, setSelectedCarrierId] = useState<string | null>(null);
  const numLocale = lang === 'en' ? 'en-US' : 'tr-TR';

  const fmtMoney = (n: number) =>
    new Intl.NumberFormat(numLocale, {
      style: 'currency',
      currency: 'TRY',
      maximumFractionDigits: 0,
    }).format(n);

  // Invoice form
  const [invAmount, setInvAmount] = useState('');
  const [invNotes, setInvNotes] = useState('');
  const [invToLedger, setInvToLedger] = useState(true);

  // Ledger form
  const [ledgerAmount, setLedgerAmount] = useState('');
  const [ledgerDesc, setLedgerDesc] = useState('');

  const { data: overview } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () =>
      apiFetch<{
        carriers: number;
        customers: number;
        admins: number;
        open_requests: number;
        active_requests: number;
        completed_requests: number;
        new_leads: number;
        revenue_month: number;
        revenue_year: number;
        cash_total: number;
        cash_month: number;
      }>('/api/admin/overview'),
    enabled: role === 'admin',
  });

  const { data: usersList = [] } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          email: string;
          fullName: string | null;
          role: 'musteri' | 'tasiyici' | 'surucu' | 'driver' | 'admin';
          department: string | null;
          phone: string | null;
          createdAt: string;
        }>
      >('/api/admin/users'),
    enabled: role === 'admin' && section === 'users',
  });

  const { data: carriersList = [] } = useQuery({
    queryKey: ['admin-carriers'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          fullName: string | null;
          email: string;
          phone: string | null;
          shipments: number;
          vehicle_count: number;
          invoice_count: number;
          total_amount: number;
        }>
      >('/api/admin/carriers'),
    enabled: role === 'admin' && section === 'carriers',
  });

  const { data: carrierDetail } = useQuery({
    queryKey: ['admin-carrier-detail', selectedCarrierId],
    queryFn: () =>
      apiFetch<{
        profile: { fullName: string | null; email: string; phone: string | null };
        vehicles: Array<{ id: string; plate: string; brandModel: string | null }>;
        drivers: Array<{
          id: string;
          fullName: string;
          phone: string | null;
          licenseNo: string | null;
          licensePhotoUrl: string | null;
        }>;
        grand_total: number;
      }>(`/api/admin/carriers/${selectedCarrierId}`),
    enabled: role === 'admin' && section === 'carriers' && !!selectedCarrierId,
  });

  const { data: customersList = [] } = useQuery({
    queryKey: ['admin-customers'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          fullName: string | null;
          email: string;
          phone: string | null;
          requests: number;
          completed: number;
          total_spend: number;
        }>
      >('/api/admin/customers'),
    enabled: role === 'admin' && section === 'customers',
  });

  const { data: allLoads = [] } = useQuery({
    queryKey: ['admin-loads'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          title: string;
          vehicleType: string;
          pickupAddress: string;
          deliveryAddress: string;
          status: string;
          customerName: string;
          carrierName: string | null;
        }>
      >('/api/admin/loads'),
    enabled: role === 'admin' && section === 'loads',
  });

  const { data: invoicesList = [] } = useQuery({
    queryKey: ['admin-invoices'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          amount: number;
          source: string;
          notes: string | null;
          issuedAt: string;
          carrierName: string | null;
          customerName: string | null;
        }>
      >('/api/admin/invoices'),
    enabled: role === 'admin' && section === 'invoices',
  });

  const { data: ledgerData } = useQuery({
    queryKey: ['admin-ledger'],
    queryFn: () =>
      apiFetch<{
        rows: Array<{
          id: string;
          amount: number;
          description: string | null;
          carrierName: string | null;
          createdAt: string;
        }>;
        total: number;
      }>('/api/admin/ledger'),
    enabled: role === 'admin' && section === 'ledger',
  });

  const { data: liveMapData } = useQuery({
    queryKey: ['admin-livemap'],
    queryFn: () =>
      apiFetch<{
        carriers: Array<{
          carrierId: string;
          carrierName: string;
          latitude: number;
          longitude: number;
          speedKmh: number | null;
          updatedAt: string;
        }>;
        loads: Array<{
          id: string;
          title: string;
          pickupAddress: string;
          deliveryAddress: string;
          status: string;
        }>;
      }>('/api/admin/live-map'),
    enabled: role === 'admin' && section === 'livemap',
  });

  const { data: leadsList = [] } = useQuery({
    queryKey: ['admin-leads'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          fullName: string;
          email: string | null;
          phone: string | null;
          message: string | null;
          status: string;
          createdAt: string;
        }>
      >('/api/admin/leads'),
    enabled: role === 'admin' && section === 'leads',
  });

  const { data: auditLogs = [] } = useQuery({
    queryKey: ['admin-audit'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          userName: string;
          changedByName: string;
          action: string;
          role: string;
          department: string | null;
          changedAt: string;
        }>
      >('/api/admin/audit'),
    enabled: role === 'admin' && section === 'audit',
  });

  const [savingTemplate, setSavingTemplate] = useState(false);

  const { data: contractTemplate } = useQuery({
    queryKey: ['contract-template'],
    queryFn: () => apiFetch<ContractTemplateRecord>('/api/contract-template'),
    enabled: role === 'admin' && (section === 'service_contract' || section === 'overview'),
  });

  const activeContractTemplate: ContractTemplateRecord = contractTemplate ?? {
    title: 'Lojistik ve Taşıma Hizmet Sözleşmesi',
    contentHtml: DEFAULT_SERVICE_CONTRACT_HTML,
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedByName: 'Sistem Varsayılan Şablonu',
  };

  const handleSaveContractTemplate = async (next: { title: string; contentHtml: string }) => {
    setSavingTemplate(true);
    try {
      const updated = await apiFetch<ContractTemplateRecord>('/api/contract-template', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      qc.setQueryData(['contract-template'], updated);
      toast.success(
        `Hizmet Sözleşmesi ana şablonu (v${updated.version}) kaydedildi. Yeni ihalelerde güncel hükümler geçerli olacak.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sözleşme şablonu kaydedilemedi.');
    } finally {
      setSavingTemplate(false);
    }
  };

  if (role !== 'admin') {
    return (
      <div className="container mx-auto flex flex-col items-center gap-3 p-12 text-center">
        <ShieldAlert className="h-10 w-10 text-destructive" />
        <h1 className="text-2xl font-semibold">{t('Yetkisiz Erişim', 'Unauthorized Access')}</h1>
        <p className="text-muted-foreground">
          {t(
            'Web yönetim panelini görüntülemek için yönetici (admin) yetkisi gereklidir.',
            'Administrator permissions are required to access the web management console.'
          )}
        </p>
      </div>
    );
  }

  const handleRoleUpdate = async (
    userId: string,
    nextRole: 'musteri' | 'tasiyici' | 'surucu' | 'driver' | 'admin',
    nextDept?: string | null
  ) => {
    try {
      await apiFetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole, department: nextDept ?? null }),
      });
      toast.success(t('Kullanıcı yetkisi güncellendi.', 'User role updated.'));
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Yetki güncellenemedi.', 'Could not update role.')
      );
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/invoices', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(invAmount),
          notes: invNotes,
          addToLedger: invToLedger,
        }),
      });
      setInvAmount('');
      setInvNotes('');
      toast.success(t('Fatura oluşturuldu.', 'Invoice created.'));
      qc.invalidateQueries({ queryKey: ['admin-invoices'] });
      qc.invalidateQueries({ queryKey: ['admin-ledger'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Fatura oluşturulamadı.', 'Could not create invoice.')
      );
    }
  };

  const handleCreateLedger = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/ledger', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(ledgerAmount),
          description: ledgerDesc,
        }),
      });
      setLedgerAmount('');
      setLedgerDesc('');
      toast.success(t('Kasa kaydı eklendi.', 'Ledger entry added.'));
      qc.invalidateQueries({ queryKey: ['admin-ledger'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Kayıt eklenemedi.', 'Could not add ledger entry.')
      );
    }
  };

  const handleLeadStatus = async (leadId: string, status: string) => {
    try {
      await apiFetch(`/api/admin/leads/${leadId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(t('Talep durumu güncellendi.', 'Lead status updated.'));
      qc.invalidateQueries({ queryKey: ['admin-leads'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Güncellenemedi.', 'Update failed.'));
    }
  };

  const navItems: Array<{
    key: AdminSectionKey;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    { key: 'overview', label: t('Genel Bakış', 'Overview'), icon: LayoutDashboard },
    { key: 'service_contract', label: 'Hizmet Sözleşmesi', icon: FileText },
    { key: 'dispatch', label: t('Araç & Sürücü Atama', 'Vehicle & Driver Dispatch'), icon: Truck },
    { key: 'livemap', label: t('Canlı Harita', 'Live Map'), icon: Radio },
    { key: 'users', label: t('Kullanıcı & Roller', 'Users & Roles'), icon: UserCog },
    { key: 'carriers', label: t('Taşıyıcılar', 'Carriers'), icon: Truck },
    { key: 'customers', label: t('Müşteriler', 'Customers'), icon: Users },
    { key: 'loads', label: t('Yük Talepleri', 'Load Requests'), icon: Package },
    { key: 'invoices', label: t('Faturalar', 'Invoices'), icon: Receipt },
    { key: 'ledger', label: t('Admin Kasa', 'Admin Ledger'), icon: Wallet },
    { key: 'leads', label: t('İletişim Talepleri', 'Contact Leads'), icon: Inbox },
    { key: 'audit', label: t('Denetim Logu', 'Audit Log'), icon: History },
  ];

  return (
    <div className="container mx-auto grid gap-6 px-4 py-6 md:grid-cols-[240px_1fr]">
      <aside className="space-y-1">
        <div className="mb-3 px-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('Web Yönetim Paneli', 'Admin Console')}
          </h2>
          {department && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('Departman', 'Department')}:{' '}
              <span className="font-semibold text-foreground">
                {departmentLabel(department, lang)}
              </span>
            </p>
          )}
        </div>
        {navItems.map((it) => (
          <button
            key={it.key}
            type="button"
            onClick={() => setSection(it.key)}
            className={`w-full flex items-center gap-2 rounded-md px-3 py-2 text-sm text-left transition-colors ${
              section === it.key
                ? 'bg-primary text-primary-foreground font-medium'
                : 'hover:bg-muted text-foreground'
            }`}
          >
            <it.icon className="h-4 w-4 shrink-0" />
            <span>{it.label}</span>
          </button>
        ))}
      </aside>

      <main className="min-w-0 space-y-6">
        {section === 'service_contract' && (
          <div className="space-y-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Hizmet Sözleşmesi Yönetimi</h1>
              <p className="text-sm text-muted-foreground">
                Kabul edilen ihalelerde otomatik oluşturulan ana sözleşme şablonunu düzenleyin ve yeni ihaleler için yayınlayın.
              </p>
            </div>
            <ServiceContractTemplateCard
              template={activeContractTemplate}
              canEdit
              saving={savingTemplate}
              onSaveTemplate={handleSaveContractTemplate}
            />
          </div>
        )}

        {section === 'dispatch' && <RoleDispatchPanel />}

        {section === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{t('Genel Bakış', 'Overview')}</h1>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Anlık operasyon, yük akışı ve finansal kasa metrikleri.',
                  'Real-time logistics operations, freight activity, and financial ledger metrics.'
                )}
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { label: t('Taşıyıcı Sayısı', 'Carriers'), value: overview?.carriers ?? 0, target: 'carriers' as const },
                { label: t('Müşteri Sayısı', 'Customers'), value: overview?.customers ?? 0, target: 'customers' as const },
                { label: t('Açık Yük İlanı', 'Open Loads'), value: overview?.open_requests ?? 0, target: 'loads' as const },
                { label: t('Aktif Taşıma', 'Active Shipments'), value: overview?.active_requests ?? 0, target: 'loads' as const },
                { label: t('Yeni İletişim Talebi', 'New Leads'), value: overview?.new_leads ?? 0, target: 'leads' as const },
                { label: t('Bu Ay Ciro', 'Monthly Revenue'), value: fmtMoney(overview?.revenue_month ?? 0), target: 'invoices' as const },
                { label: t('Bu Yıl Ciro', 'Annual Revenue'), value: fmtMoney(overview?.revenue_year ?? 0), target: 'invoices' as const },
                { label: t('Kasa Toplamı', 'Ledger Balance'), value: fmtMoney(overview?.cash_total ?? 0), target: 'ledger' as const },
                {
                  label: 'Hizmet Sözleşmesi Şablonu',
                  value: `v${activeContractTemplate.version}`,
                  target: 'service_contract' as const,
                },
              ].map((stat) => (
                <button
                  key={stat.label}
                  type="button"
                  onClick={() => setSection(stat.target)}
                  className="group block w-full text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Card className="h-full transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-md cursor-pointer">
                    <CardHeader className="pb-2 flex flex-row items-center justify-between gap-1 space-y-0">
                      <CardTitle className="text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                        {stat.label}
                      </CardTitle>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold tabular-nums">{stat.value}</div>
                    </CardContent>
                  </Card>
                </button>
              ))}
            </div>
          </div>
        )}

        {section === 'livemap' && (
          <div className="space-y-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">
                {t('Canlı Filo & Yük Haritası', 'Live Fleet & Freight Map')}
              </h1>
              <p className="text-sm text-muted-foreground">
                {t('Konum paylaşan taşıyıcılar', 'Broadcasting carriers')} (
                {liveMapData?.carriers.length ?? 0}) · {t('aktif işler', 'active jobs')} (
                {liveMapData?.loads.length ?? 0}).
              </p>
            </div>
            <MapTracker
              markers={(liveMapData?.carriers ?? []).map((c) => ({
                lat: c.latitude,
                lng: c.longitude,
                label: c.carrierName,
              }))}
              className="h-[420px] w-full rounded-xl border"
            />
          </div>
        )}

        {section === 'users' && (
          <Card>
            <CardHeader>
              <CardTitle>{t('Kullanıcı & Rol Yönetimi', 'Users & Role Management')}</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-2.5 pr-4">{t('Ad / E-posta', 'Name / Email')}</th>
                    <th className="py-2.5 pr-4">{t('Mevcut Rol', 'Current Role')}</th>
                    <th className="py-2.5 pr-4">{t('İşlem', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 pr-4">
                        <div className="font-medium">{u.fullName || t('İsimsiz', 'Unnamed')}</div>
                        <div className="text-xs text-muted-foreground">{u.email}</div>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        {u.role}
                        {u.department ? ` · ${departmentLabel(u.department, lang)}` : ''}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-1.5">
                          {(['musteri', 'tasiyici', 'surucu', 'driver', 'admin'] as const).map((r) => (
                            <Button
                              key={r}
                              size="sm"
                              variant={u.role === r ? 'default' : 'outline'}
                              onClick={() => handleRoleUpdate(u.id, r, r === 'admin' ? 'mudur' : null)}
                            >
                              {r}
                            </Button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        {section === 'carriers' && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>
                  {t('Taşıyıcılar', 'Carriers')} ({carriersList.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="py-2 pr-4">{t('Taşıyıcı', 'Carrier')}</th>
                      <th className="py-2 pr-4 text-right">{t('Araç', 'Vehicles')}</th>
                      <th className="py-2 pr-4 text-right">{t('Teslimat', 'Deliveries')}</th>
                      <th className="py-2 pr-4 text-right">{t('Toplam Tutar', 'Total Billed')}</th>
                      <th className="py-2 pl-4 text-right">{t('Detay', 'Details')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {carriersList.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 pr-4">
                          <div className="font-medium">{c.fullName || c.email}</div>
                          <div className="text-xs text-muted-foreground">{c.phone || c.email}</div>
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums">{c.vehicle_count}</td>
                        <td className="py-3 pr-4 text-right tabular-nums">{c.shipments}</td>
                        <td className="py-3 pr-4 text-right tabular-nums">{fmtMoney(c.total_amount)}</td>
                        <td className="py-3 pl-4 text-right">
                          <Button
                            size="sm"
                            variant={selectedCarrierId === c.id ? 'default' : 'outline'}
                            onClick={() =>
                              setSelectedCarrierId(selectedCarrierId === c.id ? null : c.id)
                            }
                          >
                            {selectedCarrierId === c.id ? t('Gizle', 'Hide') : t('İncele', 'Inspect')}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            {selectedCarrierId && carrierDetail && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    {t('Taşıyıcı Filo Detayı:', 'Carrier Fleet Details:')}{' '}
                    {carrierDetail.profile.fullName || carrierDetail.profile.email}
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-6 md:grid-cols-2 text-sm">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-muted-foreground">
                      {t('Araçlar', 'Vehicles')} ({carrierDetail.vehicles.length})
                    </div>
                    {carrierDetail.vehicles.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {t('Kayıtlı araç yok.', 'No registered vehicles.')}
                      </p>
                    ) : (
                      <div className="divide-y rounded-lg border">
                        {carrierDetail.vehicles.map((v) => (
                          <div key={v.id} className="p-2.5">
                            <span className="font-mono font-semibold">{v.plate}</span>
                            {v.brandModel && (
                              <span className="ml-2 text-xs text-muted-foreground">
                                · {v.brandModel}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-muted-foreground">
                      {t('Sürücüler', 'Drivers')} ({carrierDetail.drivers.length})
                    </div>
                    {carrierDetail.drivers.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {t('Kayıtlı sürücü yok.', 'No registered drivers.')}
                      </p>
                    ) : (
                      <div className="divide-y rounded-lg border">
                        {carrierDetail.drivers.map((d) => (
                          <div key={d.id} className="flex items-center gap-3 p-2.5">
                            {d.licensePhotoUrl && (
                              <img
                                src={d.licensePhotoUrl}
                                alt={`${d.fullName} license`}
                                className="h-9 w-12 rounded border object-cover shrink-0"
                              />
                            )}
                            <div>
                              <div className="font-medium">{d.fullName}</div>
                              <div className="text-xs text-muted-foreground">
                                {d.phone || '-'} {d.licenseNo ? `· ${d.licenseNo}` : ''}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {section === 'customers' && (
          <Card>
            <CardHeader>
              <CardTitle>
                {t('Müşteriler', 'Customers')} ({customersList.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-2 pr-4">{t('Müşteri', 'Customer')}</th>
                    <th className="py-2 pr-4 text-right">{t('Toplam İlan', 'Total Loads')}</th>
                    <th className="py-2 pr-4 text-right">{t('Tamamlanan', 'Completed')}</th>
                    <th className="py-2 pr-4 text-right">{t('Harcama', 'Spend')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {customersList.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 pr-4">
                        <div className="font-medium">{c.fullName || c.email}</div>
                        <div className="text-xs text-muted-foreground">{c.phone || c.email}</div>
                      </td>
                      <td className="py-3 pr-4 text-right tabular-nums">{c.requests}</td>
                      <td className="py-3 pr-4 text-right tabular-nums">{c.completed}</td>
                      <td className="py-3 pr-4 text-right tabular-nums">{fmtMoney(c.total_spend)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        {section === 'loads' && (
          <Card>
            <CardHeader>
              <CardTitle>
                {t('Tüm Yük Talepleri', 'All Load Requests')} ({allLoads.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-2 pr-4">{t('Başlık', 'Title')}</th>
                    <th className="py-2 pr-4">{t('Güzergâh', 'Route')}</th>
                    <th className="py-2 pr-4">{t('Müşteri', 'Customer')}</th>
                    <th className="py-2 pr-4">{t('Durum', 'Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {allLoads.map((l) => (
                    <tr key={l.id}>
                      <td className="py-3 pr-4">
                        <div className="font-medium">{l.title}</div>
                        <div className="text-xs text-muted-foreground">
                          {vehicleLabel(l.vehicleType, lang)}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        {l.pickupAddress} → {l.deliveryAddress}
                      </td>
                      <td className="py-3 pr-4 text-xs">{l.customerName}</td>
                      <td className="py-3 pr-4 text-xs">{statusLabel(l.status, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        {section === 'invoices' && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>{t('Yeni Fatura Oluştur', 'Create Invoice')}</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateInvoice} className="grid gap-3 md:grid-cols-3 items-end">
                  <div className="space-y-1">
                    <Label htmlFor="inv-amount">{t('Tutar (TL)', 'Amount (TL)')}</Label>
                    <Input
                      id="inv-amount"
                      type="number"
                      required
                      min="1"
                      value={invAmount}
                      onChange={(e) => setInvAmount(e.target.value)}
                      placeholder="15000"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="inv-notes">{t('Açıklama', 'Notes')}</Label>
                    <Input
                      id="inv-notes"
                      value={invNotes}
                      onChange={(e) => setInvNotes(e.target.value)}
                      placeholder={t('Sefer faturası', 'Freight invoice')}
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={invToLedger}
                        onChange={(e) => setInvToLedger(e.target.checked)}
                      />
                      {t('Kasaya ekle', 'Add to ledger')}
                    </label>
                    <Button type="submit" size="sm">
                      <Plus className="h-4 w-4" /> {t('Oluştur', 'Create')}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>
                  {t('Faturalar', 'Invoices')} ({invoicesList.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-y text-sm">
                {invoicesList.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between py-3">
                    <div>
                      <div className="font-medium">
                        {inv.notes || t('Taşıma Faturası', 'Freight Invoice')}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(inv.issuedAt).toLocaleDateString(numLocale)} · {inv.source}
                      </div>
                    </div>
                    <div className="font-bold tabular-nums">{fmtMoney(inv.amount)}</div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        {section === 'ledger' && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>
                  {t('Admin Kasa', 'Admin Ledger')} · {t('Toplam', 'Total')}:{' '}
                  {fmtMoney(ledgerData?.total ?? 0)}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateLedger} className="grid gap-3 md:grid-cols-3 items-end">
                  <div className="space-y-1">
                    <Label htmlFor="led-amt">
                      {t('Tutar (TL, gider için -)', 'Amount (TL, negative for expense)')}
                    </Label>
                    <Input
                      id="led-amt"
                      type="number"
                      required
                      value={ledgerAmount}
                      onChange={(e) => setLedgerAmount(e.target.value)}
                      placeholder="5000"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="led-desc">{t('Açıklama', 'Description')}</Label>
                    <Input
                      id="led-desc"
                      required
                      value={ledgerDesc}
                      onChange={(e) => setLedgerDesc(e.target.value)}
                      placeholder={t('Komisyon geliri', 'Commission revenue')}
                    />
                  </div>
                  <Button type="submit" size="sm">
                    <Plus className="h-4 w-4" /> {t('Kasa Kaydı Ekle', 'Add Ledger Entry')}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="divide-y pt-4 text-sm">
                {(ledgerData?.rows ?? []).map((row) => (
                  <div key={row.id} className="flex items-center justify-between py-3">
                    <div>
                      <div className="font-medium">
                        {row.description || t('Kasa Hareketi', 'Ledger Entry')}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(row.createdAt).toLocaleString(numLocale)}
                      </div>
                    </div>
                    <div className="font-bold tabular-nums">{fmtMoney(row.amount)}</div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        {section === 'leads' && (
          <Card>
            <CardHeader>
              <CardTitle>
                {t('İletişim Talepleri', 'Contact Leads')} ({leadsList.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y">
              {leadsList.map((lead) => (
                <div key={lead.id} className="py-4 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="font-semibold">{lead.fullName}</div>
                    <div className="text-xs text-muted-foreground">
                      {lead.email || '-'} · {lead.phone || '-'}
                    </div>
                    {lead.message && <p className="text-sm text-foreground">{lead.message}</p>}
                  </div>
                  <select
                    value={lead.status}
                    onChange={(e) => handleLeadStatus(lead.id, e.target.value)}
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="new">{t('Yeni', 'New')}</option>
                    <option value="contacted">{t('İletişime Geçildi', 'Contacted')}</option>
                    <option value="qualified">{t('Nitelikli', 'Qualified')}</option>
                    <option value="closed">{t('Kapalı', 'Closed')}</option>
                  </select>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {section === 'audit' && (
          <Card>
            <CardHeader>
              <CardTitle>{t('Rol & Yetki Denetim Logu', 'Role & Permission Audit Log')}</CardTitle>
            </CardHeader>
            <CardContent className="divide-y text-xs">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-3 flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="font-semibold">{log.userName}</span> → {log.role}
                    {log.department ? ` (${departmentLabel(log.department, lang)})` : ''} ·{' '}
                    {log.action}
                  </div>
                  <div className="text-muted-foreground tabular-nums">
                    {t('İşlemi yapan:', 'Changed by:')} {log.changedByName} ·{' '}
                    {new Date(log.changedAt).toLocaleString(numLocale)}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
