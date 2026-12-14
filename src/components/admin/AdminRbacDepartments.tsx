import { useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  Megaphone,
  Plus,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  UserPlus,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  PERMISSION_ACTIONS,
  PERMISSION_SCOPES,
  staffHasPermission,
  type DepartmentDefinition,
  type EnterpriseAdminState,
  type GrowthCampaign,
  type PermissionAction,
  type PermissionScopeKey,
  type ScheduledAnnouncement,
  type StaffMember,
} from '@/lib/enterprise-admin-store';
import { formatTurkishDateTime } from '@/lib/service-contract';
import { useCurrency } from '@/hooks/useCurrency';

interface AdminRbacDepartmentsProps {
  state: EnterpriseAdminState;
  activeStaff: StaffMember;
  onUpdateState: (updater: (prev: EnterpriseAdminState) => EnterpriseAdminState) => void;
  onRecordAudit: (entry: { module: string; actionSummary: string; targetRef: string }) => void;
}

type RbacSubTab = 'departments_rbac' | 'growth_marketing' | 'tech_support';

export function AdminRbacDepartments({
  state,
  activeStaff,
  onUpdateState,
  onRecordAudit,
}: AdminRbacDepartmentsProps) {
  const { formatWhole } = useCurrency();
  const [subTab, setSubTab] = useState<RbacSubTab>('departments_rbac');
  const [selectedStaffId, setSelectedStaffId] = useState<string>(
    state.staff[1]?.id ?? state.staff[0]?.id ?? ''
  );

  // Yeni Departman Formu
  const [deptName, setDeptName] = useState('');
  const [deptHeadTitle, setDeptHeadTitle] = useState('');
  const [deptDesc, setDeptDesc] = useState('');

  // Yeni Personel Formu
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffTitle, setStaffTitle] = useState('');
  const [staffDeptKey, setStaffDeptKey] = useState<string>('operasyon');
  const [staffRequire2FA, setStaffRequire2FA] = useState(true);

  // Pazarlama Kampanya Formu
  const [campName, setCampName] = useState('');
  const [campKind, setCampKind] = useState<GrowthCampaign['kind']>('indirim_kuponu');
  const [campCode, setCampCode] = useState('');
  const [campDiscount, setCampDiscount] = useState('');
  const [campMaxUsage, setCampMaxUsage] = useState('100');
  const [campValidUntil, setCampValidUntil] = useState('2027-03-31');

  // Duyuru Planlayıcı Formu
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annAudience, setAnnAudience] = useState<ScheduledAnnouncement['audience']>('tum_uyeler');
  const [annChannels, setAnnChannels] = useState<Array<'push' | 'sms' | 'eposta'>>(['push', 'eposta']);

  const canManageRbac = staffHasPermission(activeStaff, 'rbac', 'edit');
  const canManageGrowth = staffHasPermission(activeStaff, 'marketing', 'create');
  const canManageTech = staffHasPermission(activeStaff, 'tech_support', 'edit');

  const selectedStaff =
    state.staff.find((s) => s.id === selectedStaffId) ?? state.staff[0] ?? null;

  const getDeptName = (key: string) =>
    state.departments.find((d) => d.key === key)?.name ?? key;

  const handleCreateDepartment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageRbac) {
      toast.error('Departman oluşturma yetkiniz bulunmuyor.');
      return;
    }
    const trimmed = deptName.trim();
    if (!trimmed) return;
    const key = trimmed
      .toLowerCase()
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    if (state.departments.some((d) => d.key === key)) {
      toast.error('Bu anahtarla kayıtlı bir departman zaten mevcut.');
      return;
    }

    const emptyPerms = {} as Record<PermissionScopeKey, Record<PermissionAction, boolean>>;
    for (const s of PERMISSION_SCOPES) {
      emptyPerms[s.key] = {
        view: s.key === 'executive',
        create: false,
        edit: false,
        delete: false,
        approve: false,
      };
    }

    const nextDept: DepartmentDefinition = {
      id: `dept-${Date.now().toString(36)}`,
      key: key || `dept_${Date.now().toString(36)}`,
      name: trimmed,
      headTitle: deptHeadTitle.trim() || 'Departman Yöneticisi',
      description: deptDesc.trim() || 'Özel tanımlı kurumsal birim.',
      defaultPermissions: emptyPerms,
      createdAt: new Date().toISOString(),
    };

    onUpdateState((prev) => ({
      ...prev,
      departments: [...prev.departments, nextDept],
    }));
    onRecordAudit({
      module: 'Departman & RBAC',
      actionSummary: `${activeStaff.fullName} yeni departman oluşturdu: ${nextDept.name}.`,
      targetRef: nextDept.key,
    });
    setDeptName('');
    setDeptHeadTitle('');
    setDeptDesc('');
    toast.success(`"${nextDept.name}" departmanı oluşturuldu.`);
  };

  const handleCreateStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageRbac) {
      toast.error('Personel ekleme yetkiniz bulunmuyor.');
      return;
    }
    if (!staffName.trim() || !staffEmail.trim()) return;

    const dept = state.departments.find((d) => d.key === staffDeptKey);
    const clonedPerms = JSON.parse(
      JSON.stringify(dept?.defaultPermissions ?? state.departments[0].defaultPermissions)
    ) as Record<PermissionScopeKey, Record<PermissionAction, boolean>>;

    const newMember: StaffMember = {
      id: `stf-${Date.now().toString(36)}`,
      fullName: staffName.trim(),
      email: staffEmail.trim().toLowerCase(),
      phone: staffPhone.trim() || '+90 530 000 00 00',
      departmentKey: staffDeptKey,
      title: staffTitle.trim() || 'Departman Uzmanı',
      status: 'aktif',
      twoFactorRequired: staffRequire2FA || state.globalTwoFactorEnforced,
      twoFactorEnabled: false,
      lastPasswordResetAt: null,
      lastLoginAt: new Date().toISOString(),
      permissions: clonedPerms,
      createdAt: new Date().toISOString(),
    };

    onUpdateState((prev) => ({
      ...prev,
      staff: [...prev.staff, newMember],
    }));
    setSelectedStaffId(newMember.id);
    onRecordAudit({
      module: 'Departman & RBAC',
      actionSummary: `${activeStaff.fullName} "${newMember.fullName}" personelini ${getDeptName(staffDeptKey)} birimine atadı.`,
      targetRef: newMember.email,
    });
    setStaffName('');
    setStaffEmail('');
    setStaffPhone('');
    setStaffTitle('');
    toast.success(`${newMember.fullName} sisteme eklendi ve varsayılan departman yetkileri atandı.`);
  };

  const handleTogglePermission = (
    member: StaffMember,
    scope: PermissionScopeKey,
    action: PermissionAction
  ) => {
    if (!canManageRbac) {
      toast.error('Yetki matrisini düzenleme izniniz yok.');
      return;
    }
    if (member.departmentKey === 'super_admin') {
      toast.info('Süper Yönetici hesabının temel yetkileri kısıtlanamaz.');
      return;
    }
    const nextVal = !member.permissions[scope][action];
    onUpdateState((prev) => ({
      ...prev,
      staff: prev.staff.map((s) =>
        s.id === member.id
          ? {
              ...s,
              permissions: {
                ...s.permissions,
                [scope]: {
                  ...s.permissions[scope],
                  [action]: nextVal,
                },
              },
            }
          : s
      ),
    }));
    const scopeLabel = PERMISSION_SCOPES.find((x) => x.key === scope)?.label ?? scope;
    const actionLabel = PERMISSION_ACTIONS.find((x) => x.key === action)?.label ?? action;
    onRecordAudit({
      module: 'Departman & RBAC',
      actionSummary: `${activeStaff.fullName}, ${member.fullName} için "${scopeLabel}" modülünde "${actionLabel}" yetkisini ${nextVal ? 'açtı' : 'kaldırdı'}.`,
      targetRef: `${member.email}:${scope}.${action}`,
    });
  };

  const handleResetStaffPassword = (member: StaffMember) => {
    if (!canManageRbac) {
      toast.error('Personel güvenlik işlemi için yetkiniz bulunmuyor.');
      return;
    }
    const now = new Date().toISOString();
    onUpdateState((prev) => ({
      ...prev,
      staff: prev.staff.map((s) =>
        s.id === member.id ? { ...s, lastPasswordResetAt: now } : s
      ),
    }));
    onRecordAudit({
      module: 'Personel Güvenliği',
      actionSummary: `${activeStaff.fullName}, ${member.fullName} (${member.email}) için tek kullanımlık şifre sıfırlama bağlantısı gönderdi.`,
      targetRef: member.email,
    });
    toast.success(`${member.fullName} e-posta adresine şifre sıfırlama talimatı gönderildi.`);
  };

  const handleToggleStaffFreeze = (member: StaffMember) => {
    if (!canManageRbac) {
      toast.error('Hesap dondurma yetkiniz bulunmuyor.');
      return;
    }
    if (member.departmentKey === 'super_admin') {
      toast.error('Süper Yönetici hesabı dondurulamaz.');
      return;
    }
    const nextStatus = member.status === 'aktif' ? 'donduruldu' : 'aktif';
    onUpdateState((prev) => ({
      ...prev,
      staff: prev.staff.map((s) =>
        s.id === member.id ? { ...s, status: nextStatus } : s
      ),
    }));
    onRecordAudit({
      module: 'Personel Güvenliği',
      actionSummary: `${activeStaff.fullName}, ${member.fullName} personel hesabını "${nextStatus === 'donduruldu' ? 'Donduruldu' : 'Aktif'}" durumuna aldı.`,
      targetRef: member.email,
    });
    toast.success(
      nextStatus === 'donduruldu'
        ? `${member.fullName} hesabı donduruldu. Oturum erişimi kesildi.`
        : `${member.fullName} hesabı yeniden aktifleştirildi.`
    );
  };

  const handleToggleStaff2FA = (member: StaffMember) => {
    if (!canManageRbac) return;
    const nextVal = !member.twoFactorRequired;
    onUpdateState((prev) => ({
      ...prev,
      staff: prev.staff.map((s) =>
        s.id === member.id ? { ...s, twoFactorRequired: nextVal } : s
      ),
    }));
    onRecordAudit({
      module: 'Personel Güvenliği',
      actionSummary: `${activeStaff.fullName}, ${member.fullName} için 2FA (İki Aşamalı Doğrulama) zorunluluğunu ${nextVal ? 'aktif etti' : 'kaldırdı'}.`,
      targetRef: member.email,
    });
    toast.success(`2FA zorunluluğu ${nextVal ? 'aktif edildi' : 'devre dışı bırakıldı'}.`);
  };

  const handleToggleGlobal2FA = () => {
    if (!canManageRbac) return;
    const nextGlobal = !state.globalTwoFactorEnforced;
    onUpdateState((prev) => ({
      ...prev,
      globalTwoFactorEnforced: nextGlobal,
      staff: nextGlobal
        ? prev.staff.map((s) => ({ ...s, twoFactorRequired: true }))
        : prev.staff,
    }));
    onRecordAudit({
      module: 'Personel Güvenliği',
      actionSummary: `${activeStaff.fullName} tüm personel hesapları için genel 2FA zorunluluğunu ${nextGlobal ? 'açtı' : 'esnetti'}.`,
      targetRef: 'global_2fa_policy',
    });
    toast.success(
      nextGlobal
        ? 'Tüm personel için 2FA zorunluluğu devreye alındı.'
        : 'Genel 2FA zorunluluğu personel bazlı seçime çevrildi.'
    );
  };

  const handleCreateCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageGrowth) {
      toast.error('Kampanya oluşturma yetkiniz yok.');
      return;
    }
    if (!campName.trim() || !campCode.trim() || !campDiscount.trim()) return;
    const created: GrowthCampaign = {
      id: `cmp-${Date.now().toString(36)}`,
      name: campName.trim(),
      kind: campKind,
      code: campCode.trim().toUpperCase(),
      discountText: campDiscount.trim(),
      usageCount: 0,
      maxUsage: Math.max(1, Number(campMaxUsage) || 100),
      validUntil: campValidUntil || '2027-03-31',
      active: true,
    };
    onUpdateState((prev) => ({
      ...prev,
      campaigns: [created, ...prev.campaigns],
    }));
    onRecordAudit({
      module: 'Pazarlama & Büyüme',
      actionSummary: `${activeStaff.fullName} "${created.name}" (${created.code}) kampanyasını yayına aldı.`,
      targetRef: created.code,
    });
    setCampName('');
    setCampCode('');
    setCampDiscount('');
    toast.success(`Kampanya kodu "${created.code}" aktif edildi.`);
  };

  const handleToggleChannel = (ch: 'push' | 'sms' | 'eposta') => {
    setAnnChannels((prev) =>
      prev.includes(ch) ? (prev.length > 1 ? prev.filter((c) => c !== ch) : prev) : [...prev, ch]
    );
  };

  const handleSendAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageGrowth) {
      toast.error('Duyuru gönderme yetkiniz yok.');
      return;
    }
    if (!annTitle.trim() || !annBody.trim()) return;
    const created: ScheduledAnnouncement = {
      id: `ann-${Date.now().toString(36)}`,
      title: annTitle.trim(),
      body: annBody.trim(),
      channels: annChannels,
      audience: annAudience,
      scheduledFor: new Date().toLocaleString('tr-TR').slice(0, 16),
      status: 'gonderildi',
    };
    onUpdateState((prev) => ({
      ...prev,
      announcements: [created, ...prev.announcements],
    }));
    onRecordAudit({
      module: 'Pazarlama & Büyüme',
      actionSummary: `${activeStaff.fullName} "${created.title}" duyurusunu (${created.channels.join(', ').toUpperCase()}) kanallarından yayınladı.`,
      targetRef: created.id,
    });
    setAnnTitle('');
    setAnnBody('');
    toast.success('Duyuru seçili kanallardan başarıyla iletildi.');
  };

  const handleToggleMaintenance = () => {
    if (!canManageTech) {
      toast.error('Bakım modunu değiştirme yetkiniz bulunmuyor.');
      return;
    }
    const nextMode = !state.maintenanceMode;
    onUpdateState((prev) => ({
      ...prev,
      maintenanceMode: nextMode,
    }));
    onRecordAudit({
      module: 'Yazılım & Teknik Destek',
      actionSummary: `${activeStaff.fullName} sistem bakım modunu ${nextMode ? 'AÇTI' : 'KAPATTI'}.`,
      targetRef: 'maintenance_mode',
    });
    toast.warning(
      nextMode
        ? 'Bakım modu aktif edildi. Son kullanıcılara bakım bildirimi gösterilir.'
        : 'Bakım modu kapatıldı. Platform normal erişime açıldı.'
    );
  };

  const handleCheckApis = () => {
    const now = new Date().toISOString();
    onUpdateState((prev) => ({
      ...prev,
      apiServices: prev.apiServices.map((srv) => ({
        ...srv,
        status: srv.id === 'srv-efatura' ? 'aktif' : srv.status,
        lastCheckedAt: now,
      })),
    }));
    onRecordAudit({
      module: 'Yazılım & Teknik Destek',
      actionSummary: `${activeStaff.fullName} harita, ödeme (Escrow), SMS ve E-Fatura API entegrasyon sağlık kontrolünü çalıştırdı.`,
      targetRef: 'api_health_check',
    });
    toast.success('Tüm dış API servislerinin bağlantı durumu güncellendi.');
  };

  const handleResolveErrorLog = (logId: string, code: string) => {
    if (!canManageTech) {
      toast.error('Hata kaydını kapatma yetkiniz yok.');
      return;
    }
    onUpdateState((prev) => ({
      ...prev,
      errorLogs: prev.errorLogs.map((e) => (e.id === logId ? { ...e, resolved: true } : e)),
    }));
    onRecordAudit({
      module: 'Yazılım & Teknik Destek',
      actionSummary: `${activeStaff.fullName}, ${code} kodlu sistem hata kaydını çözüldü olarak kapattı.`,
      targetRef: code,
    });
    toast.success(`${code} hata kaydı çözüldü olarak işaretlendi.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">
            Departmanlar, Personel RBAC ve Birim İş İstasyonları
          </h1>
          <p className="text-sm text-muted-foreground">
            Departman bazlı roller oluşturun, 5 eksenli granüler yetkileri yönetin, personel güvenliğini denetleyin ve Pazarlama / Teknik Destek birimlerini yönetin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1 text-xs">
          {[
            { key: 'departments_rbac' as const, label: 'Departmanlar & RBAC', icon: Shield },
            { key: 'growth_marketing' as const, label: 'Pazarlama & Büyüme', icon: Megaphone },
            { key: 'tech_support' as const, label: 'Yazılım & Teknik Destek', icon: Terminal },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubTab(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors ${
                subTab === tab.key
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <tab.icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* ALT SEKME 1: DEPARTMANLAR, PERSONEL ATAMA, GRANÜLER RBAC & GÜVENLİK */}
      {subTab === 'departments_rbac' && (
        <div className="space-y-6">
          {/* Departman Kartları */}
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {state.departments.map((dept) => {
              const memberCount = state.staff.filter((s) => s.departmentKey === dept.key).length;
              return (
                <Card key={dept.id} className="border border-border">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-foreground">{dept.name}</div>
                        <div className="text-[11px] text-muted-foreground">{dept.headTitle}</div>
                      </div>
                      <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-medium tabular-nums shrink-0">
                        {memberCount} personel
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{dept.description}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Yeni Departman & Yeni Personel Formları */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-primary" />
                  Yeni Departman Oluştur
                </CardTitle>
                <CardDescription>
                  Şirket yapınıza göre yeni operasyon veya denetim birimi tanımlayın.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateDepartment} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="dept-name">Departman Adı</Label>
                      <Input
                        id="dept-name"
                        value={deptName}
                        onChange={(e) => setDeptName(e.target.value)}
                        placeholder="Örn: Sigorta ve Hasar Birimi"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="dept-head">Birim Yöneticisi Unvanı</Label>
                      <Input
                        id="dept-head"
                        value={deptHeadTitle}
                        onChange={(e) => setDeptHeadTitle(e.target.value)}
                        placeholder="Örn: Hasar Operasyon Lideri"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="dept-desc">Görev Tanımı</Label>
                    <Input
                      id="dept-desc"
                      value={deptDesc}
                      onChange={(e) => setDeptDesc(e.target.value)}
                      placeholder="CMR sigorta poliçesi ve hasar ekspertiz süreçleri"
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={!canManageRbac} className="whitespace-nowrap">
                    <Plus className="h-4 w-4" />
                    Departman Ekle
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-primary" />
                  Yeni Personel Ata
                </CardTitle>
                <CardDescription>
                  Seçilen departmanın varsayılan yetki seti yeni personele otomatik atanır.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateStaff} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="stf-name">Ad Soyad</Label>
                      <Input
                        id="stf-name"
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        placeholder="Örn: Canan Yıldız"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="stf-email">Kurumsal E-posta</Label>
                      <Input
                        id="stf-email"
                        type="email"
                        value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                        placeholder="canan.yildiz@yukdeposu.com.tr"
                        required
                      />
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="stf-dept">Departman</Label>
                      <select
                        id="stf-dept"
                        value={staffDeptKey}
                        onChange={(e) => setStaffDeptKey(e.target.value)}
                        className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                      >
                        {state.departments
                          .filter((d) => d.key !== 'super_admin')
                          .map((d) => (
                            <option key={d.key} value={d.key}>
                              {d.name}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="stf-title">Görev Unvanı</Label>
                      <Input
                        id="stf-title"
                        value={staffTitle}
                        onChange={(e) => setStaffTitle(e.target.value)}
                        placeholder="Finans Uzmanı"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="stf-phone">Telefon</Label>
                      <Input
                        id="stf-phone"
                        value={staffPhone}
                        onChange={(e) => setStaffPhone(e.target.value)}
                        placeholder="+90 532 ..."
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={staffRequire2FA}
                        onChange={(e) => setStaffRequire2FA(e.target.checked)}
                      />
                      İlk girişte 2FA (İki Aşamalı Doğrulama) zorunlu olsun
                    </label>
                    <Button type="submit" size="sm" disabled={!canManageRbac} className="whitespace-nowrap">
                      <UserPlus className="h-4 w-4" />
                      Personel Ekle
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>

          {/* Personel Listesi + Granüler 5 Eksenli RBAC Matrisi & Personel Güvenliği */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-4 border border-border">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">Personel Kadrosu ({state.staff.length})</CardTitle>
                  <Button
                    type="button"
                    size="sm"
                    variant={state.globalTwoFactorEnforced ? 'default' : 'outline'}
                    className="h-7 text-[11px] whitespace-nowrap"
                    disabled={!canManageRbac}
                    onClick={handleToggleGlobal2FA}
                  >
                    <Lock className="h-3 w-3" />
                    Genel 2FA: {state.globalTwoFactorEnforced ? 'Açık' : 'Esnek'}
                  </Button>
                </div>
                <CardDescription>
                  Granüler yetkilerini ve güvenlik politikasını düzenlemek için personel seçin.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {state.staff.map((member) => {
                  const isSelected = selectedStaff?.id === member.id;
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => setSelectedStaffId(member.id)}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        isSelected
                          ? 'border-primary bg-primary/5'
                          : 'border-border bg-card hover:bg-muted/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground truncate">
                          {member.fullName}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium shrink-0 ${
                            member.status === 'aktif'
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                              : 'bg-destructive/10 text-destructive'
                          }`}
                        >
                          {member.status === 'aktif' ? 'Aktif' : 'Donduruldu'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground truncate">
                        {getDeptName(member.departmentKey)}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="truncate">{member.email}</span>
                        <span className="shrink-0 font-mono">
                          {member.twoFactorRequired ? '2FA Zorunlu' : '2FA Opsiyonel'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </CardContent>
            </Card>

            <Card className="lg:col-span-8 border border-border">
              {selectedStaff ? (
                <>
                  <CardHeader className="pb-3 border-b border-border">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle className="text-base">
                          {selectedStaff.fullName} · Granüler Yetki Matrisi
                        </CardTitle>
                        <CardDescription>
                          {selectedStaff.title} · {getDeptName(selectedStaff.departmentKey)} · Son giriş:{' '}
                          <span className="tabular-nums">
                            {formatTurkishDateTime(selectedStaff.lastLoginAt)}
                          </span>
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs whitespace-nowrap"
                          disabled={!canManageRbac}
                          onClick={() => handleResetStaffPassword(selectedStaff)}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Şifre Sıfırla
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs whitespace-nowrap"
                          disabled={!canManageRbac}
                          onClick={() => handleToggleStaff2FA(selectedStaff)}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          2FA: {selectedStaff.twoFactorRequired ? 'Zorunlu' : 'Kapalı'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={selectedStaff.status === 'aktif' ? 'destructive' : 'default'}
                          className="h-8 text-xs whitespace-nowrap"
                          disabled={!canManageRbac || selectedStaff.departmentKey === 'super_admin'}
                          onClick={() => handleToggleStaffFreeze(selectedStaff)}
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          {selectedStaff.status === 'aktif' ? 'Hesabı Dondur' : 'Hesabı Aç'}
                        </Button>
                      </div>
                    </div>
                    {selectedStaff.lastPasswordResetAt && (
                      <div className="mt-2 text-[11px] text-amber-700 dark:text-amber-400">
                        Son şifre sıfırlama talebi:{' '}
                        <span className="tabular-nums">
                          {formatTurkishDateTime(selectedStaff.lastPasswordResetAt)}
                        </span>
                      </div>
                    )}
                  </CardHeader>
                  <CardContent className="pt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-border text-muted-foreground">
                          <th className="py-2 pr-4 font-semibold">Modül / Yetki Kapsamı</th>
                          {PERMISSION_ACTIONS.map((act) => (
                            <th key={act.key} className="py-2 px-2 text-center font-semibold">
                              {act.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {PERMISSION_SCOPES.map((scope) => (
                          <tr key={scope.key} className="hover:bg-muted/30">
                            <td className="py-2.5 pr-4 font-medium text-foreground">
                              {scope.label}
                            </td>
                            {PERMISSION_ACTIONS.map((act) => {
                              const checked = Boolean(selectedStaff.permissions[scope.key]?.[act.key]);
                              return (
                                <td key={act.key} className="py-2.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={!canManageRbac || selectedStaff.departmentKey === 'super_admin'}
                                    onChange={() =>
                                      handleTogglePermission(selectedStaff, scope.key, act.key)
                                    }
                                    aria-label={`${selectedStaff.fullName} ${scope.label} ${act.label}`}
                                    className="h-4 w-4 accent-primary cursor-pointer"
                                  />
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </>
              ) : null}
            </Card>
          </div>
        </div>
      )}

      {/* ALT SEKME 2: PAZARLAMA VE BÜYÜME (GROWTH) */}
      {subTab === 'growth_marketing' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5 border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Yeni Kampanya / Kupon / Referans Kodu</CardTitle>
                <CardDescription>
                  İndirim kuponları, ilk yüklemeye özel komisyon muafiyeti ve filo davet kodları oluşturun.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateCampaign} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="cmp-name">Kampanya Adı</Label>
                    <Input
                      id="cmp-name"
                      value={campName}
                      onChange={(e) => setCampName(e.target.value)}
                      placeholder="Örn: Bahar Parsiyel %50 Komisyon İndirimi"
                      required
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="cmp-kind">Kampanya Türü</Label>
                      <select
                        id="cmp-kind"
                        value={campKind}
                        onChange={(e) => setCampKind(e.target.value as GrowthCampaign['kind'])}
                        className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                      >
                        <option value="indirim_kuponu">İndirim Kuponu</option>
                        <option value="komisyon_muafiyeti">İlk Yükleme Komisyon Muafiyeti</option>
                        <option value="referans_kodu">Referans / Davet Kodu</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="cmp-code">Kupon / Referans Kodu</Label>
                      <Input
                        id="cmp-code"
                        value={campCode}
                        onChange={(e) => setCampCode(e.target.value.toUpperCase())}
                        placeholder="YUK2026"
                        required
                      />
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="cmp-disc">Avantaj Açıklaması</Label>
                      <Input
                        id="cmp-disc"
                        value={campDiscount}
                        onChange={(e) => setCampDiscount(e.target.value)}
                        placeholder={`${formatWhole(1000)} Navlun İndirimi`}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="cmp-max">Kota</Label>
                      <Input
                        id="cmp-max"
                        type="number"
                        min="1"
                        value={campMaxUsage}
                        onChange={(e) => setCampMaxUsage(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cmp-valid">Son Geçerlilik Tarihi</Label>
                    <Input
                      id="cmp-valid"
                      type="date"
                      value={campValidUntil}
                      onChange={(e) => setCampValidUntil(e.target.value)}
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={!canManageGrowth} className="whitespace-nowrap">
                    <Plus className="h-4 w-4" />
                    Kampanyayı Yayınla
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-7 border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Aktif Kuponlar ve Komisyon Muafiyetleri ({state.campaigns.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-border text-sm">
                {state.campaigns.map((c) => (
                  <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-foreground">{c.name}</span>
                        <span className="rounded border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                          {c.code}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {c.discountText} · Kullanım:{' '}
                        <span className="tabular-nums font-medium text-foreground">
                          {c.usageCount}/{c.maxUsage}
                        </span>{' '}
                        · Bitiş: <span className="tabular-nums">{c.validUntil}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant={c.active ? 'outline' : 'default'}
                        className="h-7 text-xs whitespace-nowrap"
                        disabled={!canManageGrowth}
                        onClick={() => {
                          onUpdateState((prev) => ({
                            ...prev,
                            campaigns: prev.campaigns.map((item) =>
                              item.id === c.id ? { ...item, active: !item.active } : item
                            ),
                          }));
                          onRecordAudit({
                            module: 'Pazarlama & Büyüme',
                            actionSummary: `${activeStaff.fullName}, ${c.code} kampanyasını ${c.active ? 'durdurdu' : 'aktifleştirdi'}.`,
                            targetRef: c.code,
                          });
                        }}
                      >
                        {c.active ? 'Durdur' : 'Aktifleştir'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-destructive"
                        disabled={!canManageGrowth}
                        onClick={() => {
                          onUpdateState((prev) => ({
                            ...prev,
                            campaigns: prev.campaigns.filter((item) => item.id !== c.id),
                          }));
                          onRecordAudit({
                            module: 'Pazarlama & Büyüme',
                            actionSummary: `${activeStaff.fullName}, ${c.code} kampanya kaydını sildi.`,
                            targetRef: c.code,
                          });
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Uygulama İçi Push / SMS / E-posta Duyuruları */}
          <Card className="border border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Send className="h-4 w-4 text-primary" />
                Uygulama İçi Push Bildirim / SMS / E-posta Duyuruları
              </CardTitle>
              <CardDescription>
                Hedef kitleye toplu kampanya veya operasyonel bildirim gönderin.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6 lg:grid-cols-12">
              <form onSubmit={handleSendAnnouncement} className="lg:col-span-5 space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="ann-title">Duyuru Başlığı</Label>
                  <Input
                    id="ann-title"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Örn: Kış Lastiği ve Evrak Güncelleme Hatırlatması"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ann-body">Mesaj İçeriği</Label>
                  <textarea
                    id="ann-body"
                    rows={3}
                    value={annBody}
                    onChange={(e) => setAnnBody(e.target.value)}
                    required
                    placeholder="Üyelere iletilecek duyuru metni..."
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="ann-aud">Hedef Kitle</Label>
                    <select
                      id="ann-aud"
                      value={annAudience}
                      onChange={(e) =>
                        setAnnAudience(e.target.value as ScheduledAnnouncement['audience'])
                      }
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                    >
                      <option value="tum_uyeler">Tüm Üyeler</option>
                      <option value="tasiyicilar">Taşıyıcı &amp; Sürücüler</option>
                      <option value="musteriler">Müşteriler (Yük Sahipleri)</option>
                      <option value="vip_uyeler">VIP Segment Üyeleri</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label>Gönderim Kanalları</Label>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(['push', 'sms', 'eposta'] as const).map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => handleToggleChannel(ch)}
                          className={`rounded border px-2 py-1 text-xs font-medium ${
                            annChannels.includes(ch)
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-background text-muted-foreground'
                          }`}
                        >
                          {ch === 'push' ? 'Push' : ch === 'sms' ? 'SMS' : 'E-posta'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <Button type="submit" size="sm" disabled={!canManageGrowth} className="whitespace-nowrap">
                  <Send className="h-4 w-4" />
                  Duyuruyu Gönder
                </Button>
              </form>

              <div className="lg:col-span-7 divide-y divide-border rounded-lg border border-border p-3 text-xs">
                {state.announcements.map((a) => (
                  <div key={a.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{a.title}</span>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {a.scheduledFor} · {a.status === 'gonderildi' ? 'Gönderildi' : 'Planlandı'}
                      </span>
                    </div>
                    <p className="text-muted-foreground">{a.body}</p>
                    <div className="text-[11px] text-muted-foreground">
                      Kanallar: <strong className="text-foreground">{a.channels.join(', ').toUpperCase()}</strong>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ALT SEKME 3: YAZILIM VE TEKNİK DESTEK */}
      {subTab === 'tech_support' && (
        <div className="space-y-6">
          {/* Bakım Modu Kontrolü */}
          <Card
            className={`border ${
              state.maintenanceMode ? 'border-amber-500/70 bg-amber-500/5' : 'border-border'
            }`}
          >
            <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 flex-1 min-w-[260px]">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Wrench className="h-4 w-4 text-primary" />
                  Sistem Bakım Modu:{' '}
                  <span className={state.maintenanceMode ? 'text-amber-600' : 'text-emerald-600'}>
                    {state.maintenanceMode ? 'AKTİF (Kısıtlı Erişim)' : 'KAPALI (Normal Operasyon)'}
                  </span>
                </div>
                <Input
                  value={state.maintenanceMessage}
                  disabled={!canManageTech}
                  onChange={(e) =>
                    onUpdateState((prev) => ({
                      ...prev,
                      maintenanceMessage: e.target.value,
                    }))
                  }
                  className="mt-2 text-xs"
                  aria-label="Bakım modu bilgilendirme metni"
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant={state.maintenanceMode ? 'destructive' : 'outline'}
                disabled={!canManageTech}
                className="whitespace-nowrap shrink-0"
                onClick={handleToggleMaintenance}
              >
                {state.maintenanceMode ? 'Bakım Modunu Kapat' : 'Bakım Modunu Aç'}
              </Button>
            </CardContent>
          </Card>

          {/* API Entegrasyon Durumları */}
          <Card className="border border-border">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Activity className="h-4 w-4 text-primary" />
                    API Entegrasyon Sağlık Durumu
                  </CardTitle>
                  <CardDescription>
                    Harita, ödeme (Escrow), SMS ve GİB E-Fatura servislerinin anlık durumu.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="whitespace-nowrap"
                  onClick={handleCheckApis}
                >
                  Bağlantıları Kontrol Et
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {state.apiServices.map((srv) => (
                <div key={srv.id} className="rounded-lg border border-border p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">{srv.name}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        srv.status === 'aktif'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                          : srv.status === 'yavas'
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                          : 'bg-destructive/10 text-destructive'
                      }`}
                    >
                      {srv.status === 'aktif' ? 'Aktif' : srv.status === 'yavas' ? 'Yavaş' : 'Kesinti'}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground">{srv.provider}</div>
                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-border">
                    <span className="text-muted-foreground">Çalışma Süresi</span>
                    <span className="font-mono font-semibold tabular-nums">%{srv.uptimePercent}</span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Sistem Hata Kayıtları (Error Logs) */}
          <Card className="border border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <AlertOctagon className="h-4 w-4 text-amber-600" />
                Sistem Hata Kayıtları (Error Logs)
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border text-xs">
              {state.errorLogs.map((log) => (
                <div key={log.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-foreground">{log.code}</span>
                      <span className="text-muted-foreground">· {log.service}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          log.resolved
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                            : 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {log.resolved ? 'Çözüldü' : 'Açık Uyarı'}
                      </span>
                    </div>
                    <p className="text-muted-foreground">{log.message}</p>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      {formatTurkishDateTime(log.occurredAt)}
                    </div>
                  </div>
                  {!log.resolved ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!canManageTech}
                      className="h-7 text-xs whitespace-nowrap shrink-0"
                      onClick={() => handleResolveErrorLog(log.id, log.code)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Çözüldü İşaretle
                    </Button>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
