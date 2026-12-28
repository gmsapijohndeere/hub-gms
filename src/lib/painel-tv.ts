import type { Andamento } from "./andamento";
import type { AnalisePrazo } from "./prazos";
import type { MaquinaRisco } from "./frota";
import type { LinhaQuadro } from "./quadro-acao";
import type { TrabalhoDia } from "./trabalho";
import type { UtilizacaoDia } from "./utilizacao";
import { DIAS_COLHEITA_SEMANA, addDias, capacidadeDiaria } from "./colheita-prevista";
import { culturaNome, nomeOperacao } from "./operacoes-hoje";
import { figuraDe, type FiguraMaquina } from "./icones-relatorio";

/** Contas do painel da TV: junta operação e máquina para decidir. Os números de base são os mesmos das outras telas. */

/** Sobra de manobra, bordadura ou terraço entra nos totais, mas não vira uma frente: 1 ha na colheita e no plantio; nas aplicações, 5% do talhão. */
const FRENTE_MIN_HA = 1, FRENTE_MIN_PARTE = 0.05;
const familia = (c: string) => c.split("_")[0] ?? "";
const comCultura = (a: string) => a === "PLANTIO" || a === "COLHEITA";
export const curto = (nome: string) => nome.split(" - ")[0]!.trim();

/** Figura da máquina naquela operação: quem planta aparece com a plantadeira; colheita sem nome de máquina é uma colheitadeira. */
export function figuraNaOperacao(nome: string, atividade: string): FiguraMaquina {
  if (atividade === "PLANTIO") return "plantadeira";
  const f = figuraDe(nome);
  return atividade === "COLHEITA" && f === "trator" && !/^TR\b/i.test(nome) ? "colheitadeira" : f;
}

export interface MaquinaFrente { nome: string; figura: FiguraMaquina; ha: number; haHora: number | null; /** % do motor ligado trabalhando no dia */ usoPct: number | null; risco: MaquinaRisco | null }
export interface Frente {
  chave: string; fazenda: string; talhao: string; atividade: string; nome: string; maquinas: MaquinaFrente[]; ha: number; haHora: number | null;
  /** área do plano (plantio e colheita) ou do talhão (aplicações) */ meta: number | null; feito: number; falta: number | null; pct: number | null; /** horas de trabalho para acabar, com as máquinas que estão nela */ horas: number | null;
}
export interface EntradaFrentes { trabalho: TrabalhoDia[]; dia: string; andamento: Andamento[]; areas: { fazenda: string; talhao: string; areaHa: number | null }[]; utilizacao: UtilizacaoDia[]; risco: MaquinaRisco[] }

const IDENT = /^(harvester|combine|tractor|sprayer|sem identifica)/i;
export const nomeMaquina = (n: string) => (!n || IDENT.test(n) ? "Sem identificação" : curto(n));

/** Uma linha por talhão e operação do dia, com as máquinas que estão nela. */
export function montarFrentes(e: EntradaFrentes): Frente[] {
  const grupos = new Map<string, TrabalhoDia[]>();
  for (const d of e.trabalho) {
    if (d.dia !== e.dia || d.ha <= 0) continue;
    const k = [d.fazenda, d.talhao, d.atividade, comCultura(d.atividade) ? familia(d.cultura) : ""].join("|");
    grupos.set(k, [...(grupos.get(k) ?? []), d]);
  }
  const uso = new Map(usoPorMaquina(e.utilizacao.filter((u) => u.dia === e.dia)).map((u) => [u.maquina, u]));
  return [...grupos.entries()].map(([chave, ls]): Frente => {
    const a = ls[0]!, cult = comCultura(a.atividade) ? familia(a.cultura) : "";
    const por = new Map<string, { ha: number; horas: number }>();
    for (const d of ls) { const x = por.get(d.maquina) ?? { ha: 0, horas: 0 }; x.ha += d.ha; x.horas += d.horas; por.set(d.maquina, x); }
    const maquinas = [...por.entries()].filter(([, x]) => x.ha >= 0.1).map(([nome, x]): MaquinaFrente => ({
      nome, figura: figuraNaOperacao(nome, a.atividade), ha: x.ha, haHora: x.horas > 0 ? x.ha / x.horas : null, usoPct: uso.get(nome)?.pct ?? null, risco: e.risco.find((r) => r.maquina === nome) ?? null,
    })).sort((x, y) => y.ha - x.ha);
    const ha = ls.reduce((s, d) => s + d.ha, 0);
    let meta: number | null = null, feito = 0;
    if (cult) {
      const plano = e.andamento.filter((p) => p.tipo === a.atividade && p.fazenda === a.fazenda && p.talhao === a.talhao && familia(p.cultura) === cult);
      if (plano.length) { meta = plano.reduce((s, p) => s + p.meta, 0); feito = plano.reduce((s, p) => s + Math.min(p.realizado, p.meta), 0); }
    } else {
      // aplicação: quanto do talhão já recebeu o mesmo produto na semana
      const produtos = new Set(ls.map((d) => d.produto));
      meta = e.areas.find((g) => g.fazenda === a.fazenda && g.talhao === a.talhao)?.areaHa ?? null;
      feito = e.trabalho.filter((d) => d.dia <= e.dia && d.fazenda === a.fazenda && d.talhao === a.talhao && d.atividade === a.atividade && produtos.has(d.produto)).reduce((s, d) => s + d.ha, 0);
      if (meta != null) feito = Math.min(feito, meta);
    }
    const falta = meta != null && meta > 0 ? Math.max(0, meta - feito) : null, haHora = maquinas.reduce((s, m) => s + (m.haHora ?? 0), 0) || null;
    const pct = meta ? (100 * feito) / meta : null, acabou = pct != null && pct >= 95;
    return { chave, fazenda: a.fazenda, talhao: a.talhao, atividade: a.atividade, nome: nomeOperacao(a.atividade, a.cultura), maquinas, ha, haHora, meta, feito, falta: acabou ? 0 : falta, pct: acabou ? 100 : pct, horas: !acabou && falta != null && haHora ? falta / haHora : null };
  }).filter((f) => f.maquinas.length > 0 && f.ha >= (comCultura(f.atividade) ? FRENTE_MIN_HA : Math.max(FRENTE_MIN_HA, FRENTE_MIN_PARTE * (f.meta ?? 0))))
    // colheita e plantio primeiro; depois o que ainda não acabou, com mais área pela frente
    .sort((a, b) => ORDEM.indexOf(a.atividade) - ORDEM.indexOf(b.atividade) || Number(a.pct === 100) - Number(b.pct === 100) || (b.falta ?? 0) - (a.falta ?? 0) || b.ha - a.ha);
}
const ORDEM = ["COLHEITA", "PLANTIO", "PULVERIZACAO", "FERTILIZANTE", "PREPARO_SOLO"];

export interface UsoMaquina { maquina: string; fazenda: string; pct: number; ligadaS: number; paradaS: number }
export function usoPorMaquina(rows: UtilizacaoDia[]): UsoMaquina[] {
  const m = new Map<string, { fazenda: string; t: number; lig: number; oc: number }>();
  for (const u of rows) { const x = m.get(u.maquina) ?? { fazenda: u.fazenda, t: 0, lig: 0, oc: 0 }; x.t += u.trabalhandoS; x.lig += u.trabalhandoS + u.transporteS + u.ociosoS; x.oc += u.ociosoS; m.set(u.maquina, x); }
  return [...m.entries()].filter(([, x]) => x.lig > 0).map(([maquina, x]) => ({ maquina, fazenda: x.fazenda, pct: (100 * x.t) / x.lig, ligadaS: x.lig, paradaS: x.oc }));
}

/* ---------- decisões ---------- */
export type Peso = "acao" | "atencao";
export interface Decisao { chave: string; peso: Peso; atividade: string; figura: FiguraMaquina; fazenda: string; titulo: string; detalhe: string; acao: string }
/** Uma máquina que trabalhou menos que isto do tempo ligada, com 4 h ou mais de motor no dia, entra na lista. */
export const USO_BAIXO = 50;
const LIGADA_MIN_S = 4 * 3600;
const h = (s: number) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`; };
const n = (v: number, d = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const un = (v: number, s: string, p: string) => `${v} ${v === 1 ? s : p}`;

export interface EntradaDecisoes { hoje: string; frentes: Frente[]; quadro: LinhaQuadro[]; semana: SemanaFazenda[]; prazos: AnalisePrazo[]; andamento: Andamento[]; utilizacao: UtilizacaoDia[]; dia: string; quando: (iso: string) => string }
export function montarDecisoes(e: EntradaDecisoes): Decisao[] {
  const r: Decisao[] = [];
  const ondeEsta = new Map<string, Frente>();
  e.frentes.forEach((f) => f.maquinas.forEach((m) => { if (!ondeEsta.has(m.nome)) ondeEsta.set(m.nome, f); }));

  for (const l of e.quadro) {
    const { pronto: p, frota: q, espera: s } = l, fz = l.fazenda;
    if (p.nivel === "acao" || p.nivel === "atencao") r.push({ chave: `pronto|${fz}`, peso: p.nivel, atividade: "COLHEITA", figura: "colheitadeira", fazenda: fz, titulo: `${n(p.ha)} ha prontos para colher`, detalhe: `${un(p.talhoes, "talhão", "talhões")}${p.dias == null ? "" : ` · ${n(p.dias, 1)} dias de trabalho para a frota da fazenda`}`, acao: p.nivel === "acao" ? "Trazer colheitadeira" : "Colher primeiro" });
    else {
      const w = e.semana.find((x) => x.fazenda === fz);
      if (w && w.dias != null && w.dias > DIAS_COLHEITA_SEMANA) r.push({ chave: `semana|${fz}`, peso: "atencao", atividade: "COLHEITA", figura: "colheitadeira", fazenda: fz, titulo: `${n(w.ha)} ha para colher até ${dm(w.ate)}`, detalhe: `pede ${n(w.dias, 1)} dias de colheita; a semana costuma dar ${n(DIAS_COLHEITA_SEMANA, 1)}`, acao: "Reforçar a frota" });
    }
    if (q.nivel === "acao") r.push({ chave: `frota|${fz}`, peso: "acao", atividade: "COLHEITA", figura: "colheitadeira", fazenda: fz, titulo: `${q.hoje ?? 0} de ${q.total} colheitadeiras colheram hoje`, detalhe: "o restante da frota ainda não começou", acao: "Cobrar o início" });
    if (s.nivel === "acao" || s.nivel === "atencao") r.push({ chave: `espera|${fz}`, peso: s.nivel, atividade: "PLANTIO", figura: "plantadeira", fazenda: fz, titulo: `${n(s.ha)} ha colhidos esperando plantio`, detalhe: s.plantadeiras ? `${un(s.plantadeiras, "plantadeira", "plantadeiras")} · ${n(s.porPlantadeira ?? 0)} ha para cada uma` : "nenhuma plantadeira plantando", acao: s.plantadeiras ? (s.nivel === "acao" ? "Abrir turno da noite" : "Acompanhar") : "Mandar plantadeira" });
  }
  // falha grave em máquina que está em operação: é a que para a frente (as que só se repetem ficam na tela Alertas)
  for (const [nome, f] of ondeEsta) {
    const m = f.maquinas.find((x) => x.nome === nome)!, k = m.risco;
    if (!k || !k.graves) continue;
    r.push({ chave: `falha|${nome}`, peso: k.ativo ? "acao" : "atencao", atividade: f.atividade, figura: m.figura, fazenda: f.fazenda, titulo: `${curto(nome)}: ${k.falha}`, detalhe: `${f.nome} no ${f.talhao} · alerta grave ${e.quando(k.ultimo)}`, acao: "Verificar a máquina" });
  }
  // muito tempo ligada sem trabalhar, na operação de hoje
  usoPorMaquina(e.utilizacao.filter((u) => u.dia === e.dia)).filter((u) => u.pct < USO_BAIXO && u.ligadaS >= LIGADA_MIN_S && ondeEsta.has(u.maquina)).sort((a, b) => b.paradaS - a.paradaS).slice(0, 3).forEach((u) => {
    const f = ondeEsta.get(u.maquina)!;
    r.push({ chave: `uso|${u.maquina}`, peso: "atencao", atividade: f.atividade, figura: f.maquinas.find((m) => m.nome === u.maquina)!.figura, fazenda: f.fazenda, titulo: `${curto(u.maquina)} trabalhou só ${n(u.pct)}% do tempo ligada`, detalhe: `${f.nome} no ${f.talhao} · ${h(u.paradaS)} parada com o motor ligado`, acao: "Reduzir a espera" });
  });
  for (const p of e.prazos) if ((p.status === "em-risco" || p.status === "atrasado") && prazoVivo(p)) r.push({ chave: `prazo|${p.cultura}`, peso: p.status === "atrasado" ? "acao" : "atencao", atividade: "PLANTIO", figura: "plantadeira", fazenda: "", titulo: `Plantio de ${p.nome.toLowerCase()}: faltam ${n(p.restante)} ha`, detalhe: `prazo ${dm(p.prazo)}${p.haPorDiaNecessario ? ` · precisa de ${n(p.haPorDiaNecessario)} ha por dia` : ""}${p.ritmoAtual ? `, está em ${n(p.ritmoAtual)}` : ""}`, acao: "Aumentar o ritmo" });
  for (const a of e.andamento) {
    if (!comCultura(a.tipo) || a.situacao !== "EM_ANDAMENTO" || a.restante < 5 || !a.ultimoDia || a.ultimoDia > addDias(e.hoje, -3) || a.ultimoDia < addDias(e.hoje, -21)) continue;
    r.push({ chave: `parado|${a.id}`, peso: "atencao", atividade: a.tipo, figura: a.tipo === "PLANTIO" ? "plantadeira" : "colheitadeira", fazenda: a.fazenda, titulo: `${a.talhao} parado desde ${dm(a.ultimoDia)}`, detalhe: `${nomeOperacao(a.tipo, a.cultura)} · faltam ${n(a.restante)} ha`, acao: "Terminar o talhão" });
  }
  return r.map((d, i) => ({ d, i })).sort((a, b) => Number(a.d.peso === "atencao") - Number(b.d.peso === "atencao") || a.i - b.i).map((x) => x.d);
}
/** Prazo que venceu há mais de um mês é safra passada: não volta ao painel. */
export const prazoVivo = (p: Pick<AnalisePrazo, "status" | "diasRestantes">) => p.status !== "concluido" && p.status !== "concluido-atrasado" && p.diasRestantes >= -30;

/* ---------- próximos 7 dias ---------- */
export interface SemanaFazenda { fazenda: string; ate: string; ha: number; talhoes: { talhao: string; ha: number; data: string; cultura: string }[]; /** dias de colheita que essa área pede à frota da fazenda */ dias: number | null }
/** O que falta colher com data prevista até `dias` à frente, incluindo o que já passou da data. */
export function colheitaDaSemana(andamento: Andamento[], fazendas: string[], hoje: string, dias = 7): SemanaFazenda[] {
  const ate = addDias(hoje, dias);
  return fazendas.map((fazenda) => {
    const l = andamento.filter((a) => a.tipo === "COLHEITA" && a.fazenda === fazenda && a.situacao !== "CONCLUIDO" && a.situacao !== "ENCERRADO_MANUAL" && a.restante >= 2 && (a.realizado > 0 || (a.janelaIni !== "" && a.janelaIni <= ate)));
    const ha = l.reduce((s, a) => s + a.restante, 0), cap = capacidadeDiaria(fazenda);
    return { fazenda, ate, ha, dias: cap > 0 ? ha / cap : null, talhoes: l.map((a) => ({ talhao: a.talhao, ha: a.restante, data: a.realizado > 0 ? "" : a.janelaIni, cultura: culturaNome(a.cultura) })).sort((a, b) => a.data.localeCompare(b.data)) };
  }).filter((x) => x.ha > 0).sort((a, b) => (a.talhoes[0]?.data ?? "").localeCompare(b.talhoes[0]?.data ?? "") || b.ha - a.ha);
}

/** Figura do tipo de máquina do cadastro. */
export function figuraDoTipo(tipo: string): FiguraMaquina {
  const t = tipo.toLowerCase();
  return /algod/.test(t) ? "algodao" : /colhe/.test(t) ? "colheitadeira" : /distrib/.test(t) ? "distribuidor" : /pulver/.test(t) ? "pulverizador" : /plant/.test(t) ? "plantadeira" : /cami|ve[ií]c/.test(t) ? "caminhao" : /articul|9r|9\d{3}/.test(t) ? "trator-9r" : "trator";
}
