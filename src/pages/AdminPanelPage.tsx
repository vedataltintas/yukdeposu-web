import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { doc, setDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  Banknote,
  Building2,
  FileCheck2,
  FileText,
  Gavel,
  LayoutDashboard,
  Lock,
  Package,
  Plus,
  Radio,
  Receipt,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MapTracker } from '@/components/MapTracker';
import { RoleDispatchPanel } from '@/components/RoleDispatchPanel';
import {
  AdminExecutiveOverview,
  type LiveAdminOverviewMetrics,
} from '@/components/admin/AdminExecutiveOverview';
import { AdminRbacDepartments } from '@/components/admin/AdminRbacDepartments';
import { AdminLegalTemplates } from '@/components/admin/AdminLegalTemplates';
import { AdminDisputeCenter } from '@/components/admin/AdminDisputeCenter';
import { AdminFinanceEscrow } from '@/components/admin/AdminFinanceEscrow';
import { AdminBddkAccountingModule } from '@/components/admin/AdminBddkAccountingModule';
import { AdminKycFleetBlacklist } from '@/components/admin/AdminKycFleetBlacklist';
import { AdminCmsTickets } from '@/components/admin/AdminCmsTickets';
import { AdminAuditLogs, type LiveRoleAuditRow } from '@/components/admin/AdminAuditLogs';
import { AdminExchangeRateCard } from '@/components/admin/AdminExchangeRateCard';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { useCurrency } from '@/hooks/useCurrency';
import { apiFetch } from '@/lib/api';
import { departmentLabel } from '@/lib/admin-permissions';
import { statusLabel, vehicleLabel } from '@/lib/constants';
import {
  createImmutableAuditEntry,
  formatTrMoney,
  isDocumentExpired,
  loadEnterpriseAdminState,
  saveEnterpriseAdminState,
  staffHasPermission,
  type AdminModuleKey,
  type EnterpriseAdminState,
} from '@/lib/enterprise-admin-store';
import { getFirestoreDbOrNull } from '@/lib/firebase';
import { resolveClientAuditIp, type ContractTemplateRecord } from '@/lib/service-contract';
import {
  loadAllDriverDocSubmissions,
  type DriverDocumentSubmission,
} from '@/lib/driver-doc-submissions';
import {
  findCarrierSubMerchantProfile,
  formatIbanDisplay,
  loadBddkFinanceState,
} from '@/lib/bddk-finance-store';

type LiveOpsSubTab = 'users' | 'carriers' | 'customers' | 'invoices' | 'ledger' | 'settlements' | 'leads';

function resolveAdminSectionFromPath(pathname: string): AdminModuleKey {
  const clean = pathname.replace(/^\/admin\/?/, '').replace(/\/$/, '').toLowerCase();
  if (clean === 'evrak-onay' || clean === 'belge-onay' || clean === 'kyc') return 'kyc';
  if (clean === 'rbac') return 'rbac';
  if (clean === 'legal') return 'legal';
  if (clean === 'disputes') return 'disputes';
  if (clean === 'finans' || clean === 'finance' || clean === 'mutabakat') return 'finance';
  if (clean === 'cms') return 'cms';
  if (clean === 'audit') return 'audit';
  if (clean === 'dispatch') return 'dispatch';
  if (clean === 'livemap') return 'livemap';
  if (clean === 'loads') return 'loads';
  if (clean === 'carriers_customers' || clean === 'uyeler') return 'carriers_customers';
  return 'executive';
}

function sectionToAdminPath(key: AdminModuleKey): string {
  if (key === 'executive') return '/admin';
  if (key === 'kyc') return '/admin/evrak-onay';
  if (key === 'finance') return '/admin/finans';
  return `/admin/${key}`;
}

export function AdminPanelPage() {
  const { role, isDemo } = useAuth();
  const { t } = useLanguage();
  const { textCode: currencyTextCode } = useCurrency();
  const qc = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();

  const [section, setSectionState] = useState<AdminModuleKey>(() =>
    resolveAdminSectionFromPath(location.pathname)
  );
  const [financeView, setFinanceView] = useState<'settlements' | 'bddk' | 'escrow'>('settlements');
  const [settlementReceiptMap, setSettlementReceiptMap] = useState<Record<string, string>>({});
  const [liveOpsTab, setLiveOpsTab] = useState<LiveOpsSubTab>('users');
  const [kycLiveFilter, setKycLiveFilter] = useState<'drivers' | 'uploaded' | 'all'>('drivers');
  const [docSubmissions, setDocSubmissions] = useState<Record<string, DriverDocumentSubmission>>(
    () => loadAllDriverDocSubmissions()
  );
  const [previewDocImage, setPreviewDocImage] = useState<{ title: string; url: string } | null>(
    null
  );
  const [selectedCarrierId, setSelectedCarrierId] = useState<string | null>(null);
  const [clientIp, setClientIp] = useState<string>('Doğrulanmış Oturum');

  const setSection = useCallback(
    (next: AdminModuleKey) => {
      setSectionState(next);
      const targetPath = sectionToAdminPath(next);
      if (location.pathname !== targetPath) {
        navigate(targetPath);
      }
    },
    [location.pathname, navigate]
  );

  useEffect(() => {
    setSectionState(resolveAdminSectionFromPath(location.pathname));
  }, [location.pathname]);

  useEffect(() => {
    const syncSubs = () => setDocSubmissions(loadAllDriverDocSubmissions());
    window.addEventListener('driver-doc-submissions-updated', syncSubs);
    window.addEventListener('storage', syncSubs);
    return () => {
      window.removeEventListener('driver-doc-submissions-updated', syncSubs);
      window.removeEventListener('storage', syncSubs);
    };
  }, []);

  // Kurumsal Süper Yönetici Durumu (Yerel kalıcı + kritik denetim kayıtları Firestore'a yazılır)
  const [enterpriseState, setEnterpriseState] = useState<EnterpriseAdminState>(() =>
    loadEnterpriseAdminState()
  );

  useEffect(() => {
    saveEnterpriseAdminState(enterpriseState);
  }, [enterpriseState]);

  useEffect(() => {
    let mounted = true;
    resolveClientAuditIp().then((ip) => {
      if (mounted) setClientIp(ip);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const activeStaff =
    enterpriseState.staff.find((s) => s.id === enterpriseState.activeStaffId) ??
    enterpriseState.staff[0];

  const activeDepartmentName =
    enterpriseState.departments.find((d) => d.key === activeStaff?.departmentKey)?.name ??
    'Süper Yönetici';

  const handleUpdateState = useCallback(
    (updater: (prev: EnterpriseAdminState) => EnterpriseAdminState) => {
      setEnterpriseState((prev) => updater(prev));
    },
    []
  );

  // Değiştirilemez Güvenlik Günlüğü Kaydedici (Hem yerel zincir hem Firestore /immutable_audit_logs)
  const handleRecordAudit = useCallback(
    (entry: { module: string; actionSummary: string; targetRef: string }) => {
      const actorName = activeStaff?.fullName ?? 'Süper Yönetici';
      const actorDepartment = activeDepartmentName;

      void (async () => {
        const previousHash = enterpriseState.auditLogs[0]?.integrityHash ?? 'GENESIS';
        const auditRow = await createImmutableAuditEntry({
          actorName,
          actorDepartment,
          module: entry.module,
          actionSummary: entry.actionSummary,
          targetRef: entry.targetRef,
          ipAddress: clientIp,
          previousHash,
        });

        setEnterpriseState((prev) => ({
          ...prev,
          auditLogs: [auditRow, ...prev.auditLogs],
        }));

        // Best-effort Firestore salt-eklenir denetim koleksiyonuna yaz (update/delete kurallarda kapalıdır)
        try {
          const db = getFirestoreDbOrNull();
          if (db && role === 'admin' && !isDemo) {
            await setDoc(doc(db, 'immutable_audit_logs', auditRow.id), {
              id: auditRow.id,
              timestamp: auditRow.timestamp,
              actorName: auditRow.actorName.slice(0, 120),
              actorDepartment: auditRow.actorDepartment.slice(0, 120),
              module: auditRow.module.slice(0, 80),
              actionSummary: auditRow.actionSummary.slice(0, 1000),
              targetRef: auditRow.targetRef.slice(0, 160),
              ipAddress: auditRow.ipAddress.slice(0, 80),
              integrityHash: auditRow.integrityHash.slice(0, 128),
            });
          }
        } catch {
          // Offline veya sınırlı izin durumunda yerel zincir kayıtları kesintisiz çalışır
        }
      })();
    },
    [activeStaff?.fullName, activeDepartmentName, clientIp, enterpriseState.auditLogs, isDemo, role]
  );

  // Canlı Firestore / API Sorguları (Mevcut operasyon ekranlarının tamamı korunur)
  const { data: liveOverview } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => apiFetch<LiveAdminOverviewMetrics>('/api/admin/overview'),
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
          companyName?: string | null;
          taxNo?: string | null;
          role: 'musteri' | 'tasiyici' | 'surucu' | 'driver' | 'admin';
          department: string | null;
          phone: string | null;
          documentsVerified?: boolean;
          srcApproved?: boolean;
          psikoteknikApproved?: boolean;
          ruhsatK1K2Approved?: boolean;
          isCorporateVerified?: boolean;
          taxCertificateFileName?: string | null;
          createdAt: string;
        }>
      >('/api/admin/users'),
    enabled: role === 'admin' && section === 'carriers_customers' && liveOpsTab === 'users',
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
    enabled: role === 'admin' && section === 'carriers_customers' && liveOpsTab === 'carriers',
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
    enabled:
      role === 'admin' &&
      section === 'carriers_customers' &&
      liveOpsTab === 'carriers' &&
      !!selectedCarrierId,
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
    enabled: role === 'admin' && section === 'carriers_customers' && liveOpsTab === 'customers',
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
    enabled: role === 'admin' && section === 'carriers_customers' && liveOpsTab === 'invoices',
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
    enabled: role === 'admin' && section === 'carriers_customers' && liveOpsTab === 'ledger',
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
    enabled: role === 'admin' && section === 'carriers_customers' && liveOpsTab === 'leads',
  });

  const { data: liveRoleAuditLogs = [] } = useQuery({
    queryKey: ['admin-audit'],
    queryFn: () => apiFetch<LiveRoleAuditRow[]>('/api/admin/audit'),
    enabled: role === 'admin' && section === 'audit',
  });

  const { data: settlementsData } = useQuery({
    queryKey: ['admin-settlements'],
    queryFn: () =>
      apiFetch<{
        rows: Array<{
          id: string;
          settlementCode: string;
          requestId: string;
          requestCode: string | null;
          loadTitle: string;
          customerName: string | null;
          carrierId?: string | null;
          carrierName: string | null;
          carrierCompanyName?: string | null;
          carrierTaxNo?: string | null;
          carrierEmail?: string | null;
          carrierPhone?: string | null;
          finalPrice: number;
          commissionRate: number;
          commissionAmount: number;
          netPayoutAmount: number;
          status: string;
          deliveredAt: string | null;
          paidAt: string | null;
          reconciliationDueAt?: string | null;
          reconciliationDaysLeft?: number | null;
          notes: string | null;
          createdAt: string;
        }>;
        summary: {
          count: number;
          totalVolume: number;
          totalCommission: number;
          totalNetPayout: number;
          pendingPayoutTotal: number;
        };
      }>('/api/admin/settlements'),
    enabled:
      role === 'admin' &&
      (section === 'finance' || (section === 'carriers_customers' && liveOpsTab === 'settlements')),
  });

  // Canlı Fatura & Kasa Formları
  const [invAmount, setInvAmount] = useState('');
  const [invNotes, setInvNotes] = useState('');
  const [invToLedger, setInvToLedger] = useState(true);
  const [ledgerAmount, setLedgerAmount] = useState('');
  const [ledgerDesc, setLedgerDesc] = useState('');

  // Ana Hizmet Sözleşmesi Şablonunu Canlı API ile Eşitle
  const handleSyncPrimaryContractTemplate = async (next: {
    title: string;
    contentHtml: string;
  }) => {
    const updated = await apiFetch<ContractTemplateRecord>('/api/contract-template', {
      method: 'PUT',
      body: JSON.stringify(next),
    });
    qc.setQueryData(['contract-template'], updated);
  };

  if (role !== 'admin') {
    return (
      <div className="container mx-auto flex flex-col items-center gap-3 p-12 text-center">
        <ShieldAlert className="h-10 w-10 text-destructive" />
        <h1 className="text-2xl font-semibold">{t('Yetkisiz Erişim', 'Unauthorized Access')}</h1>
        <p className="text-muted-foreground">
          {t(
            'Kurumsal Süper Yönetici Panelini görüntülemek için yönetici (admin) yetkisi gereklidir.',
            'Administrator (admin) privileges are required to access the Admin Panel.'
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
      handleRecordAudit({
        module: 'Canlı Kullanıcı & Roller',
        actionSummary: `${activeStaff.fullName}, ${userId} kullanıcısının sistem rolünü "${nextRole}" olarak güncelledi.`,
        targetRef: userId,
      });
      toast.success(t('Kullanıcı yetkisi güncellendi.', 'User role updated.'));
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Yetki güncellenemedi.', 'Could not update role.'));
    }
  };

  const handleDocumentApproval = async (
    userId: string,
    payload: {
      srcApproved?: boolean;
      psikoteknikApproved?: boolean;
      ruhsatK1K2Approved?: boolean;
      documentsVerified?: boolean;
      isCorporateVerified?: boolean;
    }
  ) => {
    try {
      await apiFetch(`/api/admin/users/${userId}/documents`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      handleRecordAudit({
        module:
          payload.isCorporateVerified !== undefined
            ? 'Kurumsal Vergi Levhası Onayı'
            : 'Evrak Onay (SRC / Psikoteknik / Ruhsat)',
        actionSummary: `${activeStaff.fullName}, ${userId} kullanıcısının evrak / kurumsal onay durumunu güncelledi.`,
        targetRef: userId,
      });
      toast.success(
        payload.isCorporateVerified !== undefined
          ? payload.isCorporateVerified
            ? 'Kurumsal vergi levhası onaylandı (Vadeli ilan yetkisi açıldı).'
            : 'Kurumsal vergi levhası onayı kaldırıldı.'
          : t('Evrak onay durumu güncellendi.', 'Document verification status updated.')
      );
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Evrak durumu güncellenemedi.', 'Could not update documents.'));
    }
  };

  const handleSettlementStatus = async (
    settlementId: string,
    status: 'pending_reconciliation' | 'pending_payout' | 'paid' | 'disputed',
    receiptNote?: string
  ) => {
    try {
      const cleanNote = receiptNote?.trim();
      await apiFetch(`/api/admin/settlements/${settlementId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(cleanNote ? { notes: `Dekont/Ref: ${cleanNote}` } : {}),
        }),
      });
      handleRecordAudit({
        module: 'Mutabakat & Hakediş',
        actionSummary: `${activeStaff.fullName}, ${settlementId} mutabakat kaydını "${status}" durumuna aldı.${cleanNote ? ` (${cleanNote})` : ''}`,
        targetRef: settlementId,
      });
      setSettlementReceiptMap((prev) => ({ ...prev, [settlementId]: '' }));
      toast.success(
        status === 'paid'
          ? t('Hakediş ödemesi onaylandı ve dekont işlendi.', 'Settlement payout approved and receipt recorded.')
          : t('Mutabakat durumu güncellendi.', 'Settlement status updated.')
      );
      qc.invalidateQueries({ queryKey: ['admin-settlements'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Mutabakat güncellenemedi.', 'Could not update settlement.'));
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
      handleRecordAudit({
        module: 'Canlı Faturalar',
        actionSummary: `${activeStaff.fullName}, ${formatTrMoney(Number(invAmount))} tutarında yeni fatura oluşturdu (${invNotes || 'Sefer Faturası'}).`,
        targetRef: `FAT-${Date.now().toString().slice(-5)}`,
      });
      setInvAmount('');
      setInvNotes('');
      toast.success(t('Fatura oluşturuldu.', 'Invoice created.'));
      qc.invalidateQueries({ queryKey: ['admin-invoices'] });
      qc.invalidateQueries({ queryKey: ['admin-ledger'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Fatura oluşturulamadı.', 'Could not create invoice.'));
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
      handleRecordAudit({
        module: 'Admin Kasa',
        actionSummary: `${activeStaff.fullName} kasa hareketi işledi: ${formatTrMoney(Number(ledgerAmount))} (${ledgerDesc}).`,
        targetRef: 'admin_ledger',
      });
      setLedgerAmount('');
      setLedgerDesc('');
      toast.success(t('Kasa kaydı eklendi.', 'Ledger entry added.'));
      qc.invalidateQueries({ queryKey: ['admin-ledger'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Kayıt eklenemedi.', 'Could not add entry.'));
    }
  };

  const handleLeadStatus = async (leadId: string, status: string) => {
    try {
      await apiFetch(`/api/admin/leads/${leadId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(t('İletişim talebi durumu güncellendi.', 'Lead status updated.'));
      qc.invalidateQueries({ queryKey: ['admin-leads'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Güncellenemedi.', 'Could not update.'));
    }
  };

  // Canlı bildirim rozet sayıları
  const openDisputesCount = enterpriseState.disputes.filter(
    (d) => d.status === 'uyusmazlik_incelemesinde' || d.status === 'ek_kanit_bekleniyor'
  ).length;
  const waitingPayoutsCount = enterpriseState.payouts.filter(
    (p) => p.status === 'emanette_bekliyor'
  ).length;
  const pendingKycCount = enterpriseState.kycMembers.reduce(
    (sum, m) =>
      sum +
      m.documents.filter(
        (d) => d.status === 'bekliyor' || d.status === 'eksik' || isDocumentExpired(d.expiresAt)
      ).length,
    0
  );
  const openTicketsCount = enterpriseState.tickets.filter((t) => t.status !== 'cozuldu').length;

  const enterpriseNavItems: Array<{
    key: AdminModuleKey;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
    badgeTone?: string;
    permScope?: Parameters<typeof staffHasPermission>[1];
  }> = [
    { key: 'executive', label: t('1. Genel Bakış', '1. Executive Overview'), icon: LayoutDashboard, permScope: 'executive' },
    { key: 'rbac', label: t('2. Departman & RBAC', '2. Departments & RBAC'), icon: Building2, permScope: 'rbac' },
    { key: 'legal', label: t('3. Sözleşme & Yasal', '3. Contracts & Legal'), icon: FileText, permScope: 'legal' },
    {
      key: 'disputes',
      label: t('4. İtiraz & Uyuşmazlık', '4. Disputes & Claims'),
      icon: Gavel,
      badge: openDisputesCount,
      badgeTone: 'bg-destructive text-destructive-foreground',
      permScope: 'disputes',
    },
    {
      key: 'finance',
      label: t('5. Muhasebe & Finans (BDDK)', '5. Accounting & Finance'),
      icon: Banknote,
      badge: waitingPayoutsCount,
      badgeTone: 'bg-primary text-primary-foreground',
      permScope: 'finance',
    },
    {
      key: 'kyc',
      label: t('6. Evrak Onay & KYC', '6. Document Approval & KYC'),
      icon: FileCheck2,
      badge: pendingKycCount,
      badgeTone: 'bg-amber-500 text-white',
      permScope: 'kyc',
    },
    {
      key: 'cms',
      label: t('7. CMS & Destek', '7. CMS & Support'),
      icon: Settings2,
      badge: openTicketsCount,
      badgeTone: 'bg-muted-foreground text-background',
      permScope: 'cms',
    },
    { key: 'audit', label: t('8. Güvenlik Günlüğü', '8. Security Audit Log'), icon: Lock, permScope: 'audit' },
  ];

  const liveNavItems: Array<{
    key: AdminModuleKey;
    label: string;
    icon: typeof Truck;
  }> = [
    { key: 'dispatch', label: t('Araç & Sürücü Atama', 'Vehicle & Driver Dispatch'), icon: Truck },
    { key: 'livemap', label: t('Canlı Filo Haritası', 'Live Fleet Map'), icon: Radio },
    { key: 'loads', label: t('Canlı Yük Talepleri', 'Live Load Requests'), icon: Package },
    { key: 'carriers_customers', label: t('Canlı Üye, Fatura & Kasa', 'Users, Invoices & Ledger'), icon: Users },
  ];

  return (
    <div className="container mx-auto px-4 py-6 space-y-5">
      {enterpriseState.maintenanceMode && (
        <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <strong>{t('BAKIM MODU AKTİF:', 'MAINTENANCE MODE ACTIVE:')}</strong>{' '}
              {enterpriseState.maintenanceMessage}
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-xs whitespace-nowrap"
            onClick={() => setSection('rbac')}
          >
            {t('Teknik Destek Panelinden Yönet', 'Manage in Support Panel')}
          </Button>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-foreground">
              {t('YÜK DEPOSU · Kurumsal Süper Yönetici Paneli', 'YÜK DEPOSU (yukdeposu.com) · Admin Control Panel')}
            </div>
            <div className="text-xs text-muted-foreground">
              {t('Aktif Birim:', 'Active Unit:')}{' '}
              <strong className="text-foreground">{activeDepartmentName}</strong> ·{' '}
              {t('Oturum IP:', 'Session IP:')} <span className="font-mono">{clientIp}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="active-staff-select" className="text-xs text-muted-foreground whitespace-nowrap">
            {t('Aktif Personel (RBAC):', 'Active Staff (RBAC):')}
          </Label>
          <select
            id="active-staff-select"
            value={activeStaff?.id ?? ''}
            onChange={(e) =>
              handleUpdateState((prev) => ({ ...prev, activeStaffId: e.target.value }))
            }
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
          >
            {enterpriseState.staff.map((stf) => (
              <option key={stf.id} value={stf.id}>
                {stf.fullName} —{' '}
                {enterpriseState.departments.find((d) => d.key === stf.departmentKey)?.name ??
                  stf.departmentKey}
                {stf.status === 'donduruldu' ? t(' (DONDURULDU)', ' (SUSPENDED)') : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-[248px_1fr] items-start">
        <aside className="space-y-4 rounded-xl border border-border bg-card p-3">
          <div className="space-y-1">
            <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t('Süper Yönetici Modülleri', 'Admin Modules')}
            </div>
            {enterpriseNavItems.map((it) => {
              const allowed =
                !it.permScope || staffHasPermission(activeStaff, it.permScope, 'view');
              return (
                <button
                  key={it.key}
                  type="button"
                  onClick={() => {
                    if (!allowed) {
                      toast.error(
                        t(
                          `${activeStaff.fullName} hesabının "${it.label}" modülünü görüntüleme yetkisi kapalı.`,
                          `${activeStaff.fullName} does not have view access to "${it.label}".`
                        )
                      );
                      return;
                    }
                    setSection(it.key);
                  }}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs text-left transition-colors ${
                    section === it.key
                      ? 'bg-primary text-primary-foreground font-semibold'
                      : allowed
                      ? 'hover:bg-muted text-foreground'
                      : 'text-muted-foreground/50 cursor-not-allowed'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <it.icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{it.label}</span>
                  </span>
                  {typeof it.badge === 'number' && it.badge > 0 && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums shrink-0 ${
                        section === it.key
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : it.badgeTone || 'bg-muted text-foreground'
                      }`}
                    >
                      {it.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="border-t border-border pt-3 space-y-1">
            <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t('Canlı Saha & Veritabanı', 'Live Ops & Database')}
            </div>
            {liveNavItems.map((it) => (
              <button
                key={it.key}
                type="button"
                onClick={() => setSection(it.key)}
                className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-left transition-colors ${
                  section === it.key
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'hover:bg-muted text-foreground'
                }`}
              >
                <it.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{it.label}</span>
              </button>
            ))}
          </div>
        </aside>

        <main className="min-w-0 space-y-6">
          {/* MODÜL 1: YÖNETİCİ GÖREV TANIMLARI VE GENEL BAKIŞ */}
          {section === 'executive' && (
            <div className="space-y-6">
              <AdminExecutiveOverview
                state={enterpriseState}
                liveOverview={liveOverview}
                activeStaff={activeStaff}
                onNavigate={setSection}
              />
              <AdminExchangeRateCard
                actorName={activeStaff?.fullName ?? 'Süper Yönetici'}
                canApprove={staffHasPermission(activeStaff, 'finance', 'approve')}
                compact
                onForwardAudit={handleRecordAudit}
              />
            </div>
          )}

          {/* MODÜL 2: DEPARTMAN OLUŞTURMA, RBAC, PAZARLAMA & TEKNİK DESTEK */}
          {section === 'rbac' && (
            <AdminRbacDepartments
              state={enterpriseState}
              activeStaff={activeStaff}
              onUpdateState={handleUpdateState}
              onRecordAudit={handleRecordAudit}
            />
          )}

          {/* MODÜL 3: GELİŞMİŞ SÖZLEŞME VE YASAL METİN YÖNETİMİ */}
          {section === 'legal' && (
            <AdminLegalTemplates
              state={enterpriseState}
              activeStaff={activeStaff}
              onUpdateState={handleUpdateState}
              onRecordAudit={handleRecordAudit}
              onSyncPrimaryContractTemplate={handleSyncPrimaryContractTemplate}
            />
          )}

          {/* MODÜL 4: İHALE İTİRAZ, CAYMA VE UYUŞMAZLIK ÇÖZÜM MERKEZİ */}
          {section === 'disputes' && (
            <AdminDisputeCenter
              state={enterpriseState}
              activeStaff={activeStaff}
              clientIp={clientIp}
              onUpdateState={handleUpdateState}
              onRecordAudit={handleRecordAudit}
            />
          )}

          {/* MODÜL 5: BİRLEŞTİRİLMİŞ ADMİN FİNANS, CANLI HAKEDİŞ & 40 GÜNLÜK MUTABAKAT (/admin/finans) */}
          {section === 'finance' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-xs">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={financeView === 'settlements' ? 'default' : 'ghost'}
                    onClick={() => setFinanceView('settlements')}
                  >
                    Canlı Hakediş &amp; 40 Günlük Mutabakat ({settlementsData?.rows.length ?? 0})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={financeView === 'bddk' ? 'default' : 'ghost'}
                    onClick={() => setFinanceView('bddk')}
                  >
                    BDDK 6493 Muhasebe &amp; Banka Defteri (CSV/XLSX/PDF)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={financeView === 'escrow' ? 'default' : 'ghost'}
                    onClick={() => setFinanceView('escrow')}
                  >
                    Emanet Havuzu (Escrow) &amp; Cari Ekstre
                  </Button>
                </div>
                <span className="text-[11px] font-mono text-muted-foreground px-2">
                  /admin/finans
                </span>
              </div>

              <AdminExchangeRateCard
                actorName={activeStaff?.fullName ?? 'Süper Yönetici'}
                canApprove={staffHasPermission(activeStaff, 'finance', 'approve')}
                onForwardAudit={handleRecordAudit}
              />

              {financeView === 'settlements' && (() => {
                const bddkState = loadBddkFinanceState();
                const rows = settlementsData?.rows ?? [];
                return (
                  <div className="space-y-5">
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <Card className="border border-border">
                        <CardContent className="pt-4">
                          <div className="text-xs text-muted-foreground">Toplam Teslimat Hacmi</div>
                          <div className="mt-1 text-xl font-bold tabular-nums">
                            {formatTrMoney(settlementsData?.summary.totalVolume ?? 0)}
                          </div>
                        </CardContent>
                      </Card>
                      <Card className="border border-amber-200 bg-amber-50/40">
                        <CardContent className="pt-4">
                          <div className="text-xs text-amber-800">Platform Komisyonu (%5)</div>
                          <div className="mt-1 text-xl font-bold text-amber-900 tabular-nums">
                            {formatTrMoney(settlementsData?.summary.totalCommission ?? 0)}
                          </div>
                        </CardContent>
                      </Card>
                      <Card className="border border-emerald-200 bg-emerald-50/40">
                        <CardContent className="pt-4">
                          <div className="text-xs text-emerald-800">Net Taşıyıcı Hakedişi (%95)</div>
                          <div className="mt-1 text-xl font-bold text-emerald-900 tabular-nums">
                            {formatTrMoney(settlementsData?.summary.totalNetPayout ?? 0)}
                          </div>
                        </CardContent>
                      </Card>
                      <Card className="border border-indigo-200 bg-indigo-50/40">
                        <CardContent className="pt-4">
                          <div className="text-xs text-indigo-800">Mutabakat / Ödeme Bekleyen</div>
                          <div className="mt-1 text-xl font-bold text-indigo-900 tabular-nums">
                            {formatTrMoney(settlementsData?.summary.pendingPayoutTotal ?? 0)}
                          </div>
                        </CardContent>
                      </Card>
                    </div>

                    <Card className="border border-border">
                      <CardHeader className="pb-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <CardTitle className="text-base flex items-center gap-2">
                            <Banknote className="h-4 w-4 text-primary" />
                            Canlı Firestore Hakediş &amp; 40 Günlük Banka Mutabakat Tablosu ({rows.length})
                          </CardTitle>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setFinanceView('bddk')}
                          >
                            CSV / XLSX / PDF Defterine Git
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="overflow-x-auto">
                        {rows.length === 0 ? (
                          <p className="py-8 text-center text-xs text-muted-foreground">
                            Henüz PIN ile doğrulanmış canlı teslimat hakediş kaydı bulunmuyor. Teslimat 2. Aşama PIN ile tamamlandığında %95/%5 hakediş otomatik buraya düşer.
                          </p>
                        ) : (
                          <table className="w-full text-left text-sm border-collapse">
                            <thead>
                              <tr className="border-b text-xs text-muted-foreground">
                                <th className="py-2 pr-3">Mutabakat / Yük</th>
                                <th className="py-2 pr-3">Taşıyıcı · Onaylı IBAN &amp; VKN/TC</th>
                                <th className="py-2 pr-3 text-right">Brüt / %5 / %95 Net</th>
                                <th className="py-2 pr-3">40 Günlük Valör</th>
                                <th className="py-2 pr-3">Durum</th>
                                <th className="py-2 pl-3 text-right">Ödeme / Dekont İşlemi</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {rows.map((row) => {
                                const subProfile = findCarrierSubMerchantProfile(
                                  bddkState,
                                  row.carrierId,
                                  row.carrierCompanyName || row.carrierName
                                );
                                const ibanText = subProfile?.iban
                                  ? formatIbanDisplay(subProfile.iban)
                                  : 'IBAN doğrulaması bekleniyor';
                                const taxText =
                                  subProfile?.vergiNoVeyaTckn || row.carrierTaxNo || 'VKN/TC kayıtlı değil';
                                const daysLeft =
                                  typeof row.reconciliationDaysLeft === 'number'
                                    ? row.reconciliationDaysLeft
                                    : 40;
                                return (
                                  <tr key={row.id} className="align-top">
                                    <td className="py-3 pr-3">
                                      <div className="font-mono text-xs font-bold text-slate-900">
                                        {row.settlementCode}
                                      </div>
                                      <div className="font-medium text-xs text-slate-800 mt-0.5">
                                        {row.loadTitle}
                                      </div>
                                      <div className="text-[11px] text-muted-foreground">
                                        {row.requestCode || row.requestId} · {row.customerName || '-'}
                                      </div>
                                    </td>
                                    <td className="py-3 pr-3 text-xs space-y-0.5">
                                      <div className="font-semibold text-slate-900">
                                        {row.carrierCompanyName || row.carrierName || '-'}
                                      </div>
                                      <div className="font-mono text-[11px] text-slate-700">
                                        IBAN: {ibanText}
                                      </div>
                                      <div className="text-[11px] text-muted-foreground">
                                        VKN/TC: {taxText}
                                      </div>
                                    </td>
                                    <td className="py-3 pr-3 text-right text-xs tabular-nums space-y-0.5">
                                      <div className="font-semibold text-slate-900">
                                        {formatTrMoney(row.finalPrice)}
                                      </div>
                                      <div className="text-amber-800">
                                        %5: {formatTrMoney(row.commissionAmount)}
                                      </div>
                                      <div className="text-emerald-700 font-bold">
                                        %95 Net: {formatTrMoney(row.netPayoutAmount)}
                                      </div>
                                    </td>
                                    <td className="py-3 pr-3 text-xs">
                                      {row.status === 'paid' ? (
                                        <span className="inline-flex rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                          Mutabık · Kapandı
                                        </span>
                                      ) : (
                                        <div className="space-y-0.5">
                                          <span
                                            className={`inline-flex rounded px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                                              daysLeft <= 5
                                                ? 'bg-rose-100 text-rose-800'
                                                : 'bg-indigo-50 text-indigo-800'
                                            }`}
                                          >
                                            Kalan {daysLeft} gün
                                          </span>
                                          {row.reconciliationDueAt && (
                                            <div className="text-[10px] text-muted-foreground">
                                              Vade:{' '}
                                              {new Date(row.reconciliationDueAt).toLocaleDateString(
                                                'tr-TR'
                                              )}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-3 pr-3">
                                      <span
                                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                          row.status === 'paid'
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : row.status === 'disputed'
                                              ? 'bg-red-100 text-red-800'
                                              : 'bg-amber-100 text-amber-800'
                                        }`}
                                      >
                                        {row.status === 'paid'
                                          ? 'Ödendi (paid)'
                                          : row.status === 'disputed'
                                            ? 'İncelemede'
                                            : 'Mutabakat Bekliyor'}
                                      </span>
                                      {row.notes && (
                                        <div className="mt-1 text-[10px] text-muted-foreground max-w-[180px] truncate">
                                          {row.notes}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-3 pl-3 text-right">
                                      {row.status !== 'paid' ? (
                                        <div className="flex flex-col items-end gap-1.5">
                                          <Input
                                            value={settlementReceiptMap[row.id] ?? ''}
                                            onChange={(e) =>
                                              setSettlementReceiptMap((prev) => ({
                                                ...prev,
                                                [row.id]: e.target.value,
                                              }))
                                            }
                                            placeholder="Dekont / EFT Ref No"
                                            className="h-7 w-40 text-xs"
                                          />
                                          <Button
                                            size="sm"
                                            variant="default"
                                            className="h-7 px-2.5 text-xs whitespace-nowrap"
                                            onClick={() =>
                                              handleSettlementStatus(
                                                row.id,
                                                'paid',
                                                settlementReceiptMap[row.id]
                                              )
                                            }
                                          >
                                            Ödemeyi Onayla / Dekont İşle
                                          </Button>
                                        </div>
                                      ) : (
                                        <span className="text-[11px] font-medium text-emerald-700">
                                          {row.paidAt
                                            ? new Date(row.paidAt).toLocaleDateString('tr-TR')
                                            : 'Tamamlandı'}
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                );
              })()}

              {financeView === 'bddk' && (
                <AdminBddkAccountingModule
                  actorName={activeStaff?.fullName ?? 'Süper Yönetici'}
                  actorDepartment={activeDepartmentName}
                  clientIp={clientIp}
                  canApprove={staffHasPermission(activeStaff, 'finance', 'approve')}
                  onForwardAudit={handleRecordAudit}
                />
              )}

              {financeView === 'escrow' && (
                <AdminFinanceEscrow
                  state={enterpriseState}
                  activeStaff={activeStaff}
                  onUpdateState={handleUpdateState}
                  onRecordAudit={handleRecordAudit}
                />
              )}
            </div>
          )}

          {/* MODÜL 6: KULLANICI, FİLO VE BELGE DOĞRULAMA (KYC) & CANLI EVRAK ONAY KUYRUĞU */}
          {section === 'kyc' && (
            <div className="space-y-6">
              <Card className="border border-primary/30 shadow-xs">
                <CardHeader className="border-b border-border pb-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <CardTitle className="flex items-center gap-2 text-lg">
                        <FileCheck2 className="h-5 w-5 text-primary" />
                        Yüklenen Sürücü &amp; Taşıyıcı Belgeleri — Canlı Onay Kuyruğu
                      </CardTitle>
                      <p className="text-xs text-muted-foreground">
                        Sürücü ve nakliyecilerin <strong>/surucu-belgeleri</strong> ekranından yüklediği dosyaları inceleyin; SRC, Psikoteknik ve Ruhsat/K1-K2 onaylarını tek tıkla Firestore üzerinde güncelleyin.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1 text-xs">
                      {[
                        { key: 'drivers' as const, label: 'Sürücü & Taşıyıcılar' },
                        { key: 'uploaded' as const, label: 'Dosya Yükleyenler' },
                        { key: 'all' as const, label: `Tüm Üyeler (${usersList.length})` },
                      ].map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setKycLiveFilter(tab.key)}
                          className={`rounded-md px-2.5 py-1 font-medium whitespace-nowrap transition-colors ${
                            kycLiveFilter === tab.key
                              ? 'bg-card text-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 overflow-x-auto">
                  {(() => {
                    const filteredUsers = usersList.filter((u) => {
                      const hasSub = Object.keys(docSubmissions[u.id]?.files ?? {}).length > 0;
                      if (kycLiveFilter === 'uploaded') return hasSub;
                      if (kycLiveFilter === 'drivers') {
                        return ['tasiyici', 'company', 'surucu', 'driver'].includes(u.role) || hasSub;
                      }
                      return true;
                    });

                    const guestSub = docSubmissions.guest;
                    const hasGuestFiles = Object.keys(guestSub?.files ?? {}).length > 0;

                    if (filteredUsers.length === 0 && !hasGuestFiles) {
                      return (
                        <p className="py-6 text-center text-xs text-muted-foreground">
                          Bu filtrede kayıtlı sürücü/taşıyıcı veya yüklenmiş belge paketi bulunmuyor.
                        </p>
                      );
                    }

                    return (
                      <table className="w-full text-left text-sm border-collapse">
                        <thead>
                          <tr className="border-b text-xs text-muted-foreground">
                            <th className="py-2.5 pr-4">Sürücü / Taşıyıcı</th>
                            <th className="py-2.5 pr-4">Yüklenen Belgeler</th>
                            <th className="py-2.5 pr-4">Admin Evrak Onayı (Firestore)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {hasGuestFiles && guestSub && (
                            <tr className="bg-amber-500/5">
                              <td className="py-3 pr-4 align-top">
                                <div className="font-medium">{guestSub.fullName}</div>
                                <div className="text-xs text-muted-foreground">
                                  Misafir yükleme · Hesap açılmadı
                                </div>
                              </td>
                              <td className="py-3 pr-4 align-top">
                                <div className="flex flex-wrap gap-1.5">
                                  {Object.values(guestSub.files).map((f) => (
                                    <button
                                      key={f.docId}
                                      type="button"
                                      onClick={() =>
                                        f.previewDataUrl
                                          ? setPreviewDocImage({
                                              title: `${f.docTitle} (${f.fileName})`,
                                              url: f.previewDataUrl,
                                            })
                                          : toast.info(`${f.docTitle}: ${f.fileName} (${f.fileSizeKb} KB)`)
                                      }
                                      className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-[11px] font-medium hover:border-primary"
                                    >
                                      <FileText className="h-3 w-3 text-primary" />
                                      <span>{f.docCode}</span>
                                      <span className="max-w-[140px] truncate text-muted-foreground">
                                        {f.fileName}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3 pr-4 align-top text-xs text-amber-700 dark:text-amber-400">
                                Üye kaydı tamamlandığında onay butonları açılır.
                              </td>
                            </tr>
                          )}

                          {filteredUsers.map((u) => {
                            const sub = docSubmissions[u.id];
                            const submittedFiles = Object.values(sub?.files ?? {});
                            const allDocsOk = Boolean(
                              u.documentsVerified ||
                                (u.srcApproved && u.psikoteknikApproved && u.ruhsatK1K2Approved)
                            );
                            return (
                              <tr key={u.id}>
                                <td className="py-3 pr-4 align-top">
                                  <div className="font-medium text-foreground">
                                    {u.fullName || 'İsimsiz Üye'}
                                  </div>
                                  <div className="text-xs text-muted-foreground">{u.email}</div>
                                  <div className="mt-1 inline-flex items-center gap-1.5 text-[11px]">
                                    <span className="rounded bg-secondary px-1.5 py-0.5 font-medium text-secondary-foreground">
                                      {u.role}
                                    </span>
                                    {u.phone && (
                                      <span className="text-muted-foreground">{u.phone}</span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 pr-4 align-top">
                                  {submittedFiles.length === 0 ? (
                                    <span className="text-xs text-muted-foreground">
                                      Henüz dosya yüklenmedi
                                    </span>
                                  ) : (
                                    <div className="flex flex-wrap gap-1.5">
                                      {submittedFiles.map((f) => (
                                        <button
                                          key={f.docId}
                                          type="button"
                                          onClick={() =>
                                            f.previewDataUrl
                                              ? setPreviewDocImage({
                                                  title: `${u.fullName || u.email} — ${f.docTitle}`,
                                                  url: f.previewDataUrl,
                                                })
                                              : toast.info(
                                                  `${f.docTitle}: ${f.fileName} (${f.fileSizeKb} KB)`
                                                )
                                          }
                                          className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/5 px-2 py-1 text-[11px] font-medium hover:border-primary"
                                        >
                                          <FileText className="h-3 w-3 text-emerald-600" />
                                          <span className="font-mono font-semibold">{f.docCode}</span>
                                          <span className="max-w-[140px] truncate text-muted-foreground">
                                            {f.fileName}
                                          </span>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 pr-4 align-top">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDocumentApproval(u.id, { srcApproved: !u.srcApproved })
                                      }
                                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                                        u.srcApproved || u.documentsVerified
                                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                      }`}
                                    >
                                      {u.srcApproved || u.documentsVerified ? '✓ ' : ''}SRC
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDocumentApproval(u.id, {
                                          psikoteknikApproved: !u.psikoteknikApproved,
                                        })
                                      }
                                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                                        u.psikoteknikApproved || u.documentsVerified
                                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                      }`}
                                    >
                                      {u.psikoteknikApproved || u.documentsVerified ? '✓ ' : ''}Psikoteknik
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDocumentApproval(u.id, {
                                          ruhsatK1K2Approved: !u.ruhsatK1K2Approved,
                                        })
                                      }
                                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                                        u.ruhsatK1K2Approved || u.documentsVerified
                                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                      }`}
                                    >
                                      {u.ruhsatK1K2Approved || u.documentsVerified ? '✓ ' : ''}Ruhsat/K1-K2
                                    </button>
                                    <Button
                                      size="sm"
                                      variant={allDocsOk ? 'secondary' : 'default'}
                                      className="h-7 px-2.5 text-[11px]"
                                      onClick={() =>
                                        handleDocumentApproval(u.id, {
                                          documentsVerified: !allDocsOk,
                                        })
                                      }
                                    >
                                      {allDocsOk ? 'Onayı Kaldır' : 'Tümünü Onayla'}
                                    </Button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDocumentApproval(u.id, {
                                          isCorporateVerified: !u.isCorporateVerified,
                                        })
                                      }
                                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                                        u.isCorporateVerified
                                          ? 'border-blue-300 bg-blue-50 text-blue-800'
                                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                      }`}
                                    >
                                      {u.isCorporateVerified ? '✓ ' : ''}Vergi Levhası (Kurumsal)
                                    </button>
                                  </div>
                                  {u.taxCertificateFileName && (
                                    <div className="mt-1 text-[11px] text-blue-700 font-mono">
                                      Vergi Levhası: {u.taxCertificateFileName}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    );
                  })()}

                  {previewDocImage && (
                    <div className="mt-4 rounded-xl border border-border bg-secondary/30 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          {previewDocImage.title}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => setPreviewDocImage(null)}
                        >
                          Kapat
                        </Button>
                      </div>
                      <img
                        src={previewDocImage.url}
                        alt={previewDocImage.title}
                        loading="lazy"
                        decoding="async"
                        className="max-h-80 rounded-lg border border-border bg-white object-contain"
                      />
                    </div>
                  )}
                </CardContent>
              </Card>

              <AdminKycFleetBlacklist
                state={enterpriseState}
                activeStaff={activeStaff}
                onUpdateState={handleUpdateState}
                onRecordAudit={handleRecordAudit}
              />
            </div>
          )}

          {/* MODÜL 7: SİSTEM AYARLARI (CMS) VE CANLI DESTEK MERKEZİ */}
          {section === 'cms' && (
            <AdminCmsTickets
              state={enterpriseState}
              activeStaff={activeStaff}
              onUpdateState={handleUpdateState}
              onRecordAudit={handleRecordAudit}
            />
          )}

          {/* MODÜL 8: DEĞİŞTİRİLEMEZ GÜVENLİK GÜNLÜĞÜ (AUDIT LOGS) */}
          {section === 'audit' && (
            <AdminAuditLogs
              logs={enterpriseState.auditLogs}
              liveRoleAuditLogs={liveRoleAuditLogs}
            />
          )}

          {/* CANLI SAHA MODÜLLERİ (MEVCUT TÜM FİRESTORE İŞLEVLERİ KORUNUR) */}
          {section === 'dispatch' && <RoleDispatchPanel />}

          {section === 'livemap' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Canlı Filo &amp; Yük Haritası</h1>
                <p className="text-sm text-muted-foreground">
                  Konum paylaşan taşıyıcılar ({liveMapData?.carriers.length ?? 0}) · aktif işler (
                  {liveMapData?.loads.length ?? 0}).
                </p>
              </div>
              <MapTracker
                markers={(liveMapData?.carriers ?? []).map((c) => ({
                  lat: c.latitude,
                  lng: c.longitude,
                  label: c.carrierName,
                }))}
                className="h-[460px] w-full rounded-xl border"
              />
            </div>
          )}

          {section === 'loads' && (
            <Card className="border border-border">
              <CardHeader>
                <CardTitle>Canlı Yük Talepleri ({allLoads.length})</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="py-2 pr-4">Başlık</th>
                      <th className="py-2 pr-4">Güzergâh</th>
                      <th className="py-2 pr-4">Müşteri</th>
                      <th className="py-2 pr-4">Durum</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {allLoads.map((l) => (
                      <tr key={l.id}>
                        <td className="py-3 pr-4">
                          <div className="font-medium">{l.title}</div>
                          <div className="text-xs text-muted-foreground">
                            {vehicleLabel(l.vehicleType, 'tr')}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          {l.pickupAddress} → {l.deliveryAddress}
                        </td>
                        <td className="py-3 pr-4 text-xs">{l.customerName}</td>
                        <td className="py-3 pr-4 text-xs">{statusLabel(l.status, 'tr')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {section === 'carriers_customers' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight">
                    Canlı Veritabanı Üyeleri, Faturalar ve Admin Kasa
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Firestore canlı koleksiyonlarındaki kullanıcı rolleri, taşıyıcı filoları, müşteri harcamaları, faturalar ve iletişim talepleri.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-xs">
                  {[
                    { key: 'users' as const, label: 'Kullanıcı & Evrak Onay' },
                    { key: 'carriers' as const, label: 'Taşıyıcılar' },
                    { key: 'customers' as const, label: 'Müşteriler' },
                    { key: 'settlements' as const, label: 'Mutabakat / Hakediş (%5)' },
                    { key: 'invoices' as const, label: 'Faturalar' },
                    { key: 'ledger' as const, label: 'Admin Kasa' },
                    { key: 'leads' as const, label: 'İletişim Talepleri' },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setLiveOpsTab(tab.key)}
                      className={`rounded-md px-2.5 py-1.5 font-medium whitespace-nowrap ${
                        liveOpsTab === tab.key
                          ? 'bg-card text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {liveOpsTab === 'users' && (
                <Card className="border border-border">
                  <CardHeader>
                    <CardTitle className="text-base">
                      Kullanıcı, Rol &amp; Sürücü Evrak Onayı ({usersList.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    <table className="w-full text-left text-sm border-collapse">
                      <thead>
                        <tr className="border-b text-xs text-muted-foreground">
                          <th className="py-2.5 pr-4">Ad / E-posta</th>
                          <th className="py-2.5 pr-4">Mevcut Rol</th>
                          <th className="py-2.5 pr-4">Evrak Onayı (SRC · Psikoteknik · Ruhsat/K1-K2)</th>
                          <th className="py-2.5 pr-4">Rol Ata</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {usersList.map((u) => {
                          const allDocsOk = Boolean(
                            u.documentsVerified ||
                              (u.srcApproved && u.psikoteknikApproved && u.ruhsatK1K2Approved)
                          );
                          return (
                            <tr key={u.id}>
                              <td className="py-3 pr-4">
                                <div className="font-medium">{u.fullName || 'İsimsiz'}</div>
                                <div className="text-xs text-muted-foreground">{u.email}</div>
                              </td>
                              <td className="py-3 pr-4 text-xs">
                                {u.role}
                                {u.department ? ` · ${departmentLabel(u.department, 'tr')}` : ''}
                              </td>
                              <td className="py-3 pr-4">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDocumentApproval(u.id, { srcApproved: !u.srcApproved })
                                    }
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold border transition-colors ${
                                      u.srcApproved || u.documentsVerified
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    {u.srcApproved || u.documentsVerified ? '✓ ' : ''}SRC
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDocumentApproval(u.id, {
                                        psikoteknikApproved: !u.psikoteknikApproved,
                                      })
                                    }
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold border transition-colors ${
                                      u.psikoteknikApproved || u.documentsVerified
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    {u.psikoteknikApproved || u.documentsVerified ? '✓ ' : ''}Psikoteknik
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDocumentApproval(u.id, {
                                        ruhsatK1K2Approved: !u.ruhsatK1K2Approved,
                                      })
                                    }
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold border transition-colors ${
                                      u.ruhsatK1K2Approved || u.documentsVerified
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    {u.ruhsatK1K2Approved || u.documentsVerified ? '✓ ' : ''}Ruhsat/K1-K2
                                  </button>
                                  <Button
                                    size="sm"
                                    variant={allDocsOk ? 'secondary' : 'default'}
                                    className="h-6 px-2 text-[11px]"
                                    onClick={() =>
                                      handleDocumentApproval(u.id, {
                                        documentsVerified: !allDocsOk,
                                      })
                                    }
                                  >
                                    {allDocsOk ? 'Onayı Kaldır' : 'Tümünü Onayla'}
                                  </Button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDocumentApproval(u.id, {
                                        isCorporateVerified: !u.isCorporateVerified,
                                      })
                                    }
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold border transition-colors ${
                                      u.isCorporateVerified
                                        ? 'border-blue-300 bg-blue-50 text-blue-800'
                                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    {u.isCorporateVerified ? '✓ ' : ''}Kurumsal Vergi
                                  </button>
                                </div>
                                {u.taxCertificateFileName && (
                                  <div className="mt-1 text-[10px] text-blue-700 font-mono">
                                    VL: {u.taxCertificateFileName}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 pr-4">
                                <div className="flex flex-wrap gap-1.5">
                                  {(['musteri', 'tasiyici', 'surucu', 'driver', 'admin'] as const).map(
                                    (r) => (
                                      <Button
                                        key={r}
                                        size="sm"
                                        variant={u.role === r ? 'default' : 'outline'}
                                        onClick={() =>
                                          handleRoleUpdate(u.id, r, r === 'admin' ? 'super_admin' : null)
                                        }
                                      >
                                        {r}
                                      </Button>
                                    )
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              )}

              {liveOpsTab === 'carriers' && (
                <div className="space-y-5">
                  <Card className="border border-border">
                    <CardHeader>
                      <CardTitle className="text-base">
                        Kayıtlı Taşıyıcılar ({carriersList.length})
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="overflow-x-auto">
                      <table className="w-full text-left text-sm border-collapse">
                        <thead>
                          <tr className="border-b text-xs text-muted-foreground">
                            <th className="py-2 pr-4">Taşıyıcı</th>
                            <th className="py-2 pr-4 text-right">Araç</th>
                            <th className="py-2 pr-4 text-right">Teslimat</th>
                            <th className="py-2 pr-4 text-right">Toplam Tutar</th>
                            <th className="py-2 pl-4 text-right">Detay</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {carriersList.map((c) => (
                            <tr key={c.id}>
                              <td className="py-3 pr-4">
                                <div className="font-medium">{c.fullName || c.email}</div>
                                <div className="text-xs text-muted-foreground">
                                  {c.phone || c.email}
                                </div>
                              </td>
                              <td className="py-3 pr-4 text-right tabular-nums">{c.vehicle_count}</td>
                              <td className="py-3 pr-4 text-right tabular-nums">{c.shipments}</td>
                              <td className="py-3 pr-4 text-right tabular-nums">
                                {formatTrMoney(c.total_amount)}
                              </td>
                              <td className="py-3 pl-4 text-right">
                                <Button
                                  size="sm"
                                  variant={selectedCarrierId === c.id ? 'default' : 'outline'}
                                  onClick={() =>
                                    setSelectedCarrierId(selectedCarrierId === c.id ? null : c.id)
                                  }
                                >
                                  {selectedCarrierId === c.id ? 'Gizle' : 'İncele'}
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </CardContent>
                  </Card>

                  {selectedCarrierId && carrierDetail && (
                    <Card className="border border-border">
                      <CardHeader>
                        <CardTitle className="text-base">
                          Taşıyıcı Filo Detayı:{' '}
                          {carrierDetail.profile.fullName || carrierDetail.profile.email}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="grid gap-6 md:grid-cols-2 text-sm">
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-muted-foreground">
                            Araçlar ({carrierDetail.vehicles.length})
                          </div>
                          {carrierDetail.vehicles.length === 0 ? (
                            <p className="text-xs text-muted-foreground">Kayıtlı araç yok.</p>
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
                            Sürücüler ({carrierDetail.drivers.length})
                          </div>
                          {carrierDetail.drivers.length === 0 ? (
                            <p className="text-xs text-muted-foreground">Kayıtlı sürücü yok.</p>
                          ) : (
                            <div className="divide-y rounded-lg border">
                              {carrierDetail.drivers.map((d) => (
                                <div key={d.id} className="flex items-center gap-3 p-2.5">
                                  {d.licensePhotoUrl && (
                                    <img
                                      src={d.licensePhotoUrl}
                                      alt={`${d.fullName} sürücü ehliyet belgesi`}
                                      loading="lazy"
                                      decoding="async"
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

              {liveOpsTab === 'customers' && (
                <Card className="border border-border">
                  <CardHeader>
                    <CardTitle className="text-base">
                      Kayıtlı Müşteriler ({customersList.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    <table className="w-full text-left text-sm border-collapse">
                      <thead>
                        <tr className="border-b text-xs text-muted-foreground">
                          <th className="py-2 pr-4">Müşteri</th>
                          <th className="py-2 pr-4 text-right">Toplam İlan</th>
                          <th className="py-2 pr-4 text-right">Tamamlanan</th>
                          <th className="py-2 pr-4 text-right">Harcama</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {customersList.map((c) => (
                          <tr key={c.id}>
                            <td className="py-3 pr-4">
                              <div className="font-medium">{c.fullName || c.email}</div>
                              <div className="text-xs text-muted-foreground">
                                {c.phone || c.email}
                              </div>
                            </td>
                            <td className="py-3 pr-4 text-right tabular-nums">{c.requests}</td>
                            <td className="py-3 pr-4 text-right tabular-nums">{c.completed}</td>
                            <td className="py-3 pr-4 text-right tabular-nums">
                              {formatTrMoney(c.total_spend)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              )}

              {liveOpsTab === 'invoices' && (
                <div className="space-y-5">
                  <Card className="border border-border">
                    <CardHeader>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Receipt className="h-4 w-4 text-primary" />
                        Yeni Fatura Oluştur
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <form
                        onSubmit={handleCreateInvoice}
                        className="grid gap-3 md:grid-cols-3 items-end"
                      >
                        <div className="space-y-1">
                          <Label htmlFor="inv-amount">
                            {t(`Tutar (${currencyTextCode})`, `Amount (${currencyTextCode})`)}
                          </Label>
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
                          <Label htmlFor="inv-notes">Açıklama</Label>
                          <Input
                            id="inv-notes"
                            value={invNotes}
                            onChange={(e) => setInvNotes(e.target.value)}
                            placeholder="Sefer faturası"
                          />
                        </div>
                        <div className="flex items-center gap-3">
                          <label className="flex items-center gap-1.5 text-xs">
                            <input
                              type="checkbox"
                              checked={invToLedger}
                              onChange={(e) => setInvToLedger(e.target.checked)}
                            />
                            Kasaya ekle
                          </label>
                          <Button type="submit" size="sm">
                            <Plus className="h-4 w-4" /> Oluştur
                          </Button>
                        </div>
                      </form>
                    </CardContent>
                  </Card>

                  <Card className="border border-border">
                    <CardHeader>
                      <CardTitle className="text-base">
                        Kesilen Faturalar ({invoicesList.length})
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="divide-y text-sm">
                      {invoicesList.map((inv) => (
                        <div key={inv.id} className="flex items-center justify-between py-3">
                          <div>
                            <div className="font-medium">{inv.notes || 'Taşıma Faturası'}</div>
                            <div className="text-xs text-muted-foreground tabular-nums">
                              {new Date(inv.issuedAt).toLocaleDateString('tr-TR')} · {inv.source}
                            </div>
                          </div>
                          <div className="font-bold tabular-nums">{formatTrMoney(inv.amount)}</div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </div>
              )}

              {liveOpsTab === 'settlements' && (
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Card className="border border-border">
                      <CardContent className="pt-4">
                        <div className="text-xs text-muted-foreground">Toplam Teslimat Hacmi</div>
                        <div className="mt-1 text-xl font-bold tabular-nums">
                          {formatTrMoney(settlementsData?.summary.totalVolume ?? 0)}
                        </div>
                      </CardContent>
                    </Card>
                    <Card className="border border-amber-200 bg-amber-50/40">
                      <CardContent className="pt-4">
                        <div className="text-xs text-amber-800">Platform Komisyonu (%5)</div>
                        <div className="mt-1 text-xl font-bold text-amber-900 tabular-nums">
                          {formatTrMoney(settlementsData?.summary.totalCommission ?? 0)}
                        </div>
                      </CardContent>
                    </Card>
                    <Card className="border border-emerald-200 bg-emerald-50/40">
                      <CardContent className="pt-4">
                        <div className="text-xs text-emerald-800">Net Sürücü Hakedişi (%95)</div>
                        <div className="mt-1 text-xl font-bold text-emerald-900 tabular-nums">
                          {formatTrMoney(settlementsData?.summary.totalNetPayout ?? 0)}
                        </div>
                      </CardContent>
                    </Card>
                    <Card className="border border-indigo-200 bg-indigo-50/40">
                      <CardContent className="pt-4">
                        <div className="text-xs text-indigo-800">Ödeme Bekleyen Hakediş</div>
                        <div className="mt-1 text-xl font-bold text-indigo-900 tabular-nums">
                          {formatTrMoney(settlementsData?.summary.pendingPayoutTotal ?? 0)}
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  <Card className="border border-border">
                    <CardHeader>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Banknote className="h-4 w-4 text-primary" />
                        Otomatik Teslimat Mutabakat &amp; Hakediş Tablosu (
                        {settlementsData?.rows.length ?? 0})
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="overflow-x-auto">
                      {(settlementsData?.rows.length ?? 0) === 0 ? (
                        <p className="py-6 text-center text-xs text-muted-foreground">
                          Henüz PIN ile doğrulanmış teslimat mutabakat kaydı bulunmuyor.
                        </p>
                      ) : (
                        <table className="w-full text-left text-sm border-collapse">
                          <thead>
                            <tr className="border-b text-xs text-muted-foreground">
                              <th className="py-2 pr-3">Mutabakat Kodu</th>
                              <th className="py-2 pr-3">Yük / Sefer</th>
                              <th className="py-2 pr-3">Taşıyıcı</th>
                              <th className="py-2 pr-3 text-right">Final Tutar</th>
                              <th className="py-2 pr-3 text-right">%5 Komisyon</th>
                              <th className="py-2 pr-3 text-right">%95 Net Hakediş</th>
                              <th className="py-2 pr-3">Durum</th>
                              <th className="py-2 pl-3 text-right">İşlem</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {(settlementsData?.rows ?? []).map((row) => (
                              <tr key={row.id}>
                                <td className="py-3 pr-3 font-mono text-xs font-semibold">
                                  {row.settlementCode}
                                </td>
                                <td className="py-3 pr-3">
                                  <div className="font-medium text-xs">{row.loadTitle}</div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {row.customerName || '-'}
                                  </div>
                                </td>
                                <td className="py-3 pr-3 text-xs">{row.carrierName || '-'}</td>
                                <td className="py-3 pr-3 text-right font-semibold tabular-nums">
                                  {formatTrMoney(row.finalPrice)}
                                </td>
                                <td className="py-3 pr-3 text-right text-amber-800 font-semibold tabular-nums">
                                  {formatTrMoney(row.commissionAmount)}
                                </td>
                                <td className="py-3 pr-3 text-right text-emerald-700 font-bold tabular-nums">
                                  {formatTrMoney(row.netPayoutAmount)}
                                </td>
                                <td className="py-3 pr-3">
                                  <span
                                    className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                      row.status === 'paid'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : row.status === 'disputed'
                                          ? 'bg-red-100 text-red-800'
                                          : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {row.status === 'paid'
                                      ? 'Ödendi'
                                      : row.status === 'disputed'
                                        ? 'İncelemede'
                                        : 'Bekliyor'}
                                  </span>
                                </td>
                                <td className="py-3 pl-3 text-right">
                                  {row.status !== 'paid' ? (
                                    <Button
                                      size="sm"
                                      variant="default"
                                      className="h-7 px-2.5 text-xs"
                                      onClick={() => handleSettlementStatus(row.id, 'paid')}
                                    >
                                      Ödemeyi Onayla / Dekont İşle
                                    </Button>
                                  ) : (
                                    <span className="text-[11px] text-muted-foreground">
                                      {row.paidAt
                                        ? new Date(row.paidAt).toLocaleDateString('tr-TR')
                                        : 'Tamamlandı'}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}

              {liveOpsTab === 'ledger' && (
                <div className="space-y-5">
                  <Card className="border border-border">
                    <CardHeader>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Wallet className="h-4 w-4 text-primary" />
                        Admin Kasa · Toplam:{' '}
                        <span className="tabular-nums">
                          {formatTrMoney(ledgerData?.total ?? 0)}
                        </span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <form
                        onSubmit={handleCreateLedger}
                        className="grid gap-3 md:grid-cols-3 items-end"
                      >
                        <div className="space-y-1">
                          <Label htmlFor="led-amt">Tutar (TL, gider için -)</Label>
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
                          <Label htmlFor="led-desc">Açıklama</Label>
                          <Input
                            id="led-desc"
                            required
                            value={ledgerDesc}
                            onChange={(e) => setLedgerDesc(e.target.value)}
                            placeholder="Komisyon geliri"
                          />
                        </div>
                        <Button type="submit" size="sm">
                          <Plus className="h-4 w-4" /> Kasa Kaydı Ekle
                        </Button>
                      </form>
                    </CardContent>
                  </Card>

                  <Card className="border border-border">
                    <CardContent className="divide-y pt-4 text-sm">
                      {(ledgerData?.rows ?? []).map((row) => (
                        <div key={row.id} className="flex items-center justify-between py-3">
                          <div>
                            <div className="font-medium">{row.description || 'Kasa Hareketi'}</div>
                            <div className="text-xs text-muted-foreground tabular-nums">
                              {new Date(row.createdAt).toLocaleString('tr-TR')}
                            </div>
                          </div>
                          <div className="font-bold tabular-nums">{formatTrMoney(row.amount)}</div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </div>
              )}

              {liveOpsTab === 'leads' && (
                <Card className="border border-border">
                  <CardHeader>
                    <CardTitle className="text-base">
                      İletişim Talepleri ({leadsList.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="divide-y">
                    {leadsList.map((lead) => (
                      <div
                        key={lead.id}
                        className="py-4 flex flex-wrap items-start justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="font-semibold">{lead.fullName}</div>
                          <div className="text-xs text-muted-foreground">
                            {lead.email || '-'} · {lead.phone || '-'}
                          </div>
                          {lead.message && (
                            <p className="text-sm text-foreground">{lead.message}</p>
                          )}
                        </div>
                        <select
                          value={lead.status}
                          onChange={(e) => handleLeadStatus(lead.id, e.target.value)}
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                        >
                          <option value="new">Yeni</option>
                          <option value="contacted">İletişime Geçildi</option>
                          <option value="qualified">Nitelikli</option>
                          <option value="closed">Kapalı</option>
                        </select>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
