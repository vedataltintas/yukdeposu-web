import { useMemo, useState } from 'react';
import { Download, Lock, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { ImmutableAuditEntry } from '@/lib/enterprise-admin-store';
import { formatTurkishDateTime } from '@/lib/service-contract';

export interface LiveRoleAuditRow {
  id: string;
  userName: string;
  changedByName: string;
  action: string;
  role: string;
  department: string | null;
  changedAt: string;
}

interface AdminAuditLogsProps {
  logs: ImmutableAuditEntry[];
  liveRoleAuditLogs?: LiveRoleAuditRow[];
}

export function AdminAuditLogs({ logs, liveRoleAuditLogs = [] }: AdminAuditLogsProps) {
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<string>('all');

  const modules = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => set.add(l.module));
    return Array.from(set);
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (moduleFilter !== 'all' && entry.module !== moduleFilter) return false;
      if (!q) return true;
      return (
        entry.actorName.toLowerCase().includes(q) ||
        entry.actorDepartment.toLowerCase().includes(q) ||
        entry.module.toLowerCase().includes(q) ||
        entry.actionSummary.toLowerCase().includes(q) ||
        entry.targetRef.toLowerCase().includes(q) ||
        entry.ipAddress.toLowerCase().includes(q)
      );
    });
  }, [logs, search, moduleFilter]);

  const handleExportCsv = () => {
    const headers = [
      'Tarih/Saat',
      'Personel',
      'Departman',
      'Modül',
      'İşlem Özeti',
      'Hedef Referans',
      'IP Adresi',
      'SHA-256 Bütünlük Kodu',
    ];
    const escapeCell = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map((l) =>
      [
        formatTurkishDateTime(l.timestamp),
        l.actorName,
        l.actorDepartment,
        l.module,
        l.actionSummary,
        l.targetRef,
        l.ipAddress,
        l.integrityHash,
      ]
        .map(escapeCell)
        .join(';')
    );
    const csv = '\uFEFF' + [headers.map(escapeCell).join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Degistirilemez_Guvenlik_Gunlugu_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Güvenlik günlüğü CSV olarak dışa aktarıldı.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">
            Değiştirilemez Güvenlik Günlüğü (Audit Logs)
          </h1>
          <p className="text-sm text-muted-foreground">
            Yönetici ve personellerin yaptığı tüm kritik işlemler tarih, saat, IP adresi ve SHA-256 bütünlük özetiyle salt-eklenir (append-only) olarak saklanır.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="whitespace-nowrap shrink-0"
          onClick={handleExportCsv}
        >
          <Download className="h-4 w-4" />
          CSV Raporu İndir ({filtered.length})
        </Button>
      </div>

      {/* Salt-Okunur Değiştirilemezlik Garantisi */}
      <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            <strong>Silinemez ve Düzenlenemez Kayıt Koruması Aktif:</strong> Güvenlik günlüğü kayıtları üzerinde silme veya değişiklik işlemi yazılım ve veritabanı güvenlik kuralları (Firestore <code className="font-mono">allow update, delete: if false</code>) tarafından kalıcı olarak engellenmiştir.
          </span>
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
          <ShieldCheck className="h-3.5 w-3.5" />
          SHA-256 Zincir Doğrulamalı
        </span>
      </div>

      {/* Arama ve Modül Filtresi */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Personel, departman, işlem özeti, talep no veya IP ara..."
            className="pl-9 text-sm"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          aria-label="Modüle göre filtrele"
          className="h-9 rounded-md border border-input bg-background px-3 text-xs"
        >
          <option value="all">Tüm Modüller ({logs.length})</option>
          {modules.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      {/* Ana Değiştirilemez Günlük Tablosu */}
      <Card className="border border-border">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Kurumsal İşlem Günlüğü ({filtered.length} Kayıt)
          </CardTitle>
          <CardDescription>
            En yeni işlemler üstte listelenir. Örnek format: &quot;Ahmet Yılmaz (Muhasebe) TLP-1033Z1 nolu ihalenin hak ediş ödemesini onayladı.&quot;
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2.5 pr-3">Tarih / Saat</th>
                <th className="py-2.5 pr-3">Personel &amp; Departman</th>
                <th className="py-2.5 pr-3">Modül</th>
                <th className="py-2.5 pr-3">İşlem Özeti</th>
                <th className="py-2.5 pr-3">IP &amp; Bütünlük Kodu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((entry) => (
                <tr key={entry.id} className="hover:bg-muted/25 align-top">
                  <td className="py-3 pr-3 whitespace-nowrap tabular-nums text-muted-foreground">
                    {formatTurkishDateTime(entry.timestamp)}
                  </td>
                  <td className="py-3 pr-3 whitespace-nowrap">
                    <div className="font-semibold text-foreground">{entry.actorName}</div>
                    <div className="text-[11px] text-muted-foreground">{entry.actorDepartment}</div>
                  </td>
                  <td className="py-3 pr-3 whitespace-nowrap">
                    <span className="rounded border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-foreground">
                      {entry.module}
                    </span>
                  </td>
                  <td className="py-3 pr-3 min-w-[280px]">
                    <div className="text-foreground leading-relaxed">{entry.actionSummary}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      Ref: {entry.targetRef}
                    </div>
                  </td>
                  <td className="py-3 pr-3 whitespace-nowrap font-mono text-[11px]">
                    <div className="text-foreground">{entry.ipAddress}</div>
                    <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                      #{entry.integrityHash}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-muted-foreground">
                    Arama kriterine uyan güvenlik günlüğü kaydı bulunamadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Canlı Firestore Rol & Yetki Değişiklik Günlüğü */}
      {liveRoleAuditLogs.length > 0 && (
        <Card className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">
              Canlı Veritabanı Kullanıcı Rol Değişiklik Kayıtları ({liveRoleAuditLogs.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border text-xs">
            {liveRoleAuditLogs.map((row) => (
              <div key={row.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-foreground">{row.userName}</span> → {row.role}
                  {row.department ? ` (${row.department})` : ''} · {row.action}
                </div>
                <div className="text-muted-foreground tabular-nums">
                  İşlemi yapan: {row.changedByName} · {formatTurkishDateTime(row.changedAt)}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
