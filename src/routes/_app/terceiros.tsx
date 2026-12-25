import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/layout/page-header";
import { Painel, Tabela, dm, fmt, type Coluna } from "@/components/gms/kit";
import { BarraEstadosColheita } from "@/components/colheita/estados";
import { useAlertasPainel } from "@/lib/alertas";
import { COR_GRUPO, CULTURA, NOME_GRUPO, PERIODOS_COLHEITA, culturasDe, linhasMaquina, porGrupo, porParceiro, resumirPainel, usePainelColheita, type Grupo, type LinhaMaquina, type PeriodoColheita, type TotalColheita } from "@/lib/colheita-painel";
import { FAZENDAS, nomeFazenda, useFiltros } from "@/lib/filtros";
import { META_UTILIZACAO, motorDe, pctUso } from "@/lib/frota";
import { useFrota } from "@/lib/frota-uso";
import { QK_PARCEIROS, listParceiros } from "@/lib/terceiras";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/terceiros")({
  head: () => ({ meta: [{ title: "GMS × Terceiros — HUB GMS" }, { name: "description", content: "Colheita da frota GMS e dos terceiros, lado a lado." }] }),
  component: Terceiros,
});

const frotaDe = (m: LinhaMaquina) => (m.grupo === "TERCEIROS" ? m.parceiroNome || "Terceiros" : NOME_GRUPO[m.grupo]);

function CartaoGrupo({ g, t, total, m }: { g: Grupo; t: TotalColheita; total: number; m: ReturnType<typeof motorDe> }) {
  const uso = m.uso ? pctUso(m.uso) : null;
  const itens: [string, string][] = [["Eficiência", t.haHora == null ? "—" : `${fmt(t.haHora)} ha/h`], ["Consumo", t.lHa == null ? "—" : `${fmt(t.lHa)} l/ha`], ["Por máquina no dia", t.haDiaMaquina == null ? "—" : `${fmt(t.haDiaMaquina, 0)} ha`], ["Colheitadeiras", String(t.maquinas)]];
  return (
    <section className="rounded-xl border bg-card p-4 shadow-sm" style={{ borderTop: `5px solid ${COR_GRUPO[g]}` }}>
      <div className="flex items-baseline justify-between"><h2 className="text-base font-bold text-secondary">{g === "GMS" ? "Frota GMS" : "Terceiros"}</h2><span className="text-xs text-muted-foreground">{total > 0 ? `${fmt((100 * t.ha) / total, 0)}% da área` : ""}</span></div>
      <div className="mt-1 text-3xl font-extrabold tabular-nums text-secondary">{fmt(t.ha, 0)} <span className="text-base font-semibold text-muted-foreground">ha colhidos</span></div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">{itens.map(([k, v]) => <div key={k}><dt className="text-[11px] text-muted-foreground">{k}</dt><dd className="text-base font-bold tabular-nums">{v}</dd></div>)}</dl>
      <div className="mt-4 border-t pt-3">
        <div className="mb-1.5 flex items-baseline justify-between text-xs"><b>Motor ligado nos últimos 7 dias</b><span className="text-muted-foreground">trabalhando <b className="text-foreground" style={g === "GMS" && uso != null ? { color: uso >= META_UTILIZACAO ? "#2E7D32" : "#B9741A" } : undefined}>{uso == null ? "—" : `${fmt(uso, 0)}%`}</b>{g === "GMS" ? ` · meta ${META_UTILIZACAO}%` : ""}</span></div>
        <BarraEstadosColheita e={m.colheita} />
      </div>
    </section>
  );
}

const CONEXAO = { CONECTADA: ["Conectada", "#5DB534"], PENDENTE: ["Aguardando conexão", "#E1B75A"], SEM_ACESSO: ["Sem acesso", "#C23B22"] } as const;

function Terceiros() {
  const f = useFiltros();
  const q = usePainelColheita(f.safra);
  const parc = useQuery({ queryKey: QK_PARCEIROS, queryFn: listParceiros, retry: false });
  const alertas = useAlertasPainel();
  const [agora] = useState(() => Date.now());
  const fr = useFrota(agora);
  const [periodo, setPeriodo] = useState<PeriodoColheita>("7d");
  const [escolha, setEscolha] = useState("");
  const [frota, setFrota] = useState<Grupo | "">("");

  const p = q.data;
  const culturas = useMemo(() => (p ? culturasDe(p) : []), [p]);
  const cultura = culturas.includes(escolha) ? escolha : culturas[0] ?? "SOYBEANS";
  const r = p ? resumirPainel(p, cultura, f.fazenda) : null;
  const g = p ? porGrupo(p, cultura, periodo, f.fazenda) : null;
  const total = g ? g.GMS.ha + g.TERCEIROS.ha + g.SEM_MAQUINA.ha : 0;
  const maquinas = useMemo(() => (p ? linhasMaquina(p, cultura, periodo, f.fazenda).filter((m) => !frota || m.grupo === frota) : []), [p, cultura, periodo, f.fazenda, frota]);
  const parceiros = p ? porParceiro(p, cultura, periodo, f.fazenda) : [];
  const alertasDe = useMemo(() => {
    const m = new Map<string, { graves: number; medios: number }>(), lim = agora - 7 * 86400000;
    for (const a of alertas.data ?? []) {
      if (a.categoria === "INFO" || new Date(a.ultimo).getTime() < lim) continue;
      const x = m.get(a.serial) ?? { graves: 0, medios: 0 }; if (a.categoria === "GRAVE") x.graves++; else x.medios++; m.set(a.serial, x);
    }
    return m;
  }, [alertas.data, agora]);
  const porDia = useMemo(() => (p?.dias ?? []).filter((d) => d.cultura === cultura).map((d) => {
    const v = f.fazenda ? d.porFazenda[f.fazenda] : null;
    return { dia: dm(d.dia), GMS: Math.round(f.fazenda ? (v ? v.ha - v.terceiros - v.sem : 0) : d.gms), Terceiros: Math.round(f.fazenda ? v?.terceiros ?? 0 : d.terceiros), "Sem identificação": Math.round(f.fazenda ? v?.sem ?? 0 : d.sem) };
  }), [p, cultura, f.fazenda]);
  const porFaz = useMemo(() => (p ? FAZENDAS.map((fz) => ({ fz, g: porGrupo(p, cultura, periodo, fz.codigo) })).filter((x) => x.g.GMS.ha + x.g.TERCEIROS.ha + x.g.SEM_MAQUINA.ha > 0) : []), [p, cultura, periodo]);
  const usoMotor = (m: LinhaMaquina) => { const u = fr.porMaquina.get(m.serial) ?? fr.porMaquinaTerceira.get(m.serial); return u ? pctUso(u) : null; };
  // o motor é o das máquinas que colheram nos últimos 7 dias
  const motor = (x: Grupo) => motorDe(p ? linhasMaquina(p, cultura, "7d", f.fazenda).filter((m) => m.grupo === x).map((m) => m.serial) : [], [fr.porMaquina, fr.porMaquinaTerceira], fr.colhMaquina);

  const colunas: Coluna<LinhaMaquina>[] = [
    { id: "maq", titulo: "Máquina", valor: (m) => m.maquina, celula: (m) => <b className="whitespace-nowrap text-secondary">{m.maquina}</b> },
    { id: "frota", titulo: "Frota", valor: frotaDe, celula: (m) => <span className="inline-flex items-center gap-1.5"><i className="size-2 shrink-0 rounded-full" style={{ background: COR_GRUPO[m.grupo] }} />{frotaDe(m)}</span> },
    { id: "faz", titulo: "Fazenda", valor: (m) => m.fazendas.join(", ") },
    { id: "ha", titulo: "ha", alinhar: "right", valor: (m) => m.ha, celula: (m) => <b>{fmt(m.ha)}</b> },
    { id: "ef", titulo: "ha/h", alinhar: "right", valor: (m) => m.haHora, celula: (m) => fmt(m.haHora) },
    { id: "lha", titulo: "l/ha", alinhar: "right", valor: (m) => m.lHa, celula: (m) => fmt(m.lHa) },
    { id: "hadia", titulo: "ha/dia", alinhar: "right", valor: (m) => m.haDiaMaquina, celula: (m) => fmt(m.haDiaMaquina, 0) },
    { id: "uso", titulo: "Motor trabalhando", alinhar: "right", valor: usoMotor, celula: (m) => { const u = usoMotor(m); return u == null ? "—" : `${fmt(u, 0)}%`; } },
    { id: "al", titulo: "Alertas", alinhar: "right", valor: (m) => { const a = alertasDe.get(m.serial); return a ? a.graves * 100 + a.medios : 0; }, celula: (m) => { const a = alertasDe.get(m.serial); return !a ? "—" : <span>{a.graves > 0 && <b style={{ color: "#C23B22" }}>{a.graves} {a.graves === 1 ? "grave" : "graves"}</b>}{a.graves > 0 && a.medios > 0 && " · "}{a.medios > 0 && <span style={{ color: "#B9741A" }}>{a.medios} {a.medios === 1 ? "médio" : "médios"}</span>}</span>; } },
    { id: "ult", titulo: "Último dia", alinhar: "right", valor: (m) => m.ultimo, celula: (m) => dm(m.ultimo) },
  ];

  return (
    <div className="space-y-5">
      <PageHeader grupo="Analisar" title="GMS × Terceiros" description={`Colheita de ${(CULTURA[cultura] ?? cultura).toLowerCase()} · safra ${f.safra} · ${f.fazenda ? nomeFazenda(f.fazenda) : "todas as fazendas"}`}>
        <div className="flex flex-wrap items-center gap-2">
          {culturas.length > 1 && <select value={cultura} onChange={(e) => setEscolha(e.target.value)} className="h-9 rounded-md border bg-card px-2 text-sm" aria-label="Cultura">{culturas.map((c) => <option key={c} value={c}>{CULTURA[c] ?? c}</option>)}</select>}
          <div className="flex overflow-hidden rounded-md border bg-card text-sm">{PERIODOS_COLHEITA.map((x) => <button key={x.valor} onClick={() => setPeriodo(x.valor)} className={cn("h-9 px-3", periodo === x.valor ? "bg-secondary font-semibold text-secondary-foreground" : "hover:bg-muted")}>{x.nome}</button>)}</div>
        </div>
      </PageHeader>

      {q.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {q.error && !p && <Painel><p className="text-sm">Não foi possível carregar a colheita agora. O Hub tenta de novo sozinho.</p></Painel>}

      {r && !r.inicio && (
        <Painel><p className="text-sm">A colheita de {(CULTURA[cultura] ?? cultura).toLowerCase()} ainda não começou{f.fazenda ? ` em ${nomeFazenda(f.fazenda)}` : ""}.{r.previsto ? <> Primeiro talhão previsto para <b>{dm(r.previsto)}</b>.</> : null} Assim que as máquinas enviarem os primeiros hectares, a comparação aparece aqui.</p></Painel>
      )}

      {g && r?.inicio && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <CartaoGrupo g="GMS" t={g.GMS} total={total} m={motor("GMS")} />
            <CartaoGrupo g="TERCEIROS" t={g.TERCEIROS} total={total} m={motor("TERCEIROS")} />
          </div>

          {g.SEM_MAQUINA.ha >= 1 && <p className="text-sm text-muted-foreground"><i className="mr-1.5 inline-block size-2 rounded-full" style={{ background: COR_GRUPO.SEM_MAQUINA }} />Mais <b className="text-foreground">{fmt(g.SEM_MAQUINA.ha, 0)} ha</b> colhidos sem máquina identificada ({fmt((100 * g.SEM_MAQUINA.ha) / total, 0)}% da área).</p>}

          <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
            <Painel titulo="Hectares colhidos por dia">
              <div style={{ height: 260 }}>
                <ResponsiveContainer>
                  <BarChart data={porDia}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="dia" /><YAxis width={44} /><Tooltip formatter={(v) => `${fmt(Number(v), 0)} ha`} /><Legend formatter={(v) => <span style={{ color: "#222" }}>{v}</span>} />
                    <Bar dataKey="GMS" stackId="a" fill={COR_GRUPO.GMS} isAnimationActive={false} /><Bar dataKey="Terceiros" stackId="a" fill={COR_GRUPO.TERCEIROS} isAnimationActive={false} />{porDia.some((d) => d["Sem identificação"] > 0) && <Bar dataKey="Sem identificação" stackId="a" fill={COR_GRUPO.SEM_MAQUINA} isAnimationActive={false} />}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Painel>
            <Painel titulo="Por fazenda e por parceiro">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground"><tr><th className="py-1 text-left font-medium">Fazenda</th><th className="text-right font-medium">GMS (ha)</th><th className="text-right font-medium">Terceiros (ha)</th><th className="text-right font-medium">% terceiros</th></tr></thead>
                <tbody>{porFaz.map(({ fz, g: x }) => <tr key={fz.codigo} className="border-t"><td className="py-1.5 font-medium text-secondary">{fz.nome}</td><td className="text-right tabular-nums">{fmt(x.GMS.ha, 0)}</td><td className="text-right tabular-nums">{fmt(x.TERCEIROS.ha, 0)}</td><td className="text-right tabular-nums">{fmt((100 * x.TERCEIROS.ha) / (x.GMS.ha + x.TERCEIROS.ha + x.SEM_MAQUINA.ha), 0)}%</td></tr>)}</tbody>
              </table>
              {parceiros.length > 0 && (
                <table className="mt-4 w-full text-sm">
                  <thead className="text-xs text-muted-foreground"><tr><th className="py-1 text-left font-medium">Parceiro</th><th className="text-right font-medium">ha</th><th className="text-right font-medium">ha/h</th><th className="text-right font-medium">l/ha</th><th className="text-right font-medium">Máq.</th></tr></thead>
                  <tbody>{parceiros.map((x) => <tr key={x.parceiro} className="border-t"><td className="py-1.5 font-medium text-secondary">{x.nome}</td><td className="text-right tabular-nums">{fmt(x.ha, 0)}</td><td className="text-right tabular-nums">{fmt(x.haHora)}</td><td className="text-right tabular-nums">{fmt(x.lHa)}</td><td className="text-right tabular-nums">{x.maquinas}</td></tr>)}</tbody>
                </table>
              )}
            </Painel>
          </div>

          <Painel titulo="Colheitadeiras" acoes={<div className="flex overflow-hidden rounded-md border text-xs">{(["", "GMS", "TERCEIROS"] as const).map((x) => <button key={x || "todas"} onClick={() => setFrota(x)} className={cn("h-8 px-2.5", frota === x ? "bg-secondary font-semibold text-secondary-foreground" : "bg-card hover:bg-muted")}>{x ? NOME_GRUPO[x] : "Todas"}</button>)}</div>}>
            <Tabela colunas={colunas} linhas={maquinas} chave={(m) => m.serial || m.maquina} exportar="colheitadeiras-gms-terceiros" vazio="Nenhuma colheitadeira com área neste período."
              cartao={{ titulo: (m) => m.maquina, destaque: (m) => <span className="text-sm font-bold tabular-nums">{fmt(m.ha)} ha</span>, campos: ["frota", "faz", "ef", "lha", "uso", "al"] }} />
          </Painel>
        </>
      )}

      {(parc.data ?? []).length > 0 && (
        <Painel titulo="Parceiros" acoes={<Link to="/cadastros" search={{ tab: "parceiros" }} className="text-xs text-secondary underline">Abrir cadastro</Link>}>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {(parc.data ?? []).filter((x) => x.ativo).map((x) => (
              <div key={x.codigo} className="rounded-lg border p-3">
                <div className="flex items-center justify-between gap-2"><b className="text-sm text-secondary">{x.nome}</b>{x.codigo !== "outros" && <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: CONEXAO[x.conexao][1] }}>{CONEXAO[x.conexao][0]}</span>}</div>
                <div className="mt-1 text-xs text-muted-foreground">{x.fazendas.map(nomeFazenda).join(", ") || "Sem fazenda definida"} · {x.emUso} {x.emUso === 1 ? "máquina" : "máquinas"} em uso no Hub{x.ultimaColheita ? ` · última colheita ${dm(x.ultimaColheita)}` : ""}</div>
              </div>
            ))}
          </div>
        </Painel>
      )}
    </div>
  );
}
