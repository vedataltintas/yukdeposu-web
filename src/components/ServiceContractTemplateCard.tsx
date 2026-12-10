import { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Eye,
  FileText,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Minus,
  Pencil,
  RotateCcw,
  Save,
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
  CONTRACT_VARIABLES,
  DEFAULT_SERVICE_CONTRACT_HTML,
  formatTurkishDateTime,
  sanitizeContractHtml,
  type ContractTemplateRecord,
} from '@/lib/service-contract';
import { useLanguage } from '@/hooks/useLanguage';

interface ServiceContractTemplateCardProps {
  template: ContractTemplateRecord;
  canEdit: boolean;
  saving?: boolean;
  onSaveTemplate: (next: { title: string; contentHtml: string }) => Promise<void> | void;
}

export function ServiceContractTemplateCard({
  template,
  canEdit,
  saving = false,
  onSaveTemplate,
}: ServiceContractTemplateCardProps) {
  const { t } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [showFullPreview, setShowFullPreview] = useState(false);
  const [editorMode, setEditorMode] = useState<'rich' | 'preview'>('rich');
  const [draftTitle, setDraftTitle] = useState(template.title);
  const [draftHtml, setDraftHtml] = useState(template.contentHtml);
  const editorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftTitle(template.title);
    setDraftHtml(template.contentHtml);
  }, [template.title, template.contentHtml]);

  useEffect(() => {
    if (editing && editorMode === 'rich' && editorRef.current) {
      const clean = sanitizeContractHtml(draftHtml);
      if (editorRef.current.innerHTML !== clean) {
        editorRef.current.innerHTML = clean;
      }
    }
  }, [editing, editorMode]);

  const syncFromEditor = () => {
    if (editorRef.current) {
      setDraftHtml(sanitizeContractHtml(editorRef.current.innerHTML));
    }
  };

  const applyCommand = (command: string, value?: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(command, false, value);
    syncFromEditor();
  };

  const insertToken = (token: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    const ok = document.execCommand('insertText', false, token);
    if (!ok) {
      editorRef.current.innerHTML += ` ${token}`;
    }
    syncFromEditor();
    toast.success(t(`${token} değişkeni metne eklendi.`, `Inserted variable ${token}.`));
  };

  const handleResetDefault = () => {
    const clean = sanitizeContractHtml(DEFAULT_SERVICE_CONTRACT_HTML);
    setDraftTitle(t('Lojistik ve Taşıma Hizmet Sözleşmesi', 'Logistics & Freight Service Contract'));
    setDraftHtml(clean);
    if (editorRef.current) {
      editorRef.current.innerHTML = clean;
    }
    toast.info(
      t(
        'Orijinal 12 maddelik PDF sözleşme şablonu yüklendi. Kaydetmek için "Şablonu Kaydet" butonuna basın.',
        'Default 12-clause PDF contract template loaded. Click "Save Template" to apply.'
      )
    );
  };

  const handleSave = async () => {
    const currentHtml = editorRef.current
      ? sanitizeContractHtml(editorRef.current.innerHTML)
      : sanitizeContractHtml(draftHtml);
    if (!currentHtml || currentHtml.length < 40) {
      toast.error(
        t(
          'Sözleşme şablonu çok kısa. Lütfen geçerli sözleşme hükümleri girin.',
          'Contract template is too short. Please enter valid contract terms.'
        )
      );
      return;
    }
    await onSaveTemplate({
      title: draftTitle.trim() || 'Lojistik ve Taşıma Hizmet Sözleşmesi',
      contentHtml: currentHtml,
    });
    setDraftHtml(currentHtml);
    setEditing(false);
    setEditorMode('rich');
  };

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">
              {t('Ana Sözleşme Şablonu', 'Master Contract Template')} ·{' '}
              {t('Sürüm', 'Version')} v{template.version} ·{' '}
              {t('Son güncelleme:', 'Last updated:')}{' '}
              <span className="tabular-nums">{formatTurkishDateTime(template.updatedAt)}</span>
            </div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileText className="h-5 w-5 text-primary shrink-0" />
              {t('Hizmet Sözleşmesi ve Kurallar', 'Service Contract & Rules')}
            </CardTitle>
            <CardDescription>
              {t(
                'Kabul edilen her ihalede müşteri, taşıyıcı, araç plakası ve yük detayları bu ana şablona otomatik olarak yerleştirilir.',
                'Customer, carrier, vehicle plate, and cargo details are automatically populated into this master template for every accepted offer.'
              )}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="whitespace-nowrap"
              onClick={() => setShowFullPreview((prev) => !prev)}
            >
              <Eye className="h-4 w-4" />
              {showFullPreview
                ? t('Önizlemeyi Daralt', 'Collapse Preview')
                : t('Tam Metni Gör', 'View Full Text')}
            </Button>
            {canEdit && !editing && (
              <Button
                type="button"
                size="sm"
                variant="hero"
                className="whitespace-nowrap"
                onClick={() => {
                  setEditing(true);
                  setEditorMode('rich');
                }}
              >
                <Pencil className="h-4 w-4" />
                {t('Sözleşme Hükümlerini Düzenle', 'Edit Contract Terms')}
              </Button>
            )}
            {canEdit && editing && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="whitespace-nowrap"
                onClick={() => {
                  setEditing(false);
                  setDraftTitle(template.title);
                  setDraftHtml(template.contentHtml);
                }}
              >
                <X className="h-4 w-4" />
                {t('Vazgeç', 'Cancel')}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {!editing ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {t('Aktif Şablon Başlığı:', 'Active Template Title:')}{' '}
                <strong className="text-foreground">{template.title}</strong> ·{' '}
                {t('Güncelleyen:', 'Updated by:')} {template.updatedByName}
              </span>
              <a
                href="/assets/aistudio/LOJ_ST_K_VE_TA_IMA_H_ZMET_S_ZLE_MES__818c5b60.pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary hover:underline whitespace-nowrap"
              >
                {t('Kaynak PDF Şablonunu Aç', 'Open Source PDF Template')}
              </a>
            </div>
            <div
              className={`rounded-xl border border-border bg-muted/20 p-5 overflow-y-auto transition-all ${
                showFullPreview ? 'max-h-[560px]' : 'max-h-[240px]'
              }`}
            >
              <SafeContractHtmlView html={template.contentHtml} />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-12 items-end">
              <div className="space-y-1.5 md:col-span-8">
                <Label htmlFor="contract-template-title">
                  {t('Sözleşme Şablon Başlığı', 'Contract Template Title')}
                </Label>
                <Input
                  id="contract-template-title"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder={t(
                    'Lojistik ve Taşıma Hizmet Sözleşmesi',
                    'Logistics & Freight Service Contract'
                  )}
                />
              </div>
              <div className="md:col-span-4 flex items-center justify-end gap-1 rounded-lg bg-muted p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setEditorMode('rich')}
                  className={`flex-1 rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors ${
                    editorMode === 'rich'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t('Zengin Metin Editörü', 'Rich Text Editor')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    syncFromEditor();
                    setEditorMode('preview');
                  }}
                  className={`flex-1 rounded-md px-3 py-1.5 font-medium whitespace-nowrap transition-colors ${
                    editorMode === 'preview'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t('Canlı Önizleme', 'Live Preview')}
                </button>
              </div>
            </div>

            {editorMode === 'rich' ? (
              <div className="space-y-3">
                {/* Zengin Metin Biçimlendirme Araç Çubuğu */}
                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs"
                    title="Kalın"
                    onClick={() => applyCommand('bold')}
                  >
                    <Bold className="h-3.5 w-3.5" /> Kalın
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs"
                    title="İtalik"
                    onClick={() => applyCommand('italic')}
                  >
                    <Italic className="h-3.5 w-3.5" /> İtalik
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs"
                    title="Altı Çizili"
                    onClick={() => applyCommand('underline')}
                  >
                    <Underline className="h-3.5 w-3.5" /> Altı Çizili
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs"
                    title="Madde Başlığı"
                    onClick={() => applyCommand('formatBlock', '<h2>')}
                  >
                    <Heading2 className="h-3.5 w-3.5" /> Madde Başlığı
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs"
                    title="Madde İşaretli Liste"
                    onClick={() => applyCommand('insertUnorderedList')}
                  >
                    <List className="h-3.5 w-3.5" /> Madde İşareti
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs"
                    title="Numaralı Liste"
                    onClick={() => applyCommand('insertOrderedList')}
                  >
                    <ListOrdered className="h-3.5 w-3.5" /> Numaralı Liste
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs"
                    title="Ayırıcı Çizgi"
                    onClick={() => applyCommand('insertHorizontalRule')}
                  >
                    <Minus className="h-3.5 w-3.5" /> Ayırıcı
                  </Button>
                </div>

                {/* Dinamik Değişken Ekleme Şeridi */}
                <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
                  <div className="text-xs font-medium text-foreground">
                    Dinamik Değişken Ekle (İhale kabul edildiğinde otomatik doldurulur):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CONTRACT_VARIABLES.map((v) => (
                      <button
                        key={v.key}
                        type="button"
                        onClick={() => insertToken(v.token)}
                        className="rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:border-primary hover:bg-primary/5 transition-colors cursor-pointer whitespace-nowrap"
                        title={v.token}
                      >
                        + {v.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Zengin Metin Düzenleme Alanı */}
                <div
                  ref={editorRef}
                  contentEditable
                  suppressContentEditableWarning
                  onInput={syncFromEditor}
                  onBlur={syncFromEditor}
                  aria-label="Sözleşme hükümleri zengin metin düzenleyici"
                  className="min-h-[380px] max-h-[540px] overflow-y-auto rounded-xl border border-input bg-background p-5 text-xs leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&_h1]:text-base [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:mt-4 [&_h2]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-2 [&_p]:mb-2"
                />
              </div>
            ) : (
              <div className="max-h-[520px] overflow-y-auto rounded-xl border border-border bg-muted/20 p-5">
                <SafeContractHtmlView html={draftHtml} />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="whitespace-nowrap"
                onClick={handleResetDefault}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t('Varsayılan PDF Metnine Sıfırla', 'Reset to Default Template')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="hero"
                disabled={saving}
                className="whitespace-nowrap"
                onClick={handleSave}
              >
                <Save className="h-4 w-4" />
                {saving
                  ? t('Kaydediliyor...', 'Saving...')
                  : t(
                      'Şablonu Kaydet (Yeni İhalelerde Geçerli Olsun)',
                      'Save Template (Apply to New Tenders)'
                    )}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
