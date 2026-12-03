import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { adminListRoleAudit } from "@/lib/admin.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/admin/denetim")({
  head: () => ({ meta: [{ title: "Rol Denetim Logu — Admin" }] }),
  component: AuditPage,
});

function AuditPage() {
  const fn = useServerFn(adminListRoleAudit);
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "role-audit"],
    queryFn: () => fn({}),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rol Değişiklik Geçmişi</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Yükleniyor...</p>
        ) : !data || data.length === 0 ? (
          <p className="text-sm text-muted-foreground">Henüz kayıt yok.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tarih</TableHead>
                <TableHead>Kullanıcı</TableHead>
                <TableHead>İşlem</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Değişikliği Yapan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((l: any) => (
                <TableRow key={l.id}>
                  <TableCell className="text-sm">
                    {new Date(l.changed_at).toLocaleString("tr-TR")}
                  </TableCell>
                  <TableCell>
                    {l.user_name ?? <span className="text-muted-foreground">—</span>}
                    <div className="text-xs text-muted-foreground">{l.user_id.slice(0, 8)}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={l.action === "granted" ? "default" : "destructive"}>
                      {l.action === "granted" ? "Verildi" : "İptal Edildi"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{l.role}</Badge>
                  </TableCell>
                  <TableCell>
                    {l.changed_by_name ?? (
                      <span className="text-muted-foreground italic">Sistem</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
