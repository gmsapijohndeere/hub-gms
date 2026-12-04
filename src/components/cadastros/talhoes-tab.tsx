import { useSuspenseQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fazendasQuery, talhoesQuery } from "@/lib/queries";

const ha = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

interface Props {
  fazenda: string;
  q: string;
  onChange: (next: { fazenda?: string; q?: string }) => void;
}

export function TalhoesTab({ fazenda, q, onChange }: Props) {
  const { data: talhoes } = useSuspenseQuery(talhoesQuery);
  const { data: fazendas } = useSuspenseQuery(fazendasQuery);
  const nome = new Map(fazendas.map((f) => [f.id, `${f.sigla} ${f.nome}`]));
  const rows = talhoes.filter(
    (t) => (!fazenda || t.fazendaId === fazenda) && t.codigo.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Select value={fazenda || "all"} onValueChange={(v) => onChange({ fazenda: v === "all" ? "" : v })}>
          <SelectTrigger className="sm:w-56" aria-label="Fazenda"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as fazendas</SelectItem>
            {fazendas.map((f) => (
              <SelectItem key={f.id} value={f.id}>{f.sigla} {f.nome}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input className="sm:w-64" placeholder="Buscar por código" value={q} onChange={(e) => onChange({ q: e.target.value })} />
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Fazenda</TableHead>
              <TableHead className="text-right">Área real (ha)</TableHead>
              <TableHead>Fonte da área</TableHead>
              <TableHead>Ativo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="font-medium">{t.codigo}</TableCell>
                <TableCell>{nome.get(t.fazendaId) ?? t.fazendaId}</TableCell>
                <TableCell className="text-right tabular-nums">{ha.format(t.areaRealHa)}</TableCell>
                <TableCell>{t.fonteArea}</TableCell>
                <TableCell>
                  {t.ativo ? <Badge>Sim</Badge> : <Badge variant="outline">Não</Badge>}
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Nenhum talhão encontrado.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">{rows.length} talhões · {ha.format(rows.reduce((s, t) => s + t.areaRealHa, 0))} ha</p>
    </div>
  );
}
