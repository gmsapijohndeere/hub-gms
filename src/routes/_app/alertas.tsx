import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Repeat, Search, Hourglass, Siren, Zap } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { AbasNav, BarraFiltros, FiltroSelect, Painel, fmt } from "@/components/gms/kit";
import { CatBadge, FazendaChip, GavetaAlerta, Selos, Serie, nomeFazenda } from "@/components/alertas/pecas";
import { useFiltros } from "@/lib/filtros";
import { gruposDoAviso, pedirAlerta, usePedidoAlerta } from "@/lib/alerta-aviso";
import { listNotificacoes } from "@/lib/notificacoes";
import { CAT, JANELA_ALERTAS, haQuanto, situacaoDe, tipoMaquina, tituloPt, useAlertasGrupos, type Cat, type GrupoAlerta } from "@/lib/alertas";
import { cn } from "@/lib/utils";
import { imprimirHtml } from "@/lib/relatorio-html";
import { CSS_ALERTAS, htmlRelatorioAlertas, nomeRelatorioAlertas } from "@/lib/relatorio-alertas";

export const Route = createFileRoute("/_app/alertas")({
  head: () => ({ meta: [{ title: "Alertas de máquinas — VAR GMS" }, { name: "description", content: "Alertas e códigos de falha das máquinas, por fazenda, gravidade e recorrência." }] }),
  component: Alertas,
});

type Sit = "" | "ativo" | "recorrente" | "persistente";
type Aba = "problemas" | "maquinas";
const PERIODOS = [{ value: "1", label: "Últimas 24 h" }, { value: "7", label: "Últimos 7 dias" }, { value: "30", label: "Últimos 30 dias" }, { value: "60", label: "Últimos 60 dias" }];
const LIMITE = 60;

function GerarRelatorio({ todos, fazendaAtual }: { todos: GrupoAlerta[]; fazendaAtual: string }) {
  const f = useFiltros();
  const [escopo, setEscopo] = useState<string>("");
  const [dias, setDias] = useState("7");
  const [usouAtual, setUsouAtual] = useState(false);
  const escopoEf = usouAtual ? escopo : fazendaAtual;
  function gerar() {
    const o = { fazenda: escopoEf, dias: Number(dias) };
    imprimirHtml(htmlRelatorioAlertas(todos, o), nomeRelatorioAlertas(o), CSS_ALERTAS);
  }
  return (
    <div className="flex w-full flex-wrap items-center gap-2 text-sm sm:w-auto">
      <select value={escopoEf} onChange={(e) => { setEscopo(e.target.value); setUsouAtual(true); }} className="h-9 w-full min-w-0 rounded-md border bg-card px-2 sm:w-auto" aria-label="Escopo do relatório">
        {f.fazendas.length > 1 && <option value="">Relatório geral ({f.limitado ? "suas fazendas" : "todas as fazendas"})</option>}
        {f.fazendas.map((fz) => <option key={fz.codigo} value={fz.codigo}>Relatório · {fz.nome}</option>)}
      </select>
      <select value={dias} onChange={(e) => setDias(e.target.value)} className="h-9 min-w-0 flex-1 rounded-md border bg-card px-2 sm:flex-none" aria-label="Período do relatório">
        {PERIODOS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
      </select>
      <button onClick={gerar} disabled={!todos.length} className="h-9 shrink-0 whitespace-nowrap rounded-md px-3 font-medium disabled:opacity-50" style={{ background: "#3E5923", color: "#F1F0E7" }}>Gerar relatório (PDF)</button>
    </div>
  );
}

function Alertas() {
  const f = useFiltros();
  const q = useAlertasGrupos(JANELA_ALERTAS);
  const [aba, setAba] = useState<Aba>("problemas");
  const [cat, setCat] = useState<Cat | "">("");
  const [sit, setSit] = useState<Sit>("");
  const [tipo, setTipo] = useState("");
  const [dias, setDias] = useState("7");
  const [busca, setBusca] = useState("");
  const [mostrar, setMostrar] = useState(LIMITE);
  const [aberto, setAberto] = useState<GrupoAlerta | null>(null);

  // veio de um toque no aviso: abre o alerta direto, com a imagem pronta para compartilhar
  const pedido = usePedidoAlerta();
  const [doAviso, setDoAviso] = useState<GrupoAlerta[]>([]);
  const [abrindo, setAbrindo] = useState<"" | "abrindo" | "nao-achou">("");
  const { refetch } = q;
  useEffect(() => {
    if (!pedido) return;
    pedirAlerta(null);
    setAbrindo("abrindo");
    void Promise.all([listNotificacoes(30), refetch()]).then(([avisos, r]) => {
      const achados = gruposDoAviso(avisos, pedido, r.data ?? []);
      setDoAviso(achados);
      setAberto(achados[0] ?? null);
      setAbrindo(achados.length ? "" : "nao-achou");
    }).catch(() => setAbrindo("nao-achou"));
  }, [pedido, refetch]);

  const agora = Date.now();
  const todos = q.data ?? [];

  // filtros gerais: fazenda (a do topo do VAR), tipo de máquina, período e busca
  const base = useMemo(() => {
    const lim = agora - Number(dias) * 86400000;
    const b = busca.trim().toLowerCase();
    return todos.filter((g) =>
      (!f.fazenda || !g.fazenda || g.fazenda === f.fazenda) && (!tipo || g.tipoJd === tipo) && new Date(g.ultimo).getTime() >= lim &&
      (!b || `${g.maquina} ${tituloPt(g.descricao).texto} ${g.descricao} ${g.codigo}`.toLowerCase().includes(b)));
  }, [todos, f.fazenda, tipo, dias, busca, agora]);

  const comSit = useMemo(() => base.map((g) => ({ g, s: situacaoDe(g, agora) })), [base, agora]);
  const cont = useMemo(() => ({
    GRAVE: base.filter((g) => g.categoria === "GRAVE").length, MEDIO: base.filter((g) => g.categoria === "MEDIO").length, INFO: base.filter((g) => g.categoria === "INFO").length,
    ativo: comSit.filter((x) => x.s.ativo).length, recorrente: comSit.filter((x) => x.s.recorrente).length, persistente: comSit.filter((x) => x.s.persistente).length,
  }), [base, comSit]);

  const lista = useMemo(() => comSit
    .filter(({ g, s }) => (!cat || g.categoria === cat) && (!sit || s[sit]))
    .sort((a, b) =>
      CAT[a.g.categoria].ordem - CAT[b.g.categoria].ordem || Number(b.s.ativo) - Number(a.s.ativo) ||
      Number(b.s.persistente) - Number(a.s.persistente) || Number(b.s.recorrente) - Number(a.s.recorrente) ||
      b.g.ultimo.localeCompare(a.g.ultimo)), [comSit, cat, sit]);

  // raio-X por fazenda (ignora o filtro de fazenda, para comparar)
  const raioX = useMemo(() => {
    const lim = agora - Number(dias) * 86400000;
    const m = new Map<string, { GRAVE: number; MEDIO: number; INFO: number; ativos: number }>();
    for (const g of todos) {
      if ((tipo && g.tipoJd !== tipo) || new Date(g.ultimo).getTime() < lim) continue;
      const k = g.fazenda || "";
      const x = m.get(k) ?? { GRAVE: 0, MEDIO: 0, INFO: 0, ativos: 0 };
      x[g.categoria]++; if (situacaoDe(g, agora).ativo && g.categoria !== "INFO") x.ativos++; m.set(k, x);
    }
    return m;
  }, [todos, tipo, dias, agora]);

  // ranking por máquina
  const maquinas = useMemo(() => {
    const m = new Map<string, { principalId: string; maquina: string; fazenda: string; tipoJd: string; modelo: string; GRAVE: number; MEDIO: number; INFO: number; ativos: number; rec: number; pers: number; ultimo: string }>();
    for (const { g, s } of comSit) {
      const x = m.get(g.principalId) ?? { principalId: g.principalId, maquina: g.maquina, fazenda: g.fazenda, tipoJd: g.tipoJd, modelo: g.modelo, GRAVE: 0, MEDIO: 0, INFO: 0, ativos: 0, rec: 0, pers: 0, ultimo: g.ultimo };
      x[g.categoria]++; if (s.ativo) x.ativos++; if (s.recorrente) x.rec++; if (s.persistente) x.pers++;
      if (g.ultimo > x.ultimo) x.ultimo = g.ultimo;
      m.set(g.principalId, x);
    }
    return [...m.values()].sort((a, b) => b.GRAVE - a.GRAVE || b.ativos - a.ativos || b.MEDIO - a.MEDIO || b.pers + b.rec - (a.pers + a.rec) || b.INFO - a.INFO);
  }, [comSit]);

  const tiposDisp = useMemo(() => [...new Set(todos.map((g) => g.tipoJd).filter(Boolean))].sort().map((t) => ({ value: t, label: tipoMaquina(t) })), [todos]);
  const filtrado = !!(cat || sit);
  const limpar = () => { setCat(""); setSit(""); setMostrar(LIMITE); };
  const escolher = (c: Cat | "", s: Sit) => { setCat(c); setSit(s); setMostrar(LIMITE); setAba("problemas"); };

  return (
    <div className="space-y-5">
      <PageHeader title="Alertas de máquinas" description={`${f.rotuloFazenda.charAt(0).toUpperCase()}${f.rotuloFazenda.slice(1)} · alertas e códigos de falha enviados pelas máquinas à John Deere, atualizados a cada 5 minutos`}><GerarRelatorio todos={todos} fazendaAtual={f.fazenda} /></PageHeader>

      {abrindo && <div role="status" className="rounded-lg border bg-card p-3 text-sm font-medium text-secondary">{abrindo === "abrindo" ? "Abrindo o alerta do aviso…" : "Não achei o alerta desse aviso. Ele está na lista abaixo."}</div>}

      {q.error && <div className="rounded-lg border border-[#C23B22]/40 bg-[#FBE9E5] p-3 text-sm text-[#8F2A16]">Não foi possível carregar os alertas agora. O VAR tenta de novo sozinho.</div>}

      {/* Raio-X das fazendas: só compara quando há mais de uma */}
      {f.fazendas.length > 1 && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        {(f.fazendas.length > 1 ? [{ codigo: "", nome: "Todas" }, ...f.fazendas] : f.fazendas).map((fz) => {
          const x = fz.codigo ? raioX.get(fz.codigo) : [...raioX.values()].reduce((s, v) => ({ GRAVE: s.GRAVE + v.GRAVE, MEDIO: s.MEDIO + v.MEDIO, INFO: s.INFO + v.INFO, ativos: s.ativos + v.ativos }), { GRAVE: 0, MEDIO: 0, INFO: 0, ativos: 0 });
          const t = (x?.GRAVE ?? 0) + (x?.MEDIO ?? 0) + (x?.INFO ?? 0);
          const sel = f.fazenda === fz.codigo;
          return (
            <button key={fz.codigo || "todas"} onClick={() => f.set({ fazenda: fz.codigo })}
              className={cn("rounded-xl border bg-card p-3 text-left shadow-sm transition hover:border-secondary", sel && "border-secondary ring-2 ring-secondary/30")}>
              <div className="flex items-center justify-between"><span className="text-sm font-bold text-secondary">{fz.nome}</span>{(x?.GRAVE ?? 0) > 0 && <span className="grid size-5 place-items-center rounded-full bg-[#C23B22] text-[10px] font-bold text-white">{x!.GRAVE}</span>}</div>
              <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-muted">
                {t > 0 && (["GRAVE", "MEDIO", "INFO"] as Cat[]).map((c) => <div key={c} style={{ width: `${(100 * (x?.[c] ?? 0)) / t}%`, background: CAT[c].cor }} />)}
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground"><span>{x?.MEDIO ?? 0} médios</span><span>{x?.INFO ?? 0} info</span></div>
            </button>
          );
        })}
      </div>}

      {/* Indicadores que também funcionam como atalho de filtro */}
      <div className={cn("grid gap-3", f.limitado ? "grid-cols-3" : "grid-cols-2 md:grid-cols-3 xl:grid-cols-6")}>
        {([
          { id: "g", t: "Graves", v: cont.GRAVE, cor: CAT.GRAVE.cor, ic: <Siren className="size-4" />, on: () => escolher("GRAVE", ""), ativo: cat === "GRAVE" },
          { id: "m", t: "Médios", v: cont.MEDIO, cor: CAT.MEDIO.cor, ic: <Zap className="size-4" />, on: () => escolher("MEDIO", ""), ativo: cat === "MEDIO" },
          { id: "i", t: "Informações", v: cont.INFO, cor: CAT.INFO.cor, ic: <Search className="size-4" />, on: () => escolher("INFO", ""), ativo: cat === "INFO" },
          { id: "a", t: f.limitado ? "Últimas 24 h" : "Ativos nas últimas 24 h", v: cont.ativo, cor: "#C23B22", ic: <span className="size-2 animate-pulse rounded-full bg-[#C23B22]" />, on: () => escolher("", "ativo"), ativo: sit === "ativo" },
          { id: "r", t: "Recorrentes (3+ dias na semana)", v: cont.recorrente, cor: "#D9822B", ic: <Repeat className="size-4" />, on: () => escolher("", "recorrente"), ativo: sit === "recorrente" },
          { id: "p", t: "Persistentes (2+ semanas)", v: cont.persistente, cor: "#6D4B16", ic: <Hourglass className="size-4" />, on: () => escolher("", "persistente"), ativo: sit === "persistente" },
        ]).filter((k) => !f.limitado || "gma".includes(k.id)).map((k) => (
          <button key={k.id} onClick={k.ativo ? limpar : k.on} className={cn("rounded-xl border bg-card p-3 text-left shadow-sm transition hover:shadow-md", k.ativo && "ring-2")} style={k.ativo ? { borderColor: k.cor, ["--tw-ring-color" as string]: `${k.cor}55` } : undefined}>
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground"><span>{k.t}</span><span style={{ color: k.cor }}>{k.ic}</span></div>
            <div className="mt-1 text-2xl font-bold tabular-nums" style={{ color: k.cor }}>{k.v}</div>
          </button>
        ))}
      </div>

      <BarraFiltros>
        <FiltroSelect valor={dias} onChange={(v) => setDias(v || "7")} opcoes={PERIODOS} todos="Últimos 7 dias" className={cn(dias === "7" && "border-input text-foreground")} />
        {!f.limitado && <><FiltroSelect valor={tipo} onChange={setTipo} opcoes={tiposDisp} todos="Todos os tipos de máquina" />
        <FiltroSelect valor={cat} onChange={(v) => setCat(v as Cat | "")} opcoes={(["GRAVE", "MEDIO", "INFO"] as Cat[]).map((c) => ({ value: c, label: CAT[c].nome }))} todos="Todas as categorias" />
        <FiltroSelect valor={sit} onChange={(v) => setSit(v as Sit)} opcoes={[{ value: "ativo", label: "Ativos (24 h)" }, { value: "recorrente", label: "Recorrentes" }, { value: "persistente", label: "Persistentes" }]} todos="Qualquer situação" /></>}
        <div className="relative"><Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={busca} onChange={(e) => { setBusca(e.target.value); setMostrar(LIMITE); }} placeholder="Buscar máquina ou falha" className="h-9 w-56 rounded-md border bg-card pl-8 pr-2 text-sm md:h-8" /></div>
        {(filtrado || busca || tipo || dias !== "7") && <button onClick={() => { limpar(); setBusca(""); setTipo(""); setDias("7"); }} className="text-xs text-secondary underline">Limpar filtros</button>}
      </BarraFiltros>

      {!f.limitado && <AbasNav<Aba> abas={[{ id: "problemas", titulo: "Problemas", contagem: lista.length }, { id: "maquinas", titulo: "Por máquina", contagem: maquinas.length }]} valor={aba} onChange={setAba} />}

      {q.isLoading && <p className="text-sm text-muted-foreground">Carregando alertas…</p>}

      {aba === "problemas" && !q.isLoading && !(q.error && !q.data) && (
        lista.length === 0 ? (
          <Painel><div className="flex flex-col items-center gap-2 py-8 text-center"><CheckCircle2 className="size-9 text-[#5DB534]" /><p className="font-semibold text-secondary">Nenhum alerta com esses filtros</p><p className="max-w-md text-sm text-muted-foreground">Quando uma máquina gerar um alerta, ele aparece aqui sozinho, em poucos minutos.</p></div></Painel>
        ) : (
          <div className="space-y-2">
            {lista.slice(0, mostrar).map(({ g }) => {
              const t = tituloPt(g.descricao); const c = CAT[g.categoria];
              return (
                <button key={`${g.principalId}|${g.chave}`} onClick={() => setAberto(g)} className="flex w-full overflow-hidden rounded-xl border bg-card text-left shadow-sm transition hover:shadow-md">
                  <div className="w-1.5 shrink-0" style={{ background: c.cor }} />
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 p-3">
                    <div className="min-w-0 flex-1 basis-64">
                      <div className="flex flex-wrap items-center gap-1.5"><CatBadge cat={g.categoria} /><Selos g={g} /></div>
                      <div className="mt-1 text-sm font-semibold leading-snug text-foreground">{t.texto}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground"><b className="text-secondary">{g.maquina}</b><FazendaChip codigo={g.fazenda} /><span>{tipoMaquina(g.tipoJd)}</span>{g.codigo && <span className="font-mono">{g.codigo}</span>}</div>
                    </div>
                    <div className="flex items-center gap-4">
                      <Serie serie={g.serie} cat={g.categoria} />
                      <div className="w-28 text-right"><div className="text-sm font-semibold text-secondary">{haQuanto(g.ultimo)}</div><div className="text-[11px] text-muted-foreground">{g.eventos} {g.eventos === 1 ? "registro" : "registros"} · {g.diasTotal} {g.diasTotal === 1 ? "dia" : "dias"}</div></div>
                    </div>
                  </div>
                </button>
              );
            })}
            {lista.length > mostrar && <button onClick={() => setMostrar((m) => m + LIMITE)} className="w-full rounded-lg border bg-card py-2 text-sm text-secondary hover:bg-muted">Mostrar mais ({lista.length - mostrar} restantes)</button>}
          </div>
        )
      )}

      {aba === "maquinas" && !q.isLoading && (
        <Painel>
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground"><tr><th className="px-2 py-2 text-left font-medium">Máquina</th><th className="px-2 text-left font-medium">Fazenda</th><th className="px-2 text-right font-medium">Graves</th><th className="px-2 text-right font-medium">Médios</th><th className="px-2 text-right font-medium">Info</th><th className="px-2 text-right font-medium">Ativos</th><th className="px-2 text-right font-medium">Recorr.</th><th className="px-2 text-right font-medium">Persist.</th><th className="px-2 text-right font-medium">Último</th></tr></thead>
              <tbody>
                {maquinas.slice(0, 150).map((m) => (
                  <tr key={m.principalId} onClick={() => { setBusca(m.maquina); setAba("problemas"); }} className="cursor-pointer border-t hover:bg-primary/10">
                    <td className="px-2 py-2"><b className="text-secondary">{m.maquina}</b><div className="text-[11px] text-muted-foreground">{tipoMaquina(m.tipoJd)}</div></td>
                    <td className="px-2"><FazendaChip codigo={m.fazenda} /></td>
                    {([m.GRAVE, m.MEDIO, m.INFO] as number[]).map((n, i) => <td key={i} className="px-2 text-right tabular-nums" style={{ color: n ? CAT[(["GRAVE", "MEDIO", "INFO"] as Cat[])[i]!].cor : undefined, fontWeight: n ? 700 : 400 }}>{n || "—"}</td>)}
                    <td className="px-2 text-right tabular-nums">{m.ativos || "—"}</td><td className="px-2 text-right tabular-nums">{m.rec || "—"}</td><td className="px-2 text-right tabular-nums">{m.pers || "—"}</td>
                    <td className="px-2 text-right text-xs text-muted-foreground">{haQuanto(m.ultimo)}</td>
                  </tr>
                ))}
                {maquinas.length === 0 && <tr><td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">Nenhuma máquina com alerta nesse período.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Clique em uma máquina para ver os problemas dela. Máquinas sem alerta no período não aparecem. {fmt(maquinas.length, 0)} máquinas listadas.</p>
        </Painel>
      )}

      {!f.limitado && <div className="rounded-lg border border-dashed p-3 text-xs leading-relaxed text-muted-foreground">
        <b className="text-foreground">Como ler:</b>{" "}
        <b style={{ color: CAT.GRAVE.cor }}>Grave</b> exige parada ou atenção imediata (alerta vermelho da John Deere); <b style={{ color: CAT.MEDIO.cor }}>Médio</b> é falha que reduz desempenho ou precisa de revisão (amarelo); <b style={{ color: CAT.INFO.cor }}>Informação</b> são avisos e calibrações (azul/cinza). Um mesmo problema numa máquina aparece uma vez só, com a contagem de registros. <b>Ativo</b>: registrado nas últimas 24 h. <b>Recorrente</b>: apareceu em 3 ou mais dos últimos 7 dias. <b>Persistente</b>: vem se repetindo há mais de 2 semanas, em 10 ou mais dias diferentes, e ainda ocorreu nos últimos 3 dias.
      </div>}

      <GavetaAlerta g={aberto} onClose={() => { setAberto(null); setDoAviso([]); }} outros={doAviso} onTrocar={setAberto} />
    </div>
  );
}
