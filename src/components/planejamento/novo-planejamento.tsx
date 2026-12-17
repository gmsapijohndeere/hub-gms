import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Search, Sprout, SprayCan, Wheat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, SelectField } from "@/components/planejamento/field";
import { Painel, dm, fmt } from "@/components/gms/kit";
import { savePlanejamento } from "@/lib/api";
import { listAndamento } from "@/lib/andamento";
import { fimDoMes, somaDias, validatePlanejamento, ymd } from "@/lib/planejamento";
import { listPlanejamentos, type PlanRow } from "@/lib/planejamentos";
import type { Cultura, Fazenda, FormaAplicacao, Operacao, PlanejamentoInput, Produto, Talhao, Variedade } from "@/lib/types";
import { cn } from "@/lib/utils";

const ATIVIDADES: { id: Operacao; nome: string; desc: string; Icone: typeof Sprout }[] = [
  { id: "plantio", nome: "Plantio", desc: "Variedade e população", Icone: Sprout },
  { id: "colheita", nome: "Colheita", desc: "Área colhida pela máquina", Icone: Wheat },
  { id: "aplicacao", nome: "Aplicação", desc: "Produto e dose", Icone: SprayCan },
];
const ATALHOS: { op: Operacao; cultura: string; rotulo: string }[] = [
  { op: "colheita", cultura: "SOYBEANS", rotulo: "Colheita de soja" },
  { op: "plantio", cultura: "COTTON", rotulo: "Plantio de algodão" },
  { op: "plantio", cultura: "CORN", rotulo: "Plantio de milho" },
];
const TIPO: Record<Operacao, PlanRow["tipo"]> = { plantio: "PLANTIO", colheita: "COLHEITA", aplicacao: "APLICACAO" };
const NOME_ATIV: Record<Operacao, string> = { plantio: "Plantio", colheita: "Colheita", aplicacao: "Aplicação" };

function Chip({ ativo, onClick, children, className }: { ativo: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={ativo}
      className={cn("min-h-10 rounded-full border px-4 text-sm font-medium transition-colors",
        ativo ? "border-primary bg-primary/15 text-secondary" : "bg-card text-muted-foreground hover:bg-muted", className)}>
      {children}
    </button>
  );
}

function Passo({ n, titulo, dica, children }: { n: number; titulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <Painel titulo={<span className="flex items-center gap-2"><span className="grid size-6 place-items-center rounded-full bg-secondary text-xs text-secondary-foreground">{n}</span>{titulo}</span>}>
      {dica && <p className="-mt-1 mb-3 text-sm text-muted-foreground">{dica}</p>}
      {children}
    </Painel>
  );
}

/** "colheita da soja prevista em 21/01/2027" (vem das planilhas de semente) → "21/01". */
function colheitaSojaPrevista(obs: string): string | null {
  const m = /colheita da soja prevista em (\d{2}\/\d{2})\/\d{4}/.exec(obs);
  return m ? m[1]! : null;
}

interface Props {
  safra: string; fazendas: Fazenda[]; culturas: Cultura[]; talhoes: Talhao[]; variedades: Variedade[]; produtos: Produto[]; podeEditar: boolean;
}

export function NovoPlanejamento({ safra, fazendas, culturas, talhoes, variedades, produtos, podeEditar }: Props) {
  const hoje = ymd(new Date());
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [op, setOp] = useState<Operacao | "">("");
  const [cultura, setCultura] = useState("");
  const [fazSel, setFazSel] = useState<string[]>([]);
  const [ids, setIds] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [soSugeridos, setSoSugeridos] = useState(true);
  const [ini, setIni] = useState(hoje);
  const [fim, setFim] = useState(somaDias(hoje, 6));
  const [variedadeId, setVariedadeId] = useState("");
  const [populacao, setPopulacao] = useState("");
  const [forma, setForma] = useState<FormaAplicacao | "">("");
  const [produtoId, setProdutoId] = useState("");
  const [dose, setDose] = useState("");
  const [obs, setObs] = useState("");

  const planosQ = useQuery({ queryKey: ["planejamentos", safra], queryFn: () => listPlanejamentos(safra), retry: false });
  const andQ = useQuery({ queryKey: ["andamento", safra], queryFn: () => listAndamento(safra), retry: false });
  const planos = planosQ.data ?? [];
  const andPorPlano = useMemo(() => new Map((andQ.data ?? []).map((a) => [a.id, a])), [andQ.data]);

  const pronto = Boolean(op && cultura);
  const tipo = op ? TIPO[op] : null;
  const nomeCultura = culturas.find((c) => c.id === cultura)?.nome ?? "";

  // planejamentos já existentes do mesmo tipo e cultura (por talhão)
  const existentes = useMemo(() => {
    const m = new Map<string, PlanRow>();
    if (!tipo) return m;
    for (const p of planos) if (p.tipo === tipo && p.cultura === cultura && p.status !== "CANCELADO" && !m.has(p.talhaoId)) m.set(p.talhaoId, p);
    return m;
  }, [planos, tipo, cultura]);
  // talhões com plantio da cultura (base para sugerir a colheita)
  const plantados = useMemo(() => {
    const m = new Map<string, PlanRow>();
    for (const p of planos) if (p.tipo === "PLANTIO" && p.cultura === cultura && p.status !== "CANCELADO" && !m.has(p.talhaoId)) m.set(p.talhaoId, p);
    return m;
  }, [planos, cultura]);
  const sugeridos = useMemo(() => {
    if (op === "plantio") return new Set(existentes.keys());
    if (op === "colheita") return new Set(plantados.keys());
    return new Set<string>();
  }, [op, existentes, plantados]);
  const filtraSugeridos = soSugeridos && sugeridos.size > 0;

  const termo = busca.trim().toLowerCase();
  const grupos = useMemo(() => {
    const visiveis = talhoes.filter((t) => t.ativo && (!fazSel.length || fazSel.includes(t.fazendaId))
      && (!filtraSugeridos || sugeridos.has(t.id) || ids.includes(t.id)) && (!termo || t.codigo.toLowerCase().includes(termo)));
    return fazendas.map((f) => ({ f, lista: visiveis.filter((t) => t.fazendaId === f.id) })).filter((g) => g.lista.length > 0);
  }, [talhoes, fazendas, fazSel, filtraSugeridos, sugeridos, termo, ids]);

  const escolhidos = talhoes.filter((t) => ids.includes(t.id));
  const haTotal = escolhidos.reduce((s, t) => s + t.areaRealHa, 0);
  const jaPlanejados = escolhidos.filter((t) => existentes.has(t.id)).length;
  const novos = escolhidos.length - jaPlanejados;
  const nFazendas = new Set(escolhidos.map((t) => t.fazendaId)).size;
  const mantem = op === "plantio" && escolhidos.length > 0 && novos === 0;

  function escolher(o: Operacao, c: string) {
    setOp(o); setCultura(c); setIds([]); setVariedadeId(""); setPopulacao(""); setForma(""); setProdutoId(""); setDose("");
  }
  const alterna = (tid: string) => setIds((cur) => (cur.includes(tid) ? cur.filter((x) => x !== tid) : [...cur, tid]));
  const alternaGrupo = (lista: Talhao[]) => {
    const todos = lista.every((t) => ids.includes(t.id));
    setIds((cur) => (todos ? cur.filter((x) => !lista.some((t) => t.id === x)) : [...new Set([...cur, ...lista.map((t) => t.id)])]));
  };
  const alternaFazenda = (id: string) => setFazSel((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const insumos = op === "plantio"
    ? variedades.filter((v) => v.culturaId === cultura).map((v) => ({ value: v.id, label: v.nome }))
    : produtos.filter((p) => p.unidade === forma).map((p) => ({ value: p.id, label: p.nome }));

  const mutation = useMutation({
    mutationFn: savePlanejamento,
    onSuccess: (r) => {
      const partes = [r.criados ? `${r.criados} talhão(ões) planejado(s)` : "", r.atualizados ? `${r.atualizados} já planejado(s) com datas atualizadas` : ""].filter(Boolean);
      toast.success(partes.join(" · ") || "Planejamento salvo.", { action: { label: "Ver no Andamento", onClick: () => void navigate({ to: "/andamento" }) } });
      setIds([]);
      void qc.invalidateQueries({ queryKey: ["planejamentos"] });
      void qc.invalidateQueries({ queryKey: ["andamento"] });
    },
    onError: (e) => toast.error(`Não foi possível salvar: ${(e as Error).message}`),
  });

  function salvar() {
    if (!op) return;
    const input: PlanejamentoInput = {
      safraId: safra, operacao: op, culturaId: cultura, talhaoIds: ids,
      insumoId: op === "plantio" ? variedadeId : produtoId,
      quantidade: Number((op === "plantio" ? populacao : dose).replace(",", ".")) || 0,
      ...(op === "aplicacao" && forma ? { forma } : {}),
      dataInicio: ini, dataFim: fim, observacao: obs.trim(), mantemExistente: mantem && !variedadeId && !populacao,
    };
    const erros = validatePlanejamento(input);
    if (!ini || !fim) erros.push("Informe as datas previstas.");
    if (erros.length) { erros.forEach((e) => toast.error(e)); return; }
    mutation.mutate(input);
  }

  return (
    <div className="space-y-4 pb-2">
      <Passo n={1} titulo="O que será feito?" dica="Escolha um atalho do mês ou monte a atividade e a cultura.">
        <div className="mb-3 flex flex-wrap gap-2">
          {ATALHOS.filter((a) => culturas.some((c) => c.id === a.cultura)).map((a) => (
            <Chip key={a.rotulo} ativo={op === a.op && cultura === a.cultura} onClick={() => escolher(a.op, a.cultura)}>{a.rotulo}</Chip>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {ATIVIDADES.map(({ id, nome, desc, Icone }) => (
            <button key={id} type="button" aria-pressed={op === id} onClick={() => escolher(id, cultura)}
              className={cn("flex flex-col items-center gap-1 rounded-xl border p-3 text-center transition-colors",
                op === id ? "border-primary bg-primary/15" : "bg-card hover:bg-muted")}>
              <Icone className={cn("size-6", op === id ? "text-secondary" : "text-muted-foreground")} />
              <span className="font-semibold">{nome}</span>
              <span className="hidden text-xs text-muted-foreground sm:block">{desc}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {culturas.map((c) => <Chip key={c.id} ativo={cultura === c.id} onClick={() => { setCultura(c.id); setIds([]); setVariedadeId(""); }}>{c.nome}</Chip>)}
        </div>
      </Passo>

      {!pronto ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">Escolha a atividade e a cultura para selecionar os talhões.</p>
      ) : (
        <>
          <Passo n={2} titulo="Onde?" dica="Toque nas fazendas para filtrar (nenhuma marcada = todas) e marque os talhões. Pode misturar fazendas.">
            <div className="mb-3 flex flex-wrap gap-2">
              <Chip ativo={fazSel.length === 0} onClick={() => setFazSel([])}>Todas</Chip>
              {fazendas.map((f) => <Chip key={f.id} ativo={fazSel.includes(f.id)} onClick={() => alternaFazenda(f.id)}>{f.sigla} · {f.nome}</Chip>)}
            </div>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <div className="relative min-w-40 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="h-10 pl-9" placeholder="Buscar talhão (ex.: 05)" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar talhão" />
              </div>
              {sugeridos.size > 0 && (
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Switch checked={soSugeridos} onCheckedChange={setSoSugeridos} />
                  {op === "colheita" ? `Só com ${nomeCultura.toLowerCase()} plantada (${sugeridos.size})` : `Só já planejados (${sugeridos.size})`}
                </label>
              )}
            </div>
            <div className="space-y-3">
              {grupos.map(({ f, lista }) => {
                const marcados = lista.filter((t) => ids.includes(t.id)).length;
                const haGrupo = lista.reduce((s, t) => s + t.areaRealHa, 0);
                return (
                  <div key={f.id} className="overflow-hidden rounded-lg border">
                    <label className="flex cursor-pointer items-center gap-3 bg-muted/60 px-3 py-2.5">
                      <Checkbox checked={marcados === lista.length ? true : marcados > 0 ? "indeterminate" : false} onCheckedChange={() => alternaGrupo(lista)} aria-label={`Selecionar todos de ${f.nome}`} />
                      <span className="min-w-0 flex-1 truncate font-semibold text-secondary">{f.sigla} · {f.nome}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{marcados}/{lista.length} · {fmt(haGrupo, 0)} ha</span>
                    </label>
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3">
                      {lista.map((t) => {
                        const ex = existentes.get(t.id);
                        const base = plantados.get(t.id);
                        const ab = base ? andPorPlano.get(base.id) : undefined;
                        const dica = op === "colheita" && ab ? `plantio ${Math.round(ab.pct ?? 0)}%${ab.ultimoDia ? ` · até ${dm(ab.ultimoDia)}` : ""}`
                          : ex && op === "plantio" ? (colheitaSojaPrevista(ex.obs) ? `soja colhe ${colheitaSojaPrevista(ex.obs)}` : ex.variedade) : "";
                        return (
                          <label key={t.id} className="flex cursor-pointer items-center gap-3 border-t px-3 py-3 hover:bg-muted/50 sm:odd:border-r">
                            <Checkbox checked={ids.includes(t.id)} onCheckedChange={() => alterna(t.id)} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium">{t.codigo}</span>
                              {(dica || ex) && (
                                <span className="block truncate text-xs text-muted-foreground">
                                  {ex && <span className={ex.janelaIni ? "text-secondary" : "text-amber-700"}>{ex.janelaIni ? `Planejado ${dm(ex.janelaIni)}–${dm(ex.janelaFim)}` : "Planejado, sem data"}</span>}
                                  {ex && dica ? " · " : ""}{dica}
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{fmt(t.areaRealHa)} ha</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {grupos.length === 0 && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhum talhão com esses filtros.{filtraSugeridos && " Desligue “Só …” para ver todos os talhões."}</p>}
            </div>
          </Passo>

          <Passo n={3} titulo="Quando?" dica="Janela prevista para a atividade. Ela aparece no Andamento ao lado do que a máquina já fez.">
            <div className="mb-3 flex flex-wrap gap-2">
              <Chip ativo={ini === hoje && fim === hoje} onClick={() => { setIni(hoje); setFim(hoje); }}>Hoje</Chip>
              <Chip ativo={ini === somaDias(hoje, 1) && fim === somaDias(hoje, 1)} onClick={() => { setIni(somaDias(hoje, 1)); setFim(somaDias(hoje, 1)); }}>Amanhã</Chip>
              <Chip ativo={ini === hoje && fim === somaDias(hoje, 6)} onClick={() => { setIni(hoje); setFim(somaDias(hoje, 6)); }}>Próximos 7 dias</Chip>
              <Chip ativo={ini === hoje && fim === fimDoMes(hoje)} onClick={() => { setIni(hoje); setFim(fimDoMes(hoje)); }}>Até o fim do mês</Chip>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:max-w-md">
              <Field label="De" htmlFor="p-ini"><Input id="p-ini" type="date" className="h-10" value={ini} onChange={(e) => { setIni(e.target.value); if (fim && e.target.value > fim) setFim(e.target.value); }} /></Field>
              <Field label="Até" htmlFor="p-fim"><Input id="p-fim" type="date" className="h-10" min={ini} value={fim} onChange={(e) => setFim(e.target.value)} /></Field>
            </div>
          </Passo>

          <Passo n={4} titulo="Detalhes">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {op === "plantio" && (
                <>
                  <SelectField label={mantem ? "Variedade (opcional)" : "Variedade"} value={variedadeId} onChange={setVariedadeId} options={insumos}
                    placeholder={mantem ? "Manter a já planejada" : "Selecione"} />
                  <Field label={mantem ? "População, plantas/ha (opcional)" : "População (plantas/ha)"} htmlFor="p-pop">
                    <Input id="p-pop" type="number" inputMode="decimal" min="0" className="h-10" value={populacao} onChange={(e) => setPopulacao(e.target.value)} placeholder={mantem ? "Manter a já planejada" : ""} />
                  </Field>
                </>
              )}
              {op === "aplicacao" && (
                <>
                  <SelectField label="Aplicação" value={forma} onChange={(v) => { setForma(v as FormaAplicacao); setProdutoId(""); }}
                    options={[{ value: "LIQUIDO", label: "Líquido (L/ha)" }, { value: "SOLIDO", label: "Sólido (kg/ha)" }]} />
                  <SelectField label="Produto" value={produtoId} onChange={setProdutoId} options={insumos} disabled={!forma} placeholder={!forma ? "Escolha líquido ou sólido" : "Selecione"} />
                  <Field label={`Dose (${forma === "LIQUIDO" ? "L/ha" : forma === "SOLIDO" ? "kg/ha" : "por ha"})`} htmlFor="p-dose">
                    <Input id="p-dose" type="number" inputMode="decimal" min="0" step="any" className="h-10" value={dose} onChange={(e) => setDose(e.target.value)} />
                  </Field>
                </>
              )}
              {op === "colheita" && <p className="text-sm text-muted-foreground sm:col-span-2">Nada mais a informar: o Andamento compara a área colhida pelas máquinas com a área de cada talhão.</p>}
              <Field label="Observação (opcional)" htmlFor="p-obs"><Input id="p-obs" className="h-10" value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
            </div>
            {op === "plantio" && jaPlanejados > 0 && (
              <p className="mt-3 text-sm text-muted-foreground">{jaPlanejados} talhão(ões) já têm plantio de {nomeCultura.toLowerCase()} planejado: o sistema só atualiza as datas deles{variedadeId || populacao ? ", além da variedade/população que você informou" : ""}, sem duplicar.</p>
            )}
          </Passo>
        </>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 border-t bg-card/95 p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur md:mx-0 md:rounded-xl md:border">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 text-sm">
            {escolhidos.length === 0 ? (
              <span className="text-muted-foreground">{pronto ? "Nenhum talhão selecionado." : "Escolha a atividade e a cultura."}</span>
            ) : (
              <>
                <div className="font-semibold">{NOME_ATIV[op as Operacao]} de {nomeCultura.toLowerCase()} · {escolhidos.length} talhão(ões) · {fmt(haTotal, 0)} ha</div>
                <div className="truncate text-xs text-muted-foreground">
                  {nFazendas} fazenda(s) · {dm(ini)} a {dm(fim)}{jaPlanejados > 0 ? ` · ${novos} novo(s), ${jaPlanejados} já planejado(s)` : ""}
                </div>
              </>
            )}
          </div>
          <Button size="lg" className="h-11 shrink-0" onClick={salvar} disabled={!podeEditar || mutation.isPending || escolhidos.length === 0}>
            {mutation.isPending ? "Salvando…" : podeEditar ? "Salvar planejamento" : "Sem permissão"}
          </Button>
        </div>
      </div>
    </div>
  );
}
