import { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  FileCheck2,
  MailWarning,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  daysUntilExpiry,
  isDocumentExpired,
  staffHasPermission,
  type EnterpriseAdminState,
  type KycDocumentEntry,
  type KycMemberRecord,
  type StaffMember,
} from '@/lib/enterprise-admin-store';

interface AdminKycFleetBlacklistProps {
  state: EnterpriseAdminState;
  activeStaff: StaffMember;
  onUpdateState: (updater: (prev: EnterpriseAdminState) => EnterpriseAdminState) => void;
  onRecordAudit: (entry: { module: string; actionSummary: string; targetRef: string }) => void;
}

type KycFilter = 'all' | 'pending' | 'expired_suspended' | 'blacklist';

export function AdminKycFleetBlacklist({
  state,
  activeStaff,
  onUpdateState,
  onRecordAudit,
}: AdminKycFleetBlacklistProps) {
  const [filter, setFilter] = useState<KycFilter>('all');
  const [search, setSearch] = useState('');

  const canApproveKyc = staffHasPermission(activeStaff, 'kyc', 'approve');
  const canEditKyc = staffHasPermission(activeStaff, 'kyc', 'edit');

  const recomputeMemberSuspension = (member: KycMemberRecord): KycMemberRecord => {
    const expiredDocs = member.documents.filter(
      (d) => d.status === 'suresi_doldu' || isDocumentExpired(d.expiresAt)
    );
    if (member.accountStatus === 'kara_liste') {
      return {
        ...member,
        biddingSuspended: true,
        suspensionReason: 'Hesap Kara Listeye alındığı için tüm ihale ve teklif yetkileri kapalı.',
      };
    }
    if (expiredDocs.length > 0) {
      return {
        ...member,
        biddingSuspended: true,
        suspensionReason: `${expiredDocs[0].label} son geçerlilik tarihi dolduğu için teklif verme otomatik durduruldu.`,
      };
    }
    return {
      ...member,
      biddingSuspended: member.accountStatus === 'gecici_kisitli',
      suspensionReason:
        member.accountStatus === 'gecici_kisitli'
          ? 'Yönetici tarafından geçici kısıtlama uygulandı.'
          : null,
    };
  };

  const handleApproveDoc = (member: KycMemberRecord, doc: KycDocumentEntry) => {
    if (!canApproveKyc) {
      toast.error('Belge onaylama yetkiniz bulunmuyor.');
      return;
    }
    const expired = isDocumentExpired(doc.expiresAt);
    const nextExpiry = expired
      ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      : doc.expiresAt;

    onUpdateState((prev) => ({
      ...prev,
      kycMembers: prev.kycMembers.map((m) => {
        if (m.id !== member.id) return m;
        const updatedDocs = m.documents.map((d) =>
          d.id === doc.id
            ? {
                ...d,
                status: 'onayli' as const,
                expiresAt: nextExpiry,
                lastNote: expired
                  ? `Yeni belge doğrulandı (Yeni bitiş: ${nextExpiry})`
                  : `Onaylandı (${activeStaff.fullName})`,
              }
            : d
        );
        return recomputeMemberSuspension({ ...m, documents: updatedDocs });
      }),
    }));

    onRecordAudit({
      module: 'KYC & Filo',
      actionSummary: `${activeStaff.fullName}, ${member.memberName} üyesinin "${doc.label}" (${doc.documentNo}) evrakını onayladı${expired ? ' ve geçerlilik süresini yeniledi' : ''}.`,
      targetRef: member.vehiclePlate || member.memberName,
    });
    toast.success(`${member.memberName} — ${doc.label} onaylandı.`);
  };

  const handleMissingDocNotice = (member: KycMemberRecord, doc: KycDocumentEntry) => {
    if (!canEditKyc) {
      toast.error('Eksik evrak bildirimi gönderme yetkiniz yok.');
      return;
    }
    onUpdateState((prev) => ({
      ...prev,
      kycMembers: prev.kycMembers.map((m) => {
        if (m.id !== member.id) return m;
        const updatedDocs = m.documents.map((d) =>
          d.id === doc.id
            ? {
                ...d,
                status: 'eksik' as const,
                lastNote: 'Eksik/okunaksız evrak bildirimi gönderildi — yeniden yükleme bekleniyor.',
              }
            : d
        );
        return { ...m, documents: updatedDocs };
      }),
    }));
    onRecordAudit({
      module: 'KYC & Filo',
      actionSummary: `${activeStaff.fullName}, ${member.memberName} üyesine "${doc.label}" için eksik evrak yenileme bildirimi gönderdi.`,
      targetRef: doc.documentNo,
    });
    toast.warning(`${member.memberName} hesabına eksik evrak bildirimi iletildi.`);
  };

  const handleAccountStatusChange = (
    member: KycMemberRecord,
    nextStatus: KycMemberRecord['accountStatus']
  ) => {
    if (!canApproveKyc) {
      toast.error('Üye kısıtlama / kara liste yetkiniz bulunmuyor.');
      return;
    }
    onUpdateState((prev) => ({
      ...prev,
      kycMembers: prev.kycMembers.map((m) =>
        m.id === member.id
          ? recomputeMemberSuspension({ ...m, accountStatus: nextStatus })
          : m
      ),
    }));
    const label =
      nextStatus === 'kara_liste'
        ? 'KARA LİSTEYE ALINDI'
        : nextStatus === 'gecici_kisitli'
        ? 'Geçici Kısıtlandı'
        : 'Aktif Duruma Alındı';
    onRecordAudit({
      module: 'KYC & Filo',
      actionSummary: `${activeStaff.fullName}, ${member.memberName} hesabını "${label}" statüsüne aldı.`,
      targetRef: member.taxId,
    });
    toast[nextStatus === 'kara_liste' ? 'error' : 'success'](`${member.memberName}: ${label}.`);
  };

  const handleToggleSegment = (member: KycMemberRecord) => {
    if (!canEditKyc) return;
    const nextSeg = member.segment === 'VIP' ? 'Standart' : 'VIP';
    onUpdateState((prev) => ({
      ...prev,
      kycMembers: prev.kycMembers.map((m) =>
        m.id === member.id ? { ...m, segment: nextSeg } : m
      ),
    }));
    onRecordAudit({
      module: 'KYC & Filo',
      actionSummary: `${activeStaff.fullName}, ${member.memberName} üye segmentini "${nextSeg}" olarak güncelledi.`,
      targetRef: member.memberName,
    });
    toast.success(`${member.memberName} artık ${nextSeg} segmentinde.`);
  };

  const filteredMembers = state.kycMembers.filter((m) => {
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      m.memberName.toLowerCase().includes(q) ||
      (m.vehiclePlate ?? '').toLowerCase().includes(q) ||
      m.taxId.toLowerCase().includes(q);
    if (!matchesQuery) return false;
    if (filter === 'pending') {
      return m.documents.some((d) => d.status === 'bekliyor' || d.status === 'eksik');
    }
    if (filter === 'expired_suspended') {
      return m.biddingSuspended || m.documents.some((d) => isDocumentExpired(d.expiresAt));
    }
    if (filter === 'blacklist') {
      return m.accountStatus === 'kara_liste' || m.accountStatus === 'gecici_kisitli';
    }
    return true;
  });

  const pendingDocsTotal = state.kycMembers.reduce(
    (sum, m) => sum + m.documents.filter((d) => d.status === 'bekliyor' || d.status === 'eksik').length,
    0
  );
  const suspendedCount = state.kycMembers.filter((m) => m.biddingSuspended).length;
  const blacklistCount = state.kycMembers.filter((m) => m.accountStatus === 'kara_liste').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">
            Kullanıcı, Filo ve Belge Doğrulama (KYC) Yönetimi
          </h1>
          <p className="text-sm text-muted-foreground">
            Vergi Levhası, K1/K2 Yetki Belgesi, SRC, Psikoteknik, Ruhsat ve Sigorta poliçelerinin geçerlilik sürelerini takip edin. Süresi dolan araçların ihale teklif yetkisi otomatik askıya alınır.
          </p>
        </div>
      </div>

      {/* Özet Sayaçlar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border border-border">
          <CardContent className="p-4 space-y-1">
            <div className="text-xs text-muted-foreground">Denetlenen Üye / Filo</div>
            <div className="text-2xl font-bold tabular-nums">{state.kycMembers.length}</div>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="p-4 space-y-1">
            <div className="text-xs text-muted-foreground">Onay / Eksik Evrak Bekleyen</div>
            <div className="text-2xl font-bold tabular-nums text-amber-600">{pendingDocsTotal}</div>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="p-4 space-y-1">
            <div className="text-xs text-muted-foreground">Teklif Verme Otomatik Durdurulan</div>
            <div className="text-2xl font-bold tabular-nums text-destructive">{suspendedCount}</div>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="p-4 space-y-1">
            <div className="text-xs text-muted-foreground">Kara Liste (Blacklist)</div>
            <div className="text-2xl font-bold tabular-nums">{blacklistCount}</div>
          </CardContent>
        </Card>
      </div>

      {/* Arama ve Filtreler */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Firma adı, sürücü, plaka veya vergi no ara..."
            className="pl-9 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1 text-xs">
          {[
            { key: 'all' as const, label: 'Tümü' },
            { key: 'pending' as const, label: 'Belge Onayı Bekleyen' },
            { key: 'expired_suspended' as const, label: 'Süresi Dolan / Teklif Askıda' },
            { key: 'blacklist' as const, label: 'Kısıtlı / Kara Liste' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors ${
                filter === tab.key
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Üye & Filo Evrak Kartları */}
      <div className="space-y-4">
        {filteredMembers.map((member) => (
          <Card
            key={member.id}
            className={`border ${
              member.accountStatus === 'kara_liste'
                ? 'border-destructive/60 bg-destructive/5'
                : member.biddingSuspended
                ? 'border-amber-500/60'
                : 'border-border'
            }`}
          >
            <CardHeader className="pb-3 border-b border-border">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">{member.memberName}</CardTitle>
                    <span className="rounded border border-border bg-muted px-2 py-0.5 text-[11px] font-medium">
                      {member.memberType === 'lojistik_sirketi'
                        ? 'Lojistik Şirketi'
                        : member.memberType === 'bireysel_surucu'
                        ? 'Bireysel Sürücü'
                        : 'Müşteri'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleSegment(member)}
                      className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                        member.segment === 'VIP'
                          ? 'border-primary/40 bg-primary/10 text-primary'
                          : 'border-border bg-background text-muted-foreground'
                      }`}
                    >
                      {member.segment} Segment
                    </button>
                    {member.vehiclePlate && (
                      <span className="rounded border border-border bg-background px-2 py-0.5 font-mono text-[11px] font-bold">
                        {member.vehiclePlate}
                      </span>
                    )}
                  </div>
                  <CardDescription className="flex flex-wrap items-center gap-3 text-xs">
                    <span>{member.taxId}</span>
                    <span>· {member.phone}</span>
                    <span className="inline-flex items-center gap-1 text-foreground font-medium tabular-nums">
                      <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
                      {member.rating.toFixed(1)} ({member.completedTrips} sefer)
                    </span>
                  </CardDescription>
                </div>

                {/* Hesap Yaptırım / Kara Liste Kontrolleri */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {member.accountStatus !== 'aktif' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!canApproveKyc}
                      className="h-8 text-xs whitespace-nowrap"
                      onClick={() => handleAccountStatusChange(member, 'aktif')}
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      Hesabı Aktifleştir
                    </Button>
                  )}
                  {member.accountStatus !== 'gecici_kisitli' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!canApproveKyc}
                      className="h-8 text-xs whitespace-nowrap"
                      onClick={() => handleAccountStatusChange(member, 'gecici_kisitli')}
                    >
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                      Geçici Kısıtla
                    </Button>
                  )}
                  {member.accountStatus !== 'kara_liste' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={!canApproveKyc}
                      className="h-8 text-xs whitespace-nowrap"
                      onClick={() => handleAccountStatusChange(member, 'kara_liste')}
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Kara Listeye Al
                    </Button>
                  )}
                </div>
              </div>

              {member.biddingSuspended && member.suspensionReason && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive font-medium">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>Teklif Verme Durduruldu:</strong> {member.suspensionReason}
                  </span>
                </div>
              )}
            </CardHeader>

            <CardContent className="pt-3 overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2 pr-3">Belge Türü &amp; No</th>
                    <th className="py-2 pr-3">Geçerlilik Tarihi</th>
                    <th className="py-2 pr-3">Durum &amp; Not</th>
                    <th className="py-2 pl-2 text-right">Denetim Aksiyonları</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {member.documents.map((doc) => {
                    const expired = doc.status === 'suresi_doldu' || isDocumentExpired(doc.expiresAt);
                    const daysLeft = daysUntilExpiry(doc.expiresAt);
                    const expiringSoon = daysLeft !== null && daysLeft >= 0 && daysLeft <= 20;
                    return (
                      <tr key={doc.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-foreground">{doc.label}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {doc.documentNo}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">
                          <div className="font-medium text-foreground">{doc.expiresAt || 'Süresiz'}</div>
                          {expired && (
                            <div className="text-[11px] font-semibold text-destructive">
                              Süresi {Math.abs(daysLeft ?? 0)} gün önce doldu
                            </div>
                          )}
                          {!expired && expiringSoon && (
                            <div className="text-[11px] font-semibold text-amber-600 inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" /> {daysLeft} gün kaldı
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {expired ? (
                              <span className="rounded bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                                Süresi Doldu (Engelli)
                              </span>
                            ) : doc.status === 'onayli' ? (
                              <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                Onaylı
                              </span>
                            ) : doc.status === 'eksik' ? (
                              <span className="rounded bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-400">
                                Eksik Evrak Bildirildi
                              </span>
                            ) : (
                              <span className="rounded bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                Onay Bekliyor
                              </span>
                            )}
                          </div>
                          {doc.lastNote && (
                            <div className="mt-0.5 text-[11px] text-muted-foreground">
                              {doc.lastNote}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {expired ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="default"
                                disabled={!canApproveKyc}
                                className="h-7 text-[11px] whitespace-nowrap"
                                onClick={() => handleApproveDoc(member, doc)}
                              >
                                <RefreshCw className="h-3 w-3" />
                                Yenile &amp; Engeli Kaldır
                              </Button>
                            ) : doc.status !== 'onayli' ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="default"
                                disabled={!canApproveKyc}
                                className="h-7 text-[11px] whitespace-nowrap"
                                onClick={() => handleApproveDoc(member, doc)}
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Onayla
                              </Button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium px-2">
                                <FileCheck2 className="h-3.5 w-3.5" /> Doğrulandı
                              </span>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!canEditKyc}
                              className="h-7 text-[11px] whitespace-nowrap"
                              onClick={() => handleMissingDocNotice(member, doc)}
                            >
                              <MailWarning className="h-3 w-3" />
                              Eksik Bildir
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        ))}

        {filteredMembers.length === 0 && (
          <Card className="border border-border">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              Arama ve filtre kriterlerine uyan üye veya filo kaydı bulunamadı.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
