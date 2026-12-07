import { useState } from 'react';
import {
  CheckCircle2,
  Headphones,
  Package,
  Plus,
  Send,
  Settings2,
  Snowflake,
  Trash2,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  staffHasPermission,
  type CargoCategoryConfig,
  type EnterpriseAdminState,
  type StaffMember,
  type SupportTicket,
  type VehicleTypeConfig,
} from '@/lib/enterprise-admin-store';
import { formatTurkishDateTime } from '@/lib/service-contract';

interface AdminCmsTicketsProps {
  state: EnterpriseAdminState;
  activeStaff: StaffMember;
  onUpdateState: (updater: (prev: EnterpriseAdminState) => EnterpriseAdminState) => void;
  onRecordAudit: (entry: { module: string; actionSummary: string; targetRef: string }) => void;
}

export function AdminCmsTickets({
  state,
  activeStaff,
  onUpdateState,
  onRecordAudit,
}: AdminCmsTicketsProps) {
  const [subTab, setSubTab] = useState<'cms' | 'tickets'>('cms');

  // Araç Tipi Formu
  const [vtName, setVtName] = useState('');
  const [vtCap, setVtCap] = useState('');

  // Yük Kategorisi Formu
  const [ccName, setCcName] = useState('');
  const [ccColdChain, setCcColdChain] = useState(false);

  // Destek Biletleri
  const [ticketFilter, setTicketFilter] = useState<'all' | 'acik' | 'islemde' | 'cozuldu'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const canEditCms = staffHasPermission(activeStaff, 'cms', 'edit');
  const canDeleteCms = staffHasPermission(activeStaff, 'cms', 'delete');

  const toSlug = (val: string) =>
    val
      .toLowerCase()
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

  const handleAddVehicleType = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditCms) {
      toast.error('Araç tipi ekleme yetkiniz bulunmuyor.');
      return;
    }
    if (!vtName.trim()) return;
    const created: VehicleTypeConfig = {
      id: `vt-${Date.now().toString(36)}`,
      code: toSlug(vtName) || `arac_${Date.now().toString(36)}`,
      name: vtName.trim(),
      capacityRange: vtCap.trim() || '5.000 – 15.000 kg',
      active: true,
    };
    onUpdateState((prev) => ({
      ...prev,
      vehicleTypes: [...prev.vehicleTypes, created],
    }));
    onRecordAudit({
      module: 'CMS & Sistem Ayarları',
      actionSummary: `${activeStaff.fullName} yeni araç tipi ekledi: ${created.name} (${created.capacityRange}).`,
      targetRef: created.code,
    });
    setVtName('');
    setVtCap('');
    toast.success(`"${created.name}" araç tipi tanımlandı.`);
  };

  const handleAddCargoCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditCms) {
      toast.error('Yük kategorisi ekleme yetkiniz bulunmuyor.');
      return;
    }
    if (!ccName.trim()) return;
    const created: CargoCategoryConfig = {
      id: `cc-${Date.now().toString(36)}`,
      code: toSlug(ccName) || `yuk_${Date.now().toString(36)}`,
      name: ccName.trim(),
      requiresColdChain: ccColdChain,
      active: true,
    };
    onUpdateState((prev) => ({
      ...prev,
      cargoCategories: [...prev.cargoCategories, created],
    }));
    onRecordAudit({
      module: 'CMS & Sistem Ayarları',
      actionSummary: `${activeStaff.fullName} yeni yük kategorisi ekledi: ${created.name}.`,
      targetRef: created.code,
    });
    setCcName('');
    setCcColdChain(false);
    toast.success(`"${created.name}" yük kategorisi eklendi.`);
  };

  const handleRouteTicketDepartment = (ticket: SupportTicket, nextDeptKey: string) => {
    if (!canEditCms) {
      toast.error('Destek talebi yönlendirme yetkiniz yok.');
      return;
    }
    const deptName =
      state.departments.find((d) => d.key === nextDeptKey)?.name ?? nextDeptKey;
    onUpdateState((prev) => ({
      ...prev,
      tickets: prev.tickets.map((t) =>
        t.id === ticket.id
          ? {
              ...t,
              departmentKey: nextDeptKey,
              status: t.status === 'acik' ? 'islemde' : t.status,
            }
          : t
      ),
    }));
    onRecordAudit({
      module: 'Canlı Destek Merkezi',
      actionSummary: `${activeStaff.fullName}, ${ticket.ticketNo} destek talebini "${deptName}" birimine yönlendirdi.`,
      targetRef: ticket.ticketNo,
    });
    toast.success(`${ticket.ticketNo} talebi ${deptName} birimine yönlendirildi.`);
  };

  const handleReplyTicket = (ticket: SupportTicket) => {
    const text = (replyDrafts[ticket.id] ?? '').trim();
    if (!text) return;
    const deptName =
      state.departments.find((d) => d.key === activeStaff.departmentKey)?.name ?? 'Yönetim';
    onUpdateState((prev) => ({
      ...prev,
      tickets: prev.tickets.map((t) =>
        t.id === ticket.id
          ? {
              ...t,
              status: t.status === 'acik' ? 'islemde' : t.status,
              replies: [
                ...t.replies,
                {
                  id: `rep-${Date.now().toString(36)}`,
                  author: `${activeStaff.fullName} (${deptName})`,
                  text,
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : t
      ),
    }));
    setReplyDrafts((prev) => ({ ...prev, [ticket.id]: '' }));
    onRecordAudit({
      module: 'Canlı Destek Merkezi',
      actionSummary: `${activeStaff.fullName}, ${ticket.ticketNo} destek talebine yanıt gönderdi.`,
      targetRef: ticket.ticketNo,
    });
    toast.success('Yanıt üyeye iletildi.');
  };

  const handleResolveTicket = (ticket: SupportTicket) => {
    if (!canEditCms) return;
    onUpdateState((prev) => ({
      ...prev,
      tickets: prev.tickets.map((t) =>
        t.id === ticket.id ? { ...t, status: 'cozuldu' } : t
      ),
    }));
    onRecordAudit({
      module: 'Canlı Destek Merkezi',
      actionSummary: `${activeStaff.fullName}, ${ticket.ticketNo} destek talebini "Çözüldü" olarak kapattı.`,
      targetRef: ticket.ticketNo,
    });
    toast.success(`${ticket.ticketNo} destek talebi kapatıldı.`);
  };

  const visibleTickets = state.tickets.filter(
    (t) => ticketFilter === 'all' || t.status === ticketFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">
            Sistem Ayarları (CMS) ve Canlı Destek Merkezi
          </h1>
          <p className="text-sm text-muted-foreground">
            Platformdaki araç tiplerini ve yük kategorilerini dinamik olarak yönetin, kullanıcı destek biletlerini (Ticket) ilgili departmanlara yönlendirip yanıtlayın.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-muted p-1 text-xs">
          <button
            type="button"
            onClick={() => setSubTab('cms')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium whitespace-nowrap ${
              subTab === 'cms' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            Araç Tipleri &amp; Yük Kategorileri
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tickets')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium whitespace-nowrap ${
              subTab === 'tickets' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground'
            }`}
          >
            <Headphones className="h-3.5 w-3.5" />
            Canlı Destek &amp; Ticket ({state.tickets.filter((t) => t.status !== 'cozuldu').length})
          </button>
        </div>
      </div>

      {subTab === 'cms' ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Araç Tipleri Yönetimi */}
          <Card className="border border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Truck className="h-4 w-4 text-primary" />
                Dinamik Araç Tipleri ({state.vehicleTypes.length})
              </CardTitle>
              <CardDescription>
                Tır, Kırkayak, Kamyon, Kamyonet ve Frigorifik gibi ilan seçeneklerini yönetin.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddVehicleType} className="grid gap-2 sm:grid-cols-12 items-end">
                <div className="sm:col-span-5 space-y-1">
                  <Label htmlFor="vt-name" className="text-xs">Araç Tipi Adı</Label>
                  <Input
                    id="vt-name"
                    value={vtName}
                    onChange={(e) => setVtName(e.target.value)}
                    placeholder="Örn: Lowbed / Mega Tır"
                    className="h-8 text-xs"
                    required
                  />
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <Label htmlFor="vt-cap" className="text-xs">Kapasite Aralığı</Label>
                  <Input
                    id="vt-cap"
                    value={vtCap}
                    onChange={(e) => setVtCap(e.target.value)}
                    placeholder="25.000 – 45.000 kg"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <Button type="submit" size="sm" disabled={!canEditCms} className="w-full h-8 text-xs whitespace-nowrap">
                    <Plus className="h-3.5 w-3.5" /> Ekle
                  </Button>
                </div>
              </form>

              <div className="divide-y divide-border text-xs">
                {state.vehicleTypes.map((vt) => (
                  <div key={vt.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-foreground">{vt.name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        Kod: <span className="font-mono">{vt.code}</span> · {vt.capacityRange}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant={vt.active ? 'outline' : 'ghost'}
                        disabled={!canEditCms}
                        className="h-7 text-[11px]"
                        onClick={() =>
                          onUpdateState((prev) => ({
                            ...prev,
                            vehicleTypes: prev.vehicleTypes.map((x) =>
                              x.id === vt.id ? { ...x, active: !x.active } : x
                            ),
                          }))
                        }
                      >
                        {vt.active ? 'Aktif' : 'Pasif'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={!canDeleteCms}
                        className="h-7 px-2 text-destructive"
                        onClick={() => {
                          onUpdateState((prev) => ({
                            ...prev,
                            vehicleTypes: prev.vehicleTypes.filter((x) => x.id !== vt.id),
                          }));
                          onRecordAudit({
                            module: 'CMS & Sistem Ayarları',
                            actionSummary: `${activeStaff.fullName}, "${vt.name}" araç tipini sistem tanımlarından sildi.`,
                            targetRef: vt.code,
                          });
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Yük Kategorileri Yönetimi */}
          <Card className="border border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Package className="h-4 w-4 text-primary" />
                Dinamik Yük Kategorileri ({state.cargoCategories.length})
              </CardTitle>
              <CardDescription>
                Komple, Parsiyel, Soğuk Zincir, Ağır Nakliyat ve ADR kategorilerini düzenleyin.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddCargoCategory} className="space-y-2">
                <div className="flex gap-2">
                  <Input
                    value={ccName}
                    onChange={(e) => setCcName(e.target.value)}
                    placeholder="Örn: Tekstil / Askılı Taşımacılık"
                    className="h-8 text-xs"
                    required
                  />
                  <Button type="submit" size="sm" disabled={!canEditCms} className="h-8 text-xs whitespace-nowrap">
                    <Plus className="h-3.5 w-3.5" /> Kategori Ekle
                  </Button>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={ccColdChain}
                    onChange={(e) => setCcColdChain(e.target.checked)}
                  />
                  Soğuk zincir / ısı takip zorunluluğu içerir
                </label>
              </form>

              <div className="divide-y divide-border text-xs">
                {state.cargoCategories.map((cc) => (
                  <div key={cc.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-foreground flex items-center gap-1.5">
                        {cc.name}
                        {cc.requiresColdChain && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-400">
                            <Snowflake className="h-2.5 w-2.5" /> Soğuk Zincir
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-muted-foreground">{cc.code}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant={cc.active ? 'outline' : 'ghost'}
                        disabled={!canEditCms}
                        className="h-7 text-[11px]"
                        onClick={() =>
                          onUpdateState((prev) => ({
                            ...prev,
                            cargoCategories: prev.cargoCategories.map((x) =>
                              x.id === cc.id ? { ...x, active: !x.active } : x
                            ),
                          }))
                        }
                      >
                        {cc.active ? 'Aktif' : 'Pasif'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={!canDeleteCms}
                        className="h-7 px-2 text-destructive"
                        onClick={() => {
                          onUpdateState((prev) => ({
                            ...prev,
                            cargoCategories: prev.cargoCategories.filter((x) => x.id !== cc.id),
                          }));
                          onRecordAudit({
                            module: 'CMS & Sistem Ayarları',
                            actionSummary: `${activeStaff.fullName}, "${cc.name}" yük kategorisini sildi.`,
                            targetRef: cc.code,
                          });
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-muted p-1 text-xs">
              {[
                { key: 'all' as const, label: 'Tümü' },
                { key: 'acik' as const, label: 'Açık' },
                { key: 'islemde' as const, label: 'İşlemde' },
                { key: 'cozuldu' as const, label: 'Çözüldü' },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setTicketFilter(f.key)}
                  className={`rounded-md px-3 py-1 font-medium whitespace-nowrap ${
                    ticketFilter === f.key
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {visibleTickets.map((ticket) => (
            <Card key={ticket.id} className="border border-border">
              <CardHeader className="pb-3 border-b border-border">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-primary">{ticket.ticketNo}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          ticket.priority === 'acil'
                            ? 'bg-destructive/10 text-destructive'
                            : ticket.priority === 'yuksek'
                            ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        Öncelik: {ticket.priority.toUpperCase()}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          ticket.status === 'cozuldu'
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                            : 'bg-blue-500/10 text-blue-700 dark:text-blue-400'
                        }`}
                      >
                        {ticket.status === 'acik'
                          ? 'Açık'
                          : ticket.status === 'islemde'
                          ? 'İşlemde'
                          : 'Çözüldü'}
                      </span>
                    </div>
                    <CardTitle className="text-base">{ticket.subject}</CardTitle>
                    <CardDescription className="text-xs">
                      {ticket.requesterName} ({ticket.requesterRole}) ·{' '}
                      <span className="tabular-nums">{formatTurkishDateTime(ticket.createdAt)}</span>
                    </CardDescription>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={ticket.departmentKey}
                      disabled={!canEditCms}
                      onChange={(e) => handleRouteTicketDepartment(ticket, e.target.value)}
                      aria-label="İlgili departmana yönlendir"
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      {state.departments.map((d) => (
                        <option key={d.key} value={d.key}>
                          Birim: {d.name}
                        </option>
                      ))}
                    </select>
                    {ticket.status !== 'cozuldu' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!canEditCms}
                        className="h-8 text-xs whitespace-nowrap"
                        onClick={() => handleResolveTicket(ticket)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Çözüldü Kapat
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-3 space-y-3 text-xs">
                <p className="rounded-lg border border-border bg-muted/25 p-3 text-foreground">
                  {ticket.message}
                </p>
                {ticket.replies.length > 0 && (
                  <div className="space-y-2 pl-3 border-l-2 border-primary/40">
                    {ticket.replies.map((r) => (
                      <div key={r.id} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{r.author}</span>
                          <span className="text-[10px] text-muted-foreground tabular-nums">
                            {formatTurkishDateTime(r.createdAt)}
                          </span>
                        </div>
                        <p className="text-muted-foreground">{r.text}</p>
                      </div>
                    ))}
                  </div>
                )}
                {ticket.status !== 'cozuldu' && (
                  <div className="flex gap-2">
                    <Input
                      value={replyDrafts[ticket.id] ?? ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                      }
                      placeholder="Destek yanıtınızı yazın..."
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={!canEditCms}
                      className="h-8 text-xs whitespace-nowrap"
                      onClick={() => handleReplyTicket(ticket)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Yanıtla
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
