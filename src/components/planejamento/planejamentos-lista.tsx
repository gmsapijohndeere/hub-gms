import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, SelectField } from "@/components/planejamento/field";
import { atualizarPlanejamento, listPlanejamentos, type PlanRow } from "@/lib/planejamentos";
import type { Produto, Safra, Variedade } from "@/lib/types";

const STATUS: Record<string, string> = { PLANEJADO: "Planejado", CONFIRMADO: "Confirmado", CANCELADO: "Cancelado", REVISAR: "Revisar", CONCLUIDO: "Concluído" };
const fmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

interface Props { safras: Safra[]; variedades: Variedade[]; produtos: Produto[] }

export function PlanejamentosLista({ safras, variedades, produtos }: Props) {
  const qc = useQueryClient();
  const [safra, setSafra] = useState(safras[0]?.id ?? "");
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState("");
  const [edit, setEdit] = useState<PlanRow | null>(null);
  const q = useQuery({ queryKey: ["planejamentos", safra], queryFn: () => listPlanejamentos(safra), enabled: !!safra });
  const lista = (q.data ?? []).filter((r) =>
    (!tipo || r.tipo === tipo) &&
    (!busca || `${r.talhao} ${r.fazenda} ${r.variedade} ${r.produto} ${r.cultura}`.toLowerCase().includes(busca.toLowerCase())));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-3">
        <SelectField label="Safra" value={safra} onChange={setSafra} options={safras.map((s) => ({ value: s.id, label: s.nome }))} />
        <SelectField label="Tipo" value={tipo} onChange={(v) => setTipo(v === "todos" ? "" : v)}
          options={[{ value: "todos", label: "Todos" }, { value: "PLANTIO", label: "Plantio" }, { value: "APLICACAO", label: "Aplicação" }]} />
        <Field label="Buscar" htmlFor="busca-plan"><Input id="busca-plan" placeholder="Talhão, variedade, produto…" value={busca} onChange={(e) => setBusca(e.target.value)} /></Field>
      </div>
      {q.error && <p className="text-destructive">Erro: {(q.error as Error).message}</p>}
      {q.isLoading && <p className="text-muted-foreground">Carregando…</p>}
      <p className="text-sm text-muted-foreground">{lista.length} planejamentos</p>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}>
            <tr>{["Fazenda", "Talhão", "Tipo", "Cultura", "Variedade / Produto", "Pop. / Dose", "Área prev. (ha)", "Status", ""].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr>
          </thead>
          <tbody>
            {lista.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-2 py-1">{r.fazenda}</td>
                <td className="px-2 py-1">{r.talhao}</td>
                <td className="px-2 py-1">{r.tipo === "PLANTIO" ? "Plantio" : `Aplicação${r.forma ? ` (${r.forma === "LIQUIDO" ? "líquido" : "sólido"})` : ""}`}</td>
                <td className="px-2 py-1">{r.cultura}</td>
                <td className="px-2 py-1">{r.tipo === "PLANTIO" ? r.variedade || "—" : r.produto || "—"}</td>
                <td className="px-2 py-1 tabular-nums">
                  {r.tipo === "PLANTIO" ? (r.populacao != null ? `${fmt.format(r.populacao)} pl/ha` : "—") : r.dose != null ? `${fmt.format(r.dose)} ${r.forma === "LIQUIDO" ? "L/ha" : "kg/ha"}` : "—"}
                </td>
                <td className="px-2 py-1 tabular-nums">{r.area != null ? fmt.format(r.area) : "—"}</td>
                <td className="px-2 py-1">{STATUS[r.status] ?? r.status}</td>
                <td className="px-2 py-1"><Button size="sm" variant="outline" onClick={() => setEdit(r)}>Editar</Button></td>
              </tr>
            ))}
            {!q.isLoading && lista.length === 0 && <tr><td colSpan={9} className="px-2 py-4 text-muted-foreground">Nenhum planejamento encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
      {edit && (
        <EditarDialog
          key={edit.id} row={edit} variedades={variedades} produtos={produtos}
          onClose={() => setEdit(null)}
          onSaved={() => { setEdit(null); void qc.invalidateQueries({ queryKey: ["planejamentos"] }); void qc.invalidateQueries({ queryKey: ["andamento"] }); }}
        />
      )}
    </div>
  );
}

function EditarDialog({ row, variedades, produtos, onClose, onSaved }: { row: PlanRow; variedades: Variedade[]; produtos: Produto[]; onClose: () => void; onSaved: () => void }) {
  const plantio = row.tipo === "PLANTIO";
  const [variedadeId, setVariedadeId] = useState(row.variedadeId != null ? String(row.variedadeId) : "");
  const [produtoId, setProdutoId] = useState(row.produtoId != null ? String(row.produtoId) : "");
  const [forma, setForma] = useState<string>(row.forma ?? "");
  const [qtd, setQtd] = useState(String((plantio ? row.populacao : row.dose) ?? ""));
  const [area, setArea] = useState(String(row.area ?? ""));
  const [status, setStatus] = useState(["PLANEJADO", "CONFIRMADO", "CANCELADO"].includes(row.status) ? row.status : "PLANEJADO");
  const [obs, setObs] = useState(row.obs);
  const cultVar = variedades.filter((v) => v.culturaId === row.cultura);
  const prods = produtos.filter((p) => !forma || p.unidade === forma);
  const m = useMutation({
    mutationFn: () => atualizarPlanejamento({
      id: row.id, variedadeId: plantio && variedadeId ? Number(variedadeId) : null, produtoId: !plantio && produtoId ? Number(produtoId) : null,
      populacao: plantio && qtd ? Number(qtd.replace(",", ".")) : null, dose: !plantio && qtd ? Number(qtd.replace(",", ".")) : null,
      forma: plantio ? null : forma || null, area: area ? Number(area.replace(",", ".")) : null, status, obs,
    }),
    onSuccess: () => { toast.success("Planejamento atualizado."); onSaved(); },
    onError: (e) => toast.error(`Não foi possível salvar: ${(e as Error).message}`),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Editar planejamento — {row.fazenda} {row.talhao}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          {plantio ? (
            <>
              <SelectField label="Variedade" value={variedadeId} onChange={setVariedadeId} options={cultVar.map((v) => ({ value: v.id, label: v.nome }))} />
              <Field label="População (plantas/ha)" htmlFor="e-qtd"><Input id="e-qtd" inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} /></Field>
            </>
          ) : (
            <>
              <SelectField label="Aplicação" value={forma} onChange={(v) => { setForma(v); setProdutoId(""); }} options={[{ value: "LIQUIDO", label: "Líquido (L/ha)" }, { value: "SOLIDO", label: "Sólido (kg/ha)" }]} />
              <SelectField label="Produto" value={produtoId} onChange={setProdutoId} options={prods.map((p) => ({ value: p.id, label: p.nome }))} />
              <Field label={`Dose (${forma === "LIQUIDO" ? "L/ha" : "kg/ha"})`} htmlFor="e-qtd"><Input id="e-qtd" inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} /></Field>
            </>
          )}
          <Field label="Área prevista (ha)" htmlFor="e-area"><Input id="e-area" inputMode="decimal" value={area} onChange={(e) => setArea(e.target.value)} /></Field>
          <SelectField label="Status" value={status} onChange={setStatus} options={[{ value: "PLANEJADO", label: "Planejado" }, { value: "CONFIRMADO", label: "Confirmado" }, { value: "CANCELADO", label: "Cancelado" }]} />
          <Field label="Observação" htmlFor="e-obs"><Input id="e-obs" value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => m.mutate()} disabled={m.isPending}>{m.isPending ? "Salvando…" : "Salvar alterações"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
