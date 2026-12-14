import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Download,
  FileCheck2,
  FileWarning,
  Gavel,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Scale,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  downloadDisputeCancellationPdf,
  downloadPriceRevisionProtocolPdf,
} from '@/lib/enterprise-admin-pdf';
import {
  formatTrMoney,
  staffHasPermission,
  type DisputeCase,
  type DisputeEvidenceItem,
  type EnterpriseAdminState,
  type StaffMember,
} from '@/lib/enterprise-admin-store';
import { formatTurkishDateTime } from '@/lib/service-contract';

import { useCurrency } from '@/hooks/useCurrency';

interface AdminDisputeCenterProps {
  state: EnterpriseAdminState;
  activeStaff: StaffMember;
  clientIp: string;
  onUpdateState: (updater: (prev: EnterpriseAdminState) => EnterpriseAdminState) => void;
  onRecordAudit: (entry: { module: string; actionSummary: string; targetRef: string }) => void;
}

type DecisionTab = 'cancel_penalty' | 'price_revision' | 'backup_transfer' | 'manual_close';

const DISPUTE_STATUS_META: Record<
  DisputeCase['status'],
  { label: string; tone: string }
> = {
  uyusmazlik_incelemesinde: {
    label: 'Uyuşmazlık İncelemesinde (Escrow Donduruldu)',
    tone: 'bg-destructive/10 text-destructive border-destructive/30',
  },
  ek_kanit_bekleniyor: {
    label: 'Taraflardan Ek Kanıt Bekleniyor',
    tone: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30',
  },
  iptal_edildi: {
    label: 'Yönetici Kararıyla İptal Edildi',
    tone: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30',
  },
  revize_edildi: {
    label: 'Fiyat & Sözleşme Revize Edildi',
    tone: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30',
  },
  yedek_tasiyiciya_devredildi: {
    label: '2. En İyi Teklife (Yedek Taşıyıcıya) Devredildi',
    tone: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/30',
  },
  manuel_tamamlandi: {
    label: 'Manuel Teslimat Kapatıldı (Tamamlandı)',
    tone: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  },
};

const EVIDENCE_KIND_LABELS: Record<DisputeEvidenceItem['kind'], string> = {
  hasarli_yuk: 'Hasarlı Yük Fotoğrafı',
  gec_teslimat: 'Geç Teslimat Tutanağı',
  kantar_fisi: 'Kantar Fişi',
  teslim_fisi: 'İmzalı Teslim Tesellüm Fişi',
  diger: 'Diğer Resmi Belge',
};

export function AdminDisputeCenter({
  state,
  activeStaff,
  clientIp,
  onUpdateState,
  onRecordAudit,
}: AdminDisputeCenterProps) {
  const { textCode: currencyTextCode } = useCurrency();
  const [selectedId, setSelectedId] = useState<string>(state.disputes[0]?.id ?? '');
  const [decisionTab, setDecisionTab] = useState<DecisionTab>('cancel_penalty');
  const [showNewForm, setShowNewForm] = useState(false);

  // Yeni İtiraz Dosyası Açma Formu
  const [newReqCode, setNewReqCode] = useState('TLP-1039A4');
  const [newLoadTitle, setNewLoadTitle] = useState('İstanbul → Ankara 16 Palet Kuru Gıda');
  const [newRoute, setNewRoute] = useState('İstanbul (Hadımköy) → Ankara (Sincan)');
  const [newCustomer, setNewCustomer] = useState('Anadolu Gıda Sanayi A.Ş.');
  const [newCarrier, setNewCarrier] = useState('Marmara Ekspres Lojistik A.Ş.');
  const [newPlate, setNewPlate] = useState('34 MRM 104');
  const [newAmount, setNewAmount] = useState('29500');
  const [newOpenedBy, setNewOpenedBy] = useState<'musteri' | 'tasiyici'>('musteri');
  const [newReason, setNewReason] = useState<DisputeCase['reasonCategory']>('hasar');
  const [newSummary, setNewSummary] = useState('');

  // Mesajlaşma ve Kanıt Ekleme
  const [chatText, setChatText] = useState('');
  const [evidenceTitle, setEvidenceTitle] = useState('');
  const [evidenceKind, setEvidenceKind] = useState<DisputeEvidenceItem['kind']>('teslim_fisi');
  const [evidenceDesc, setEvidenceDesc] = useState('');

  // Karar 1: İptal & Cayma Bedeli
  const [faultyParty, setFaultyParty] = useState<'tasiyici' | 'musteri' | 'none'>('tasiyici');
  const [penaltyRate, setPenaltyRate] = useState<string>(String(state.defaultPenaltyRatePercent));
  const [cancelReason, setCancelReason] = useState(
    'Taşıyıcı yükleme saatinde aracı temin etmediği için sözleşme 7.1 maddesi uyarınca cayma bedeli uygulanarak iptal edildi.'
  );

  // Karar 2: Fiyat Revizyonu
  const [revisedPriceInput, setRevisedPriceInput] = useState('');
  const [revisionReason, setRevisionReason] = useState(
    'Yükleme rampasında 4 saat bekleme (demuraj) ve ek hamaliye mutabakatı.'
  );

  // Karar 4: Manuel Teslimat Kapatma
  const [manualCloseNote, setManualCloseNote] = useState(
    'Alıcı kaşeli ve imzalı teslim tesellüm belgesi (irsaliye) doğrulandığı için sefer yönetici onayıyla kapatıldı.'
  );

  const canResolveDisputes = staffHasPermission(activeStaff, 'disputes', 'approve');
  const canEditDisputes = staffHasPermission(activeStaff, 'disputes', 'edit');

  const selected =
    state.disputes.find((d) => d.id === selectedId) ?? state.disputes[0] ?? null;

  const isClosed =
    selected &&
    selected.status !== 'uyusmazlik_incelemesinde' &&
    selected.status !== 'ek_kanit_bekleniyor';

  const handleOpenNewDispute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditDisputes) {
      toast.error('İtiraz kaydı açma yetkiniz bulunmuyor.');
      return;
    }
    if (!newSummary.trim()) {
      toast.error('Lütfen itiraz özetini girin.');
      return;
    }
    const amt = Math.max(1000, Number(newAmount) || 25000);
    const caseNo = `ITR-2026-${Math.floor(1100 + Math.random() * 880)}`;
    const req = newReqCode.trim().toUpperCase() || `TLP-${Date.now().toString().slice(-4)}`;
    const created: DisputeCase = {
      id: `dsp-${Date.now().toString(36)}`,
      caseNo,
      requestCode: req,
      tripCode: req.replace('TLP', 'TRP'),
      loadTitle: newLoadTitle.trim() || 'Ticari Yük Seferi',
      route: newRoute.trim() || 'İstanbul → Ankara',
      customerName: newCustomer.trim() || 'Müşteri',
      carrierName: newCarrier.trim() || 'Taşıyıcı',
      carrierPlate: newPlate.trim().toUpperCase() || '34 ABC 123',
      agreedPrice: amt,
      revisedPrice: null,
      escrowFrozen: true,
      escrowAmount: amt,
      status: 'uyusmazlik_incelemesinde',
      openedBy: newOpenedBy,
      reasonCategory: newReason,
      summary: newSummary.trim(),
      penaltyRatePercent: state.defaultPenaltyRatePercent,
      appliedPenaltyAmount: null,
      faultyParty: null,
      resolutionNote: null,
      contractVersionAtSigning:
        state.legalDocuments.find((d) => d.docType === 'hizmet_sozlesmesi')?.currentVersion ?? 'v1.2',
      signedDeliverySlipAvailable: false,
      backupBid: {
        bidId: `bid-bk-${Date.now().toString(36)}`,
        carrierId: 'usr-bk-auto',
        carrierName: 'Ege Ekspres Filo Lojistik Ltd.',
        plate: '35 EGE 612',
        price: Math.round(amt * 1.04),
        rating: 4.8,
      },
      evidences: [],
      messages: [
        {
          id: `dm-${Date.now().toString(36)}`,
          senderRole: 'yonetici',
          senderName: `${activeStaff.fullName} (Uyuşmazlık Birimi)`,
          content: `İtiraz dosyası açıldı. ${formatTrMoney(amt)} tutarındaki emanet (Escrow) ödeme otomatik olarak donduruldu.`,
          createdAt: new Date().toISOString(),
        },
      ],
      openedAt: new Date().toISOString(),
      resolvedAt: null,
    };

    onUpdateState((prev) => ({
      ...prev,
      disputes: [created, ...prev.disputes],
      payouts: prev.payouts.map((p) =>
        p.requestCode === req
          ? { ...p, status: 'itiraz_kilitli', disputeCaseNo: caseNo }
          : p
      ),
    }));

    onRecordAudit({
      module: 'Uyuşmazlık Merkezi',
      actionSummary: `${activeStaff.fullName}, ${req} nolu ihale için ${caseNo} itiraz kaydını açtı ve ${formatTrMoney(amt)} Escrow ödemesini otomatik dondurdu.`,
      targetRef: caseNo,
    });

    setSelectedId(created.id);
    setShowNewForm(false);
    setNewSummary('');
    toast.warning(`${caseNo} açıldı. İlgili emanet ödeme otomatik olarak donduruldu.`);
  };

  const handleSendAdminMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !chatText.trim()) return;
    const msg = {
      id: `dm-${Date.now().toString(36)}`,
      senderRole: 'yonetici' as const,
      senderName: `${activeStaff.fullName} (Yönetici)`,
      content: chatText.trim(),
      createdAt: new Date().toISOString(),
    };
    onUpdateState((prev) => ({
      ...prev,
      disputes: prev.disputes.map((d) =>
        d.id === selected.id ? { ...d, messages: [...d.messages, msg] } : d
      ),
    }));
    setChatText('');
  };

  const handleRequestAdditionalEvidence = () => {
    if (!selected || !canEditDisputes) {
      toast.error('Ek kanıt talep etme yetkiniz yok.');
      return;
    }
    const msg = {
      id: `dm-${Date.now().toString(36)}`,
      senderRole: 'yonetici' as const,
      senderName: `${activeStaff.fullName} (Hukuk / Uyuşmazlık)`,
      content:
        'Resmi Ek Kanıt Talebi: Taraflardan 24 saat içinde kantar fişi, yükleme/teslimat fotoğrafları veya kaşeli irsaliye örneğini bu dosyaya yüklemeleri rica olunur.',
      createdAt: new Date().toISOString(),
    };
    onUpdateState((prev) => ({
      ...prev,
      disputes: prev.disputes.map((d) =>
        d.id === selected.id
          ? {
              ...d,
              status: 'ek_kanit_bekleniyor',
              messages: [...d.messages, msg],
            }
          : d
      ),
    }));
    onRecordAudit({
      module: 'Uyuşmazlık Merkezi',
      actionSummary: `${activeStaff.fullName}, ${selected.caseNo} dosyasında taraflardan resmi ek kanıt talep etti.`,
      targetRef: selected.caseNo,
    });
    toast.info('Müşteri ve Taşıyıcıya resmi ek kanıt talebi iletildi.');
  };

  const handleAddEvidence = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !evidenceTitle.trim()) return;
    const item: DisputeEvidenceItem = {
      id: `ev-${Date.now().toString(36)}`,
      uploadedBy: 'yonetici',
      uploaderName: activeStaff.fullName,
      kind: evidenceKind,
      title: evidenceTitle.trim(),
      description: evidenceDesc.trim() || 'Yönetici tarafından dosyaya işlenen resmi kanıt kaydı.',
      fileCode: `KANIT-${selected.requestCode}-${Date.now().toString().slice(-3)}.pdf`,
      uploadedAt: new Date().toISOString(),
    };
    onUpdateState((prev) => ({
      ...prev,
      disputes: prev.disputes.map((d) =>
        d.id === selected.id
          ? {
              ...d,
              signedDeliverySlipAvailable:
                d.signedDeliverySlipAvailable || evidenceKind === 'teslim_fisi',
              evidences: [...d.evidences, item],
            }
          : d
      ),
    }));
    onRecordAudit({
      module: 'Uyuşmazlık Merkezi',
      actionSummary: `${activeStaff.fullName}, ${selected.caseNo} dosyasına "${item.title}" kanıtını ekledi.`,
      targetRef: item.fileCode,
    });
    setEvidenceTitle('');
    setEvidenceDesc('');
    toast.success('Kanıt belgesi uyuşmazlık dosyasına kaydedildi.');
  };

  // KARAR 1: İhaleyi İptal Et & Cayma Bedeli Uygula
  const handleDecisionCancelWithPenalty = async () => {
    if (!selected) return;
    if (!canResolveDisputes) {
      toast.error('İhale iptali ve cayma bedeli uygulama yetkiniz bulunmuyor.');
      return;
    }
    const rate = faultyParty === 'none' ? 0 : Math.max(0, Math.min(100, Number(penaltyRate) || 0));
    const penaltyAmt = Math.round((selected.agreedPrice * rate) / 100);
    const resolvedAt = new Date().toISOString();

    const updatedCase: DisputeCase = {
      ...selected,
      status: 'iptal_edildi',
      escrowFrozen: false,
      penaltyRatePercent: rate,
      appliedPenaltyAmount: penaltyAmt,
      faultyParty: faultyParty === 'none' ? null : faultyParty,
      resolutionNote: cancelReason.trim(),
      resolvedAt,
      messages: [
        ...selected.messages,
        {
          id: `dm-${Date.now().toString(36)}`,
          senderRole: 'yonetici',
          senderName: `${activeStaff.fullName} (Kesin Karar)`,
          content: `KARAR: İhale yönetici kararıyla iptal edildi. Cayma Bedeli: ${formatTrMoney(penaltyAmt)} (%${rate}). Sözleşmeye "YÖNETİCİ KARARIYLA İPTAL EDİLMİŞTİR" şerhi düşüldü.`,
          createdAt: resolvedAt,
        },
      ],
    };

    onUpdateState((prev) => ({
      ...prev,
      disputes: prev.disputes.map((d) => (d.id === selected.id ? updatedCase : d)),
      payouts: prev.payouts.filter((p) => p.requestCode !== selected.requestCode),
    }));

    onRecordAudit({
      module: 'Uyuşmazlık Merkezi',
      actionSummary: `${activeStaff.fullName}, ${selected.requestCode} (${selected.caseNo}) ihaleyi iptal etti; ${
        faultyParty === 'none'
          ? 'cezasız fesih uyguladı'
          : `${faultyParty === 'tasiyici' ? 'Taşıyıcı' : 'Müşteri'} aleyhine ${formatTrMoney(penaltyAmt)} (%${rate}) cayma bedeli uyguladı`
      }.`,
      targetRef: selected.caseNo,
    });

    const fileName = await downloadDisputeCancellationPdf({
      dispute: updatedCase,
      adminName: activeStaff.fullName,
      ipAddress: clientIp,
    });
    toast.success(`İhale iptal edildi ve "${fileName}" şerhli PDF olarak indirildi.`);
  };

  // KARAR 2: Sözleşme & Fiyat Revizyonu + Ek Protokol PDF
  const handleDecisionPriceRevision = async () => {
    if (!selected) return;
    if (!canResolveDisputes) {
      toast.error('Fiyat revizyonu ve ek protokol onay yetkiniz yok.');
      return;
    }
    const nextPrice = Number(revisedPriceInput);
    if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
      toast.error(`Lütfen geçerli bir revize tutar (${currencyTextCode}) girin.`);
      return;
    }
    const resolvedAt = new Date().toISOString();
    const updatedCase: DisputeCase = {
      ...selected,
      revisedPrice: nextPrice,
      escrowAmount: nextPrice,
      escrowFrozen: false,
      status: 'revize_edildi',
      resolutionNote: revisionReason.trim(),
      resolvedAt,
      messages: [
        ...selected.messages,
        {
          id: `dm-${Date.now().toString(36)}`,
          senderRole: 'yonetici',
          senderName: `${activeStaff.fullName} (Ek Protokol)`,
          content: `FİYAT REVİZYONU: Tutar ${formatTrMoney(selected.agreedPrice)} → ${formatTrMoney(nextPrice)} olarak güncellendi. Gerekçe: ${revisionReason.trim()}`,
          createdAt: resolvedAt,
        },
      ],
    };

    onUpdateState((prev) => ({
      ...prev,
      disputes: prev.disputes.map((d) => (d.id === selected.id ? updatedCase : d)),
      payouts: prev.payouts.map((p) => {
        if (p.requestCode !== selected.requestCode) return p;
        const comm = Math.round((nextPrice * p.commissionRate) / 100);
        const vat = Math.round((nextPrice * p.vatRate) / 100);
        const withh = Math.round(vat * 0.2);
        return {
          ...p,
          grossAmount: nextPrice,
          commissionAmount: comm,
          vatAmount: vat,
          withholdingAmount: withh,
          netPayable: nextPrice - comm,
          status: 'emanette_bekliyor',
          disputeCaseNo: null,
        };
      }),
    }));

    onRecordAudit({
      module: 'Uyuşmazlık Merkezi',
      actionSummary: `${activeStaff.fullName}, ${selected.requestCode} ihale tutarını ${formatTrMoney(selected.agreedPrice)} → ${formatTrMoney(nextPrice)} revize ederek Ek Protokol oluşturdu.`,
      targetRef: selected.caseNo,
    });

    const fileName = await downloadPriceRevisionProtocolPdf({
      dispute: updatedCase,
      reason: revisionReason.trim(),
      adminName: activeStaff.fullName,
      ipAddress: clientIp,
    });
    setRevisedPriceInput('');
    toast.success(`Sözleşme tutarı revize edildi ve "${fileName}" indirildi.`);
  };

  // KARAR 3: Taşıyıcı Devri (2. En İyi Teklife Aktarım)
  const handleDecisionBackupTransfer = () => {
    if (!selected || !selected.backupBid) return;
    if (!canResolveDisputes) {
      toast.error('Taşıyıcı devir yetkiniz bulunmuyor.');
      return;
    }
    const backup = selected.backupBid;
    const resolvedAt = new Date().toISOString();

    onUpdateState((prev) => ({
      ...prev,
      disputes: prev.disputes.map((d) =>
        d.id === selected.id
          ? {
              ...d,
              carrierName: backup.carrierName,
              carrierPlate: backup.plate,
              revisedPrice: backup.price,
              escrowAmount: backup.price,
              escrowFrozen: false,
              status: 'yedek_tasiyiciya_devredildi',
              resolutionNote: `Mevcut taşıyıcı yerine ihaledeki 2. en iyi teklifi veren ${backup.carrierName} (${backup.plate}) firmasına ${formatTrMoney(backup.price)} bedelle tek tıkla devredildi.`,
              resolvedAt,
              messages: [
                ...d.messages,
                {
                  id: `dm-${Date.now().toString(36)}`,
                  senderRole: 'yonetici',
                  senderName: `${activeStaff.fullName} (Taşıyıcı Devri)`,
                  content: `YEDEK TEKLİFE DEVİR: İlan baştan açılmadan 2. en iyi teklif sahibi ${backup.carrierName} (${backup.plate} · ${formatTrMoney(backup.price)}) yeni taşıyıcı olarak atandı.`,
                  createdAt: resolvedAt,
                },
              ],
            }
          : d
      ),
      payouts: prev.payouts.map((p) => {
        if (p.requestCode !== selected.requestCode) return p;
        const comm = Math.round((backup.price * p.commissionRate) / 100);
        const vat = Math.round((backup.price * p.vatRate) / 100);
        return {
          ...p,
          carrierName: backup.carrierName,
          grossAmount: backup.price,
          commissionAmount: comm,
          vatAmount: vat,
          withholdingAmount: Math.round(vat * 0.2),
          netPayable: backup.price - comm,
          status: 'emanette_bekliyor',
          disputeCaseNo: null,
        };
      }),
    }));

    onRecordAudit({
      module: 'Uyuşmazlık Merkezi',
      actionSummary: `${activeStaff.fullName}, ${selected.requestCode} seferini 2. en iyi teklif veren ${backup.carrierName} (${backup.plate}, ${formatTrMoney(backup.price)}) taşıyıcısına devretti.`,
      targetRef: selected.caseNo,
    });
    toast.success(`Sefer ${backup.carrierName} (${backup.plate}) taşıyıcısına başarıyla devredildi.`);
  };

  // KARAR 4: Manuel Teslimat Kapatma
  const handleDecisionManualClose = () => {
    if (!selected) return;
    if (!canResolveDisputes) {
      toast.error('Manuel teslimat kapatma yetkiniz bulunmuyor.');
      return;
    }
    const resolvedAt = new Date().toISOString();
    onUpdateState((prev) => ({
      ...prev,
      disputes: prev.disputes.map((d) =>
        d.id === selected.id
          ? {
              ...d,
              status: 'manuel_tamamlandi',
              escrowFrozen: false,
              resolutionNote: manualCloseNote.trim(),
              resolvedAt,
              messages: [
                ...d.messages,
                {
                  id: `dm-${Date.now().toString(36)}`,
                  senderRole: 'yonetici',
                  senderName: `${activeStaff.fullName} (Manuel Kapanış)`,
                  content: `MANUEL TESLİMAT ONAYI: İmzalı teslim tutanağı doğrultusunda sefer "Tamamlandı" olarak kapatıldı ve Escrow hak ediş kilidi kaldırıldı.`,
                  createdAt: resolvedAt,
                },
              ],
            }
          : d
      ),
      payouts: prev.payouts.map((p) =>
        p.requestCode === selected.requestCode
          ? { ...p, status: 'emanette_bekliyor', disputeCaseNo: null }
          : p
      ),
    }));

    onRecordAudit({
      module: 'Uyuşmazlık Merkezi',
      actionSummary: `${activeStaff.fullName}, ${selected.requestCode} (${selected.caseNo}) seferini imzalı teslim belgesine istinaden manuel "Tamamlandı" olarak kapattı ve Escrow kilidini açtı.`,
      targetRef: selected.caseNo,
    });
    toast.success('Sefer manuel olarak "Tamamlandı" durumuna alındı ve hak ediş kilidi açıldı.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">
            İhale İtiraz, Cayma ve Uyuşmazlık Çözüm Merkezi
          </h1>
          <p className="text-sm text-muted-foreground">
            İtiraz açıldığında emanet (Escrow) ödemesi otomatik dondurulur. Kanıt odasını inceleyip iptal/cayma bedeli, fiyat revizyonu, 2. teklife devir veya manuel teslimat kapatma kararı verin.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant={showNewForm ? 'outline' : 'destructive'}
          className="whitespace-nowrap shrink-0"
          onClick={() => setShowNewForm((p) => !p)}
        >
          <Plus className="h-4 w-4" />
          {showNewForm ? 'Formu Kapat' : 'Yeni İtiraz Aç & Escrow Dondur'}
        </Button>
      </div>

      {/* Yeni İtiraz Dosyası Açma Formu */}
      {showNewForm && (
        <Card className="border border-destructive/40 bg-destructive/5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2 text-destructive">
              <Lock className="h-4 w-4" />
              Yeni Uyuşmazlık Dosyası Oluştur (Otomatik Escrow Kilidi)
            </CardTitle>
            <CardDescription>
              Kaydedildiği anda ilgili ihalenin taşıyıcı ödemesi dondurulur ve dosya &quot;Uyuşmazlık İncelemesinde&quot; statüsüne alınır.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleOpenNewDispute} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="nd-req">Talep / İhale ID</Label>
                  <Input id="nd-req" value={newReqCode} onChange={(e) => setNewReqCode(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="nd-amt">İhale Tutarı ({currencyTextCode})</Label>
                  <Input id="nd-amt" type="number" value={newAmount} onChange={(e) => setNewAmount(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="nd-by">İtirazı Açan Taraf</Label>
                  <select
                    id="nd-by"
                    value={newOpenedBy}
                    onChange={(e) => setNewOpenedBy(e.target.value as 'musteri' | 'tasiyici')}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                  >
                    <option value="musteri">Müşteri (Yük Sahibi)</option>
                    <option value="tasiyici">Taşıyıcı / Sürücü</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="nd-cat">Uyuşmazlık Nedeni</Label>
                  <select
                    id="nd-cat"
                    value={newReason}
                    onChange={(e) => setNewReason(e.target.value as DisputeCase['reasonCategory'])}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                  >
                    <option value="hasar">Hasarlı / Eksik Teslimat</option>
                    <option value="gecikme">Termin Gecikmesi</option>
                    <option value="arac_arizasi">Araç Arızası / Tedarik Sorunu</option>
                    <option value="bekleme_demuraj">Bekleme (Demuraj) / Ek Ücret</option>
                    <option value="teslimat_onay_eksik">Teslimat Onayı Eksikliği</option>
                  </select>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="nd-title">Yük Başlığı</Label>
                  <Input id="nd-title" value={newLoadTitle} onChange={(e) => setNewLoadTitle(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="nd-route">Güzergâh</Label>
                  <Input id="nd-route" value={newRoute} onChange={(e) => setNewRoute(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="nd-cust">Müşteri</Label>
                  <Input id="nd-cust" value={newCustomer} onChange={(e) => setNewCustomer(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="nd-carr">Taşıyıcı &amp; Plaka</Label>
                  <div className="flex gap-2">
                    <Input id="nd-carr" value={newCarrier} onChange={(e) => setNewCarrier(e.target.value)} required />
                    <Input value={newPlate} onChange={(e) => setNewPlate(e.target.value)} className="w-28 font-mono" />
                  </div>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="nd-sum">İtiraz Özeti</Label>
                <Input
                  id="nd-sum"
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="Tarafların şikayet ve talep özetini girin..."
                  required
                />
              </div>
              <Button type="submit" size="sm" variant="destructive" className="whitespace-nowrap">
                <Lock className="h-4 w-4" />
                Dosyayı Aç ve Emanet Ödemeyi Dondur
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Sol Liste: İtiraz Dosyaları */}
        <Card className="lg:col-span-4 border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Uyuşmazlık Dosyaları ({state.disputes.length})
            </CardTitle>
            <CardDescription>İncelemek ve karar vermek için bir dosya seçin.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {state.disputes.map((d) => {
              const active = selected?.id === d.id;
              const meta = DISPUTE_STATUS_META[d.status];
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedId(d.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors space-y-1.5 ${
                    active ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-muted/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-foreground">{d.caseNo}</span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                      {formatTrMoney(d.revisedPrice ?? d.agreedPrice)}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-foreground line-clamp-1">{d.loadTitle}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {d.requestCode} · {d.route}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${meta.tone}`}>
                      {meta.label}
                    </span>
                    {d.escrowFrozen && (
                      <span className="inline-flex items-center gap-1 rounded bg-destructive px-1.5 py-0.5 text-[10px] font-semibold text-destructive-foreground">
                        <Lock className="h-2.5 w-2.5" /> Escrow Donduruldu
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Sağ Çalışma Alanı: Kanıt Odası & 4 Yönetici Kararı */}
        {selected ? (
          <div className="lg:col-span-8 space-y-5">
            {/* Dosya Özeti + Escrow Durumu */}
            <Card className="border border-border">
              <CardHeader className="pb-3 border-b border-border">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-mono font-bold text-foreground">{selected.caseNo}</span>
                      <span>· Talep: {selected.requestCode}</span>
                      <span>· Sefer: {selected.tripCode}</span>
                      <span>· Sözleşme: {selected.contractVersionAtSigning}</span>
                    </div>
                    <CardTitle className="text-lg">{selected.loadTitle}</CardTitle>
                    <CardDescription>
                      {selected.route} · Müşteri: <strong>{selected.customerName}</strong> · Taşıyıcı:{' '}
                      <strong>
                        {selected.carrierName} ({selected.carrierPlate})
                      </strong>
                    </CardDescription>
                  </div>
                  <div className="text-right space-y-1 shrink-0">
                    <div className="text-lg font-bold tabular-nums text-foreground">
                      {formatTrMoney(selected.revisedPrice ?? selected.agreedPrice)}
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
                        DISPUTE_STATUS_META[selected.status].tone
                      }`}
                    >
                      {selected.escrowFrozen && <Lock className="h-3 w-3" />}
                      {DISPUTE_STATUS_META[selected.status].label}
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-4 space-y-3 text-xs">
                <p className="rounded-lg border border-border bg-muted/30 p-3 text-foreground leading-relaxed">
                  <strong>İtiraz Özeti ({selected.openedBy === 'musteri' ? 'Müşteri' : 'Taşıyıcı'} Başvurusu):</strong>{' '}
                  {selected.summary}
                </p>

                {selected.resolutionNote && (
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                        Kesinleşmiş Yönetici Kararı ({formatTurkishDateTime(selected.resolvedAt)})
                      </div>
                      <p className="text-foreground">{selected.resolutionNote}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {selected.status === 'iptal_edildi' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs whitespace-nowrap"
                          onClick={() =>
                            downloadDisputeCancellationPdf({
                              dispute: selected,
                              adminName: activeStaff.fullName,
                              ipAddress: clientIp,
                            })
                          }
                        >
                          <Download className="h-3.5 w-3.5" />
                          İptal Şerhli PDF İndir
                        </Button>
                      )}
                      {selected.status === 'revize_edildi' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs whitespace-nowrap"
                          onClick={() =>
                            downloadPriceRevisionProtocolPdf({
                              dispute: selected,
                              reason: selected.resolutionNote || 'Sözleşme fiyat revizyonu',
                              adminName: activeStaff.fullName,
                              ipAddress: clientIp,
                            })
                          }
                        >
                          <Download className="h-3.5 w-3.5" />
                          Ek Protokol PDF İndir
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Kanıt ve Mesajlaşma Odası */}
            <div className="grid gap-5 md:grid-cols-2">
              <Card className="border border-border">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Paperclip className="h-4 w-4 text-primary" />
                      Kanıt Belgeleri ({selected.evidences.length})
                    </CardTitle>
                    {!isClosed && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!canEditDisputes}
                        className="h-7 text-[11px] whitespace-nowrap"
                        onClick={handleRequestAdditionalEvidence}
                      >
                        Ek Kanıt Talep Et
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {selected.evidences.length === 0 ? (
                      <p className="text-muted-foreground">Henüz kanıt dosyası yüklenmedi.</p>
                    ) : (
                      selected.evidences.map((ev) => (
                        <div key={ev.id} className="rounded-lg border border-border p-2.5 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">{ev.title}</span>
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px]">
                              {EVIDENCE_KIND_LABELS[ev.kind]}
                            </span>
                          </div>
                          <p className="text-muted-foreground">{ev.description}</p>
                          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                            <span className="font-mono">{ev.fileCode}</span>
                            <span>{ev.uploaderName}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleAddEvidence} className="space-y-2 border-t border-border pt-2.5">
                    <div className="grid gap-2 grid-cols-2">
                      <select
                        value={evidenceKind}
                        onChange={(e) => setEvidenceKind(e.target.value as DisputeEvidenceItem['kind'])}
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        {Object.entries(EVIDENCE_KIND_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <Input
                        value={evidenceTitle}
                        onChange={(e) => setEvidenceTitle(e.target.value)}
                        placeholder="Belge başlığı..."
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="flex gap-2">
                      <Input
                        value={evidenceDesc}
                        onChange={(e) => setEvidenceDesc(e.target.value)}
                        placeholder="Kanıt notu (kantar ağırlığı, teslim saati vb.)"
                        className="h-8 text-xs"
                      />
                      <Button type="submit" size="sm" variant="outline" className="h-8 text-xs whitespace-nowrap">
                        Ekle
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              <Card className="border border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-primary" />
                    Taraflar &amp; Yönetici Mesajlaşma Odası
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {selected.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-lg border p-2.5 space-y-1 ${
                          m.senderRole === 'yonetici'
                            ? 'border-primary/40 bg-primary/5'
                            : 'border-border bg-muted/20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{m.senderName}</span>
                          <span className="text-[10px] text-muted-foreground tabular-nums">
                            {formatTurkishDateTime(m.createdAt)}
                          </span>
                        </div>
                        <p className="text-foreground/90 leading-relaxed">{m.content}</p>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleSendAdminMessage} className="flex gap-2 border-t border-border pt-2.5">
                    <Input
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                      placeholder="Taraflara resmi yönetici mesajı yazın..."
                      className="h-8 text-xs"
                    />
                    <Button type="submit" size="sm" className="h-8 text-xs whitespace-nowrap">
                      <Send className="h-3.5 w-3.5" />
                      Gönder
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>

            {/* 4 YÖNETİCİ KARAR AKSİYONU */}
            <Card className="border border-border">
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-base flex items-center gap-2">
                  <Gavel className="h-4 w-4 text-primary" />
                  Yönetici Karar ve İcra Aksiyonları
                </CardTitle>
                <CardDescription>
                  Verilen karar anında Escrow havuzunu günceller, resmi Türkçe PDF belge üretir ve değiştirilemez güvenlik günlüğüne işlenir.
                </CardDescription>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {[
                    { key: 'cancel_penalty' as const, label: '1. İptal & Cayma Bedeli', icon: FileWarning },
                    { key: 'price_revision' as const, label: '2. Fiyat Revizyonu (Ek Protokol)', icon: RefreshCw },
                    { key: 'backup_transfer' as const, label: '3. 2. En İyi Teklife Devir', icon: ArrowRightLeft },
                    { key: 'manual_close' as const, label: '4. Manuel Teslimat Kapatma', icon: FileCheck2 },
                  ].map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setDecisionTab(t.key)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                        decisionTab === t.key
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted'
                      }`}
                    >
                      <t.icon className="h-3.5 w-3.5" />
                      {t.label}
                    </button>
                  ))}
                </div>
              </CardHeader>

              <CardContent className="pt-4">
                {decisionTab === 'cancel_penalty' && (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label htmlFor="fp-select">Kusurlu Taraf</Label>
                        <select
                          id="fp-select"
                          value={faultyParty}
                          onChange={(e) =>
                            setFaultyParty(e.target.value as 'tasiyici' | 'musteri' | 'none')
                          }
                          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                        >
                          <option value="tasiyici">Taşıyıcı Kusurlu (Taşıyıcıdan Kes)</option>
                          <option value="musteri">Müşteri Kusurlu (Müşteriden Kes)</option>
                          <option value="none">Karşılıklı / Cezasız İptal</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pen-rate">Cayma Bedeli Oranı (%)</Label>
                        <Input
                          id="pen-rate"
                          type="number"
                          min="0"
                          max="100"
                          disabled={faultyParty === 'none'}
                          value={faultyParty === 'none' ? '0' : penaltyRate}
                          onChange={(e) => setPenaltyRate(e.target.value)}
                        />
                      </div>
                      <div className="rounded-lg border border-border bg-muted/30 p-2.5 flex flex-col justify-center">
                        <span className="text-[11px] text-muted-foreground">Hesaplanan Cayma Bedeli</span>
                        <span className="text-base font-bold tabular-nums text-destructive">
                          {formatTrMoney(
                            faultyParty === 'none'
                              ? 0
                              : Math.round((selected.agreedPrice * (Number(penaltyRate) || 0)) / 100)
                          )}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="cancel-reason">Hukuki İptal Gerekçesi</Label>
                      <Input
                        id="cancel-reason"
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-destructive shrink-0" />
                        Sözleşme PDF&apos;ine &quot;YÖNETİCİ KARARIYLA İPTAL EDİLMİŞTİR&quot; şerhi düşülür.
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={!canResolveDisputes || Boolean(isClosed)}
                        className="whitespace-nowrap"
                        onClick={handleDecisionCancelWithPenalty}
                      >
                        <Scale className="h-4 w-4" />
                        İhaleyi İptal Et &amp; Şerhli PDF Üret
                      </Button>
                    </div>
                  </div>
                )}

                {decisionTab === 'price_revision' && (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor="rev-price">
                          Revize Edilen Yeni Sözleşme Tutarı (Mevcut: {formatTrMoney(selected.agreedPrice)})
                        </Label>
                        <Input
                          id="rev-price"
                          type="number"
                          min="1"
                          value={revisedPriceInput}
                          onChange={(e) => setRevisedPriceInput(e.target.value)}
                          placeholder={String(selected.agreedPrice + 2500)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="rev-reason">Revizyon Gerekçesi (Demuraj / Rota / Hamaliye)</Label>
                        <Input
                          id="rev-reason"
                          value={revisionReason}
                          onChange={(e) => setRevisionReason(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-muted-foreground">
                        Her iki tarafın onayı kayda geçirilir, Escrow hak edişi güncellenir ve Ek Protokol PDF indirilir.
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="hero"
                        disabled={!canResolveDisputes || Boolean(isClosed)}
                        className="whitespace-nowrap"
                        onClick={handleDecisionPriceRevision}
                      >
                        <Download className="h-4 w-4" />
                        Tutarı Revize Et &amp; Ek Protokol PDF İndir
                      </Button>
                    </div>
                  </div>
                )}

                {decisionTab === 'backup_transfer' && (
                  <div className="space-y-4">
                    {selected.backupBid ? (
                      <div className="rounded-xl border border-border bg-muted/25 p-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-primary">
                            İhaledeki 2. En İyi Teklif (Yedek Taşıyıcı)
                          </div>
                          <div className="text-sm font-bold text-foreground">
                            {selected.backupBid.carrierName} ·{' '}
                            <span className="font-mono">{selected.backupBid.plate}</span>
                          </div>
                          <div className="text-xs text-muted-foreground tabular-nums">
                            Teklif Tutarı: <strong className="text-foreground">{formatTrMoney(selected.backupBid.price)}</strong> ·
                            Üye Puanı: <strong className="text-foreground">{selected.backupBid.rating} / 5.0</strong>
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="hero"
                          disabled={!canResolveDisputes || Boolean(isClosed)}
                          className="whitespace-nowrap shrink-0"
                          onClick={handleDecisionBackupTransfer}
                        >
                          <ArrowRightLeft className="h-4 w-4" />
                          Tek Tıkla 2. Teklife Devret
                        </Button>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Bu ihale için kayıtlı yedek teklif bulunmuyor.
                      </p>
                    )}
                  </div>
                )}

                {decisionTab === 'manual_close' && (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-border bg-muted/25 p-3 text-xs flex items-center justify-between gap-2">
                      <span>
                        İmzalı Teslim Tesellüm Belgesi (İrsaliye) Durumu:{' '}
                        <strong
                          className={
                            selected.signedDeliverySlipAvailable
                              ? 'text-emerald-600'
                              : 'text-amber-600'
                          }
                        >
                          {selected.signedDeliverySlipAvailable
                            ? 'Sisteme Yüklenmiş ve Doğrulandı'
                            : 'Kanıt Odasına İrsaliye Yüklenmesi Önerilir'}
                        </strong>
                      </span>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="mc-note">Manuel Kapatma Tutanağı</Label>
                      <Input
                        id="mc-note"
                        value={manualCloseNote}
                        onChange={(e) => setManualCloseNote(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-muted-foreground">
                        Sefer &quot;Tamamlandı&quot; statüsüne alınır ve dondurulan Escrow ödemesi hak ediş kuyruğuna aktarılır.
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        disabled={!canResolveDisputes || Boolean(isClosed)}
                        className="whitespace-nowrap"
                        onClick={handleDecisionManualClose}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Seferi Manuel &quot;Tamamlandı&quot; Kapat
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        ) : null}
      </div>
    </div>
  );
}
