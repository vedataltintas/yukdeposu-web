import { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Eye,
  FileText,
  Heading2,
  History,
  Italic,
  List,
  ListOrdered,
  Minus,
  Pencil,
  Save,
  ShieldCheck,
  Underline,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SafeContractHtmlView } from '@/components/SafeContractHtmlView';
import {
  LEGAL_SHORTCODES,
  bumpMinorVersion,
  sanitizeLegalHtmlForSave,
  staffHasPermission,
  type EnterpriseAdminState,
  type LegalDocType,
  type LegalTemplateVersion,
  type StaffMember,
} from '@/lib/enterprise-admin-store';
import { formatTurkishDateTime } from '@/lib/service-contract';

interface AdminLegalTemplatesProps {
  state: EnterpriseAdminState;
  activeStaff: StaffMember;
  onUpdateState: (updater: (prev: EnterpriseAdminState) => EnterpriseAdminState) => void;
  onRecordAudit: (entry: { module: string; actionSummary: string; targetRef: string }) => void;
  onSyncPrimaryContractTemplate?: (next: { title: string; contentHtml: string }) => Promise<void> | void;
}

export function AdminLegalTemplates({
  state,
  activeStaff,
  onUpdateState,
  onRecordAudit,
  onSyncPrimaryContractTemplate,
}: AdminLegalTemplatesProps) {
  const [selectedDocType, setSelectedDocType] = useState<LegalDocType>('hizmet_sozlesmesi');
  const [editing, setEditing] = useState(false);
  const [editorMode, setEditorMode] = useState<'rich' | 'preview'>('rich');
  const [inspectVersion, setInspectVersion] = useState<LegalTemplateVersion | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftHtml, setDraftHtml] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [saving, setSaving] = useState(false);
  const editorRef = useRef<HTMLDivElement | null>(null);

  const canEditLegal = staffHasPermission(activeStaff, 'legal', 'edit');

  const selectedDoc =
    state.legalDocuments.find((d) => d.docType === selectedDocType) ?? state.legalDocuments[0];
  const latestVersion = selectedDoc.versions[0];

  useEffect(() => {
    setEditing(false);
    setInspectVersion(null);
    setDraftTitle(latestVersion.title);
    setDraftHtml(latestVersion.contentHtml);
    setChangeNote('');
  }, [selectedDocType, latestVersion.version]);

  useEffect(() => {
    if (editing && editorMode === 'rich' && editorRef.current) {
      const clean = sanitizeLegalHtmlForSave(draftHtml);
      if (editorRef.current.innerHTML !== clean) {
        editorRef.current.innerHTML = clean;
      }
    }
  }, [editing, editorMode]);

  const syncFromEditor = () => {
    if (editorRef.current) {
      setDraftHtml(sanitizeLegalHtmlForSave(editorRef.current.innerHTML));
    }
  };

  const applyCommand = (command: string, value?: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(command, false, value);
    syncFromEditor();
  };

  const insertShortcode = (token: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    const ok = document.execCommand('insertText', false, token);
    if (!ok) {
      editorRef.current.innerHTML += ` ${token}`;
    }
    syncFromEditor();
    toast.success(`${token} akıllı değişkeni metne eklendi.`);
  };

  const handlePublishNewVersion = async () => {
    if (!canEditLegal) {
      toast.error('Sözleşme ve yasal metinleri güncelleme yetkiniz bulunmuyor.');
      return;
    }
    const cleanHtml = editorRef.current
      ? sanitizeLegalHtmlForSave(editorRef.current.innerHTML)
      : sanitizeLegalHtmlForSave(draftHtml);

    if (!cleanHtml || cleanHtml.length < 30) {
      toast.error('Lütfen geçerli sözleşme metni girin.');
      return;
    }
    const note = changeNote.trim() || 'Sözleşme hükümleri ve yasal maddeler güncellendi.';
    const nextVersion = bumpMinorVersion(selectedDoc.currentVersion);
    const nextRecord: LegalTemplateVersion = {
      version: nextVersion,
      title: draftTitle.trim() || latestVersion.title,
      contentHtml: cleanHtml,
      changeNote: note,
      updatedBy: activeStaff.fullName,
      updatedAt: new Date().toISOString(),
      signedTenderCount: 0,
    };

    setSaving(true);
    try {
      if (selectedDoc.docType === 'hizmet_sozlesmesi' && onSyncPrimaryContractTemplate) {
        await onSyncPrimaryContractTemplate({
          title: nextRecord.title,
          contentHtml: nextRecord.contentHtml,
        });
      }

      onUpdateState((prev) => ({
        ...prev,
        legalDocuments: prev.legalDocuments.map((doc) =>
          doc.docType === selectedDoc.docType
            ? {
                ...doc,
                currentVersion: nextVersion,
                versions: [nextRecord, ...doc.versions],
              }
            : doc
        ),
      }));

      onRecordAudit({
        module: 'Sözleşme & Yasal Metinler',
        actionSummary: `${activeStaff.fullName}, "${selectedDoc.label}" şablonunu ${nextVersion} sürümüne yükseltti. (${note})`,
        targetRef: `${selectedDoc.docType}@${nextVersion}`,
      });

      setEditing(false);
      setChangeNote('');
      toast.success(
        `"${selectedDoc.label}" yeni sürüm (${nextVersion}) olarak yayınlandı. Eski ihaleler önceki sürüme bağlı kalmaya devam eder.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sürüm kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const previewTarget = inspectVersion ?? latestVersion;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">
            Gelişmiş Sözleşme ve Yasal Metin Yönetimi
          </h1>
          <p className="text-sm text-muted-foreground">
            Tüm yasal metin şablonlarını zengin metin editörü ve akıllı değişkenlerle yönetin. Her güncelleme yeni bir sürüm (v1.1, v1.2...) oluşturarak geçmiş ihalelerin hukuki geçerliliğini korur.
          </p>
        </div>
        {selectedDoc.docType === 'hizmet_sozlesmesi' && (
          <a
            href="/assets/aistudio/LOJ_ST_K_VE_TA_IMA_H_ZMET_S_ZLE_MES__818c5b60.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
          >
            Orijinal 12 Maddelik Kaynak PDF&apos;i Aç
          </a>
        )}
      </div>

      {/* 5 Yasal Şablon Seçici */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {state.legalDocuments.map((doc) => {
          const active = doc.docType === selectedDoc.docType;
          return (
            <button
              key={doc.docType}
              type="button"
              onClick={() => setSelectedDocType(doc.docType)}
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                active
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-card hover:border-primary/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <FileText className={`h-4 w-4 shrink-0 ${active ? 'text-primary' : 'text-muted-foreground'}`} />
                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                  {doc.currentVersion}
                </span>
              </div>
              <div className="mt-2 text-xs font-semibold text-foreground">{doc.label}</div>
              <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {doc.versions.length} kayıtlı sürüm
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Ana Editör / Önizleme Alanı */}
        <Card className="lg:col-span-8 border border-border">
          <CardHeader className="pb-3 border-b border-border">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">
                  {selectedDoc.label} · Aktif Sürüm:{' '}
                  <strong className="font-mono text-foreground">{selectedDoc.currentVersion}</strong>
                  {inspectVersion && inspectVersion.version !== selectedDoc.currentVersion && (
                    <span className="ml-2 text-amber-600 font-medium">
                      (Arşiv Sürümü İnceleniyor: {inspectVersion.version})
                    </span>
                  )}
                </div>
                <CardTitle className="text-base">{previewTarget.title}</CardTitle>
                <CardDescription>{selectedDoc.description}</CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!editing ? (
                  <>
                    {inspectVersion && inspectVersion.version !== selectedDoc.currentVersion && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="whitespace-nowrap"
                        onClick={() => setInspectVersion(null)}
                      >
                        Güncel Sürüme Dön
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="hero"
                      disabled={!canEditLegal}
                      className="whitespace-nowrap"
                      onClick={() => {
                        setInspectVersion(null);
                        setDraftTitle(latestVersion.title);
                        setDraftHtml(latestVersion.contentHtml);
                        setEditing(true);
                        setEditorMode('rich');
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Yeni Sürüm Düzenle ({bumpMinorVersion(selectedDoc.currentVersion)})
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="whitespace-nowrap"
                    onClick={() => setEditing(false)}
                  >
                    <X className="h-3.5 w-3.5" />
                    Vazgeç
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-4 space-y-4">
            {!editing ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground rounded-lg border border-border bg-muted/30 px-3 py-2">
                  <span>
                    Güncelleyen: <strong className="text-foreground">{previewTarget.updatedBy}</strong> ·{' '}
                    <span className="tabular-nums">{formatTurkishDateTime(previewTarget.updatedAt)}</span>
                  </span>
                  <span className="tabular-nums">
                    Bu sürümle imzalanan ihale: <strong className="text-foreground">{previewTarget.signedTenderCount}</strong>
                  </span>
                </div>
                <div className="max-h-[540px] overflow-y-auto rounded-xl border border-border bg-muted/15 p-5">
                  <SafeContractHtmlView html={previewTarget.contentHtml} />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-3 md:grid-cols-12 items-end">
                  <div className="space-y-1 md:col-span-7">
                    <Label htmlFor="legal-doc-title">Belge Başlığı</Label>
                    <Input
                      id="legal-doc-title"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                    />
                  </div>
                  <div className="md:col-span-5 flex items-center gap-1 rounded-lg bg-muted p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setEditorMode('rich')}
                      className={`flex-1 rounded-md px-3 py-1.5 font-medium whitespace-nowrap ${
                        editorMode === 'rich'
                          ? 'bg-card text-foreground shadow-xs'
                          : 'text-muted-foreground'
                      }`}
                    >
                      Zengin Metin Editörü
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        syncFromEditor();
                        setEditorMode('preview');
                      }}
                      className={`flex-1 rounded-md px-3 py-1.5 font-medium whitespace-nowrap ${
                        editorMode === 'preview'
                          ? 'bg-card text-foreground shadow-xs'
                          : 'text-muted-foreground'
                      }`}
                    >
                      Canlı Önizleme
                    </button>
                  </div>
                </div>

                {editorMode === 'rich' ? (
                  <div className="space-y-3">
                    {/* Biçimlendirme Araç Çubuğu */}
                    <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1.5">
                      <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => applyCommand('bold')}>
                        <Bold className="h-3.5 w-3.5" /> Kalın
                      </Button>
                      <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => applyCommand('italic')}>
                        <Italic className="h-3.5 w-3.5" /> İtalik
                      </Button>
                      <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => applyCommand('underline')}>
                        <Underline className="h-3.5 w-3.5" /> Altı Çizili
                      </Button>
                      <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => applyCommand('formatBlock', '<h2>')}>
                        <Heading2 className="h-3.5 w-3.5" /> Madde Başlığı
                      </Button>
                      <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => applyCommand('insertUnorderedList')}>
                        <List className="h-3.5 w-3.5" /> Liste
                      </Button>
                      <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => applyCommand('insertOrderedList')}>
                        <ListOrdered className="h-3.5 w-3.5" /> Numaralı
                      </Button>
                      <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => applyCommand('insertHorizontalRule')}>
                        <Minus className="h-3.5 w-3.5" /> Ayırıcı
                      </Button>
                    </div>

                    {/* Akıllı Değişkenler (Shortcodes) */}
                    <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
                      <div className="text-xs font-semibold text-foreground">
                        Akıllı Değişkenler (Tek Tıkla Ekle — İhalede Otomatik Doldurulur):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {LEGAL_SHORTCODES.map((sc) => (
                          <button
                            key={sc.token}
                            type="button"
                            onClick={() => insertShortcode(sc.token)}
                            title={sc.token}
                            className="rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:border-primary hover:bg-primary/5 transition-colors whitespace-nowrap"
                          >
                            + {sc.label} <span className="font-mono text-[10px] text-muted-foreground">{sc.token}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div
                      ref={editorRef}
                      contentEditable
                      suppressContentEditableWarning
                      onInput={syncFromEditor}
                      onBlur={syncFromEditor}
                      aria-label="Yasal metin zengin düzenleyici"
                      className="min-h-[340px] max-h-[480px] overflow-y-auto rounded-xl border border-input bg-background p-4 text-xs leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&_h1]:text-base [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:mt-4 [&_h2]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-2 [&_p]:mb-2"
                    />
                  </div>
                ) : (
                  <div className="max-h-[480px] overflow-y-auto rounded-xl border border-border bg-muted/20 p-5">
                    <SafeContractHtmlView html={draftHtml} />
                  </div>
                )}

                <div className="space-y-3 border-t border-border pt-3">
                  <div className="space-y-1">
                    <Label htmlFor="legal-change-note">Sürüm Değişiklik Notu (Versiyon Geçmişinde Görünür)</Label>
                    <Input
                      id="legal-change-note"
                      value={changeNote}
                      onChange={(e) => setChangeNote(e.target.value)}
                      placeholder="Örn: Cayma bedeli ve K1 yetki belgesi ibraz süresi güncellendi."
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground">
                      Yeni yayınlanacak sürüm:{' '}
                      <strong className="font-mono text-foreground">
                        {bumpMinorVersion(selectedDoc.currentVersion)}
                      </strong>
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="hero"
                      disabled={saving || !canEditLegal}
                      className="whitespace-nowrap"
                      onClick={handlePublishNewVersion}
                    >
                      <Save className="h-4 w-4" />
                      {saving
                        ? 'Yayınlanıyor...'
                        : `Yeni Sürüm Olarak Yayınla (${bumpMinorVersion(selectedDoc.currentVersion)})`}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Versiyon Kontrol Geçmişi */}
        <Card className="lg:col-span-4 border border-border">
          <CardHeader className="pb-3 border-b border-border">
            <CardTitle className="text-base flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              Versiyon Kontrolü &amp; Arşiv
            </CardTitle>
            <CardDescription>
              Sözleşme güncellense dahi geçmiş tarihli ihaleler imzalandıkları sürümle saklanır ve değiştirilemez.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-3 space-y-2.5">
            {selectedDoc.versions.map((ver, idx) => {
              const isCurrent = idx === 0;
              const isInspecting = previewTarget.version === ver.version;
              return (
                <div
                  key={`${selectedDoc.docType}-${ver.version}`}
                  className={`rounded-lg border p-3 space-y-1.5 ${
                    isInspecting ? 'border-primary bg-primary/5' : 'border-border bg-card'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-foreground">{ver.version}</span>
                      {isCurrent && (
                        <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Yürürlükte
                        </span>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs whitespace-nowrap"
                      onClick={() => {
                        setEditing(false);
                        setInspectVersion(ver);
                      }}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      İncele
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{ver.changeNote}</p>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border">
                    <span>{ver.updatedBy}</span>
                    <span className="tabular-nums">{formatTurkishDateTime(ver.updatedAt)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span className="tabular-nums">
                      <strong>{ver.signedTenderCount}</strong> tamamlanan ihale bu sürüme bağlı
                    </span>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
