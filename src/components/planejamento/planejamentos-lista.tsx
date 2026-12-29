import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BarraFiltros, FiltroSelect, Tabela, dm, fmt, type Coluna } from "@/components/gms/kit";
import { Field, SelectField } from "@/components/planejamento/field";
import { useFiltros } from "@/lib/filtros";
import { opcoesDe, useLimparSeInvalido } from "@/lib/cascata";
import { atualizarPlanejamento, definirJanela, listPlanejamentos, type PlanRow } from "@/lib/planejamentos";
import type { Produto, Safra, Variedade } from "@/lib/types";

const STATUS: Record<string, string> = { PLANEJADO: "Planejado", CONFIRMADO: "Confirmado", CANCELADO: "Cancelado", REVISAR: "Revisar", CONCLUIDO: "Concluído" };
const TIPO: Record<string, string> = { PLANTIO: "Plantio", COLHEITA: "Colheita", APLICACAO: "Aplicação" };
const CULT: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };

interface Props { safras: Safra[]; variedades: Variedade[]; produtos: Produto[]; podeEditar: boolean }

export function PlanejamentosLista({ variedades, produtos, podeEditar }: Props) {
  const qc = useQueryClient();
  const { safra } = useFiltros();
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState("");
  const [cultura, setCultura] = useState("");
  const [fazenda, setFazenda] = useState("");
  const [semData, setSemData] = useState(false);
  const [edit, setEdit] = useState<PlanRow | null>(null);
  const q = useQuery({ queryKey: ["planejamentos", safra], queryFn: () => listPlanejamentos(safra), retry: false });
  const todas = q.data ?? [];
  // filtros em cascata: cada lista mostra só o que existe com os outros filtros já aplicados
  const ativa = (r: PlanRow) => r.status !== "CANCELADO";
  const tipos = useMemo(() => opcoesDe(todas, (r) => r.tipo, ativa, (r) => !cultura || r.cultura === cultura, (r) => !fazenda || r.fazenda === fazenda), [todas, cultura, fazenda]);
  const culturas = useMemo(() => opcoesDe(todas, (r) => r.cultura, ativa, (r) => !tipo || r.tipo === tipo, (r) => !fazenda || r.fazenda === fazenda), [todas, tipo, fazenda]);
  const fazendas = useMemo(() => opcoesDe(todas, (r) => r.fazenda, ativa, (r) => !tipo || r.tipo === tipo, (r) => !cultura || r.cultura === cultura), [todas, tipo, cultura]);
  useLimparSeInvalido(tipo, tipos, () => setTipo(""), todas.length > 0);
  useLimparSeInvalido(cultura, culturas, () => setCultura(""), todas.length > 0);
  useLimparSeInvalido(fazenda, fazendas, () => setFazenda(""), todas.length > 0);
  const lista = todas.filter((r) =>
    r.status !== "CANCELADO" && (!tipo || r.tipo === tipo) && (!cultura || r.cultura === cultura) && (!fazenda || r.fazenda === fazenda) && (!semData || !r.janelaIni) &&
    (!busca || `${r.talhao} ${r.fazenda} ${r.variedade} ${r.produto} ${r.aplicacaoNome}`.toLowerCase().includes(busca.toLowerCase())));

  const janela = (r: PlanRow) => (r.janelaIni ? (r.janelaIni === r.janelaFim ? dm(r.janelaIni) : `${dm(r.janelaIni)} – ${dm(r.janelaFim)}`) : "sem data");
  const detalhe = (r: PlanRow) => (r.tipo === "PLANTIO" ? r.variedade || "—" : r.tipo === "COLHEITA" ? "—" : [r.produto, r.aplicacaoNome].filter(Boolean).join(" · ") || "—");
  const doseTxt = (r: PlanRow) =>
    r.tipo === "PLANTIO" ? (r.populacao != null ? `${fmt(r.populacao, 0)} pl/ha` : "—")
      : r.tipo === "APLICACAO" && r.dose != null ? `${fmt(r.dose)} ${r.forma === "LIQUIDO" ? "L/ha" : "kg/ha"}` : "—";

  const colunas: Coluna<PlanRow>[] = [
    { id: "fazenda", titulo: "Fazenda", valor: (r) => r.fazenda, celula: (r) => r.fazenda },
    { id: "talhao", titulo: "Talhão", valor: (r) => r.talhao, celula: (r) => <span className="font-medium">{r.talhao}</span> },
    { id: "tipo", titulo: "Atividade", valor: (r) => r.tipo, celula: (r) => TIPO[r.tipo] ?? r.tipo },
    { id: "cultura", titulo: "Cultura", valor: (r) => r.cultura, celula: (r) => CULT[r.cultura] ?? r.cultura },
    { id: "detalhe", titulo: "Variedade / produto", valor: (r) => detalhe(r), celula: (r) => detalhe(r) },
    { id: "dose", titulo: "Pop. / dose", valor: (r) => doseTxt(r), celula: (r) => doseTxt(r) },
    { id: "area", titulo: "Área (ha)", alinhar: "right", valor: (r) => r.area ?? 0, celula: (r) => fmt(r.area) },
    { id: "janela", titulo: "Janela prevista", valor: (r) => r.janelaIni, celula: (r) => <span className={r.janelaIni ? "" : "text-amber-700"}>{janela(r)}</span> },
    { id: "status", titulo: "Status", valor: (r) => r.status, celula: (r) => STATUS[r.status] ?? r.status },
  ];

  return (
    <div className="space-y-3">
      <BarraFiltros>
        <Input className="h-9 w-full sm:w-56" placeholder="Buscar talhão, variedade…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" />
        <FiltroSelect valor={tipo} onChange={setTipo} todos="Todas as atividades" opcoes={Object.entries(TIPO).filter(([value]) => tipos.includes(value)).map(([value, label]) => ({ value, label }))} />
        <FiltroSelect valor={cultura} onChange={setCultura} todos="Todas as culturas" opcoes={Object.entries(CULT).filter(([value]) => culturas.includes(value)).map(([value, label]) => ({ value, label }))} />
        <FiltroSelect valor={fazenda} onChange={setFazenda} todos="Todas as fazendas" opcoes={fazendas.map((f) => ({ value: f, label: f }))} />
        <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={semData} onChange={(e) => setSemData(e.target.checked)} />Só sem data</label>
      </BarraFiltros>
      {q.error && <p className="text-destructive">Erro: {(q.error as Error).message}</p>}
      {q.isLoading && <p className="text-muted-foreground">Carregando…</p>}
      <p className="text-sm text-muted-foreground">{lista.length} planejamentos · toque numa linha para editar</p>
      <Tabela colunas={colunas} linhas={lista} chave={(r) => String(r.id)} {...(podeEditar ? { onLinha: setEdit } : {})} exportar={`planejamentos-${safra.replace("/", "-")}`} altura={620}
        cartao={{ titulo: (r) => <>{r.fazenda} {r.talhao}</>, destaque: (r) => <span className="text-sm font-medium">{TIPO[r.tipo]} · {CULT[r.cultura] ?? r.cultura}</span>, campos: ["detalhe", "area", "janela", "status"] }} />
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
  const colheita = row.tipo === "COLHEITA";
  const [variedadeId, setVariedadeId] = useState(row.variedadeId != null ? String(row.variedadeId) : "");
  const [produtoId, setProdutoId] = useState(row.produtoId != null ? String(row.produtoId) : "");
  const [forma, setForma] = useState<string>(row.forma ?? "");
  const [qtd, setQtd] = useState(String((plantio ? row.populacao : row.dose) ?? ""));
  const [area, setArea] = useState(String(row.area ?? ""));
  const [ini, setIni] = useState(row.janelaIni);
  const [fim, setFim] = useState(row.janelaFim);
  const [status, setStatus] = useState(["PLANEJADO", "CONFIRMADO", "CANCELADO"].includes(row.status) ? row.status : "PLANEJADO");
  const [obs, setObs] = useState(row.obs);
  const cultVar = variedades.filter((v) => v.culturaId === row.cultura);
  const prods = produtos.filter((p) => !forma || p.unidade === forma);
  const m = useMutation({
    mutationFn: async () => {
      if (ini && fim && fim < ini) throw new Error("a data final é anterior à inicial");
      await atualizarPlanejamento({
        id: row.id, variedadeId: plantio && variedadeId ? Number(variedadeId) : null, produtoId: !plantio && !colheita && produtoId ? Number(produtoId) : null,
        populacao: plantio && qtd ? Number(qtd.replace(",", ".")) : null, dose: !plantio && !colheita && qtd ? Number(qtd.replace(",", ".")) : null,
        forma: plantio || colheita ? null : forma || null, area: area ? Number(area.replace(",", ".")) : null, status, obs,
      });
      if (ini !== row.janelaIni || fim !== row.janelaFim) await definirJanela([row.id], ini || null, fim || null);
    },
    onSuccess: () => { toast.success("Planejamento atualizado."); onSaved(); },
    onError: (e) => toast.error(`Não foi possível salvar: ${(e as Error).message}`),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{TIPO[row.tipo]} — {row.fazenda} {row.talhao}{row.aplicacaoNome ? ` · ${row.aplicacaoNome}` : ""}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Início previsto" htmlFor="e-ini"><Input id="e-ini" type="date" className="h-10" value={ini} onChange={(e) => setIni(e.target.value)} /></Field>
          <Field label="Fim previsto" htmlFor="e-fim"><Input id="e-fim" type="date" className="h-10" min={ini} value={fim} onChange={(e) => setFim(e.target.value)} /></Field>
          {plantio && (
            <>
              <SelectField label="Variedade" value={variedadeId} onChange={setVariedadeId} options={cultVar.map((v) => ({ value: v.id, label: v.nome }))} />
              <Field label="População (plantas/ha)" htmlFor="e-qtd"><Input id="e-qtd" inputMode="decimal" className="h-10" value={qtd} onChange={(e) => setQtd(e.target.value)} /></Field>
            </>
          )}
          {!plantio && !colheita && (
            <>
              <SelectField label="Aplicação" value={forma} onChange={(v) => { setForma(v); setProdutoId(""); }} options={[{ value: "LIQUIDO", label: "Líquido (L/ha)" }, { value: "SOLIDO", label: "Sólido (kg/ha)" }]} />
              <SelectField label="Produto" value={produtoId} onChange={setProdutoId} options={prods.map((p) => ({ value: p.id, label: p.nome }))} />
              <Field label={`Dose (${forma === "LIQUIDO" ? "L/ha" : "kg/ha"})`} htmlFor="e-qtd"><Input id="e-qtd" inputMode="decimal" className="h-10" value={qtd} onChange={(e) => setQtd(e.target.value)} /></Field>
            </>
          )}
          <Field label="Área prevista (ha)" htmlFor="e-area"><Input id="e-area" inputMode="decimal" className="h-10" value={area} onChange={(e) => setArea(e.target.value)} /></Field>
          <SelectField label="Status" value={status} onChange={setStatus} options={[{ value: "PLANEJADO", label: "Planejado" }, { value: "CONFIRMADO", label: "Confirmado" }, { value: "CANCELADO", label: "Cancelado (remove do Andamento)" }]} />
          <Field label="Observação" htmlFor="e-obs"><Input id="e-obs" className="h-10" value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => m.mutate()} disabled={m.isPending}>{m.isPending ? "Salvando…" : "Salvar alterações"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
