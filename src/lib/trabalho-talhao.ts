import type { TrabalhoDia } from "./trabalho";

/**
 * Trabalho de um talhão: tudo o que as máquinas fizeram da mesma operação no mesmo talhão, junto.
 * A John Deere separa por máquina, por dia e até por nome de produto ("KCL" e "KCL -R1" viram operações diferentes);
 * aqui isso vira uma linha só (um cartão, um mapa, um PDF), e as máquinas aparecem dentro do relatório.
 */

/** Dias sem trabalho que separam um trabalho do seguinte no mesmo talhão (o KCL da soja e, meses depois, o do algodão). */
export const FOLGA_DIAS = 15;

/** Só operação que veio da John Deere tem mapa (lançamento feito à mão não tem). */
export const temMapa = (op: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(op);

const semProduto = (p: string) => !p.trim() || /^-+$/.test(p.trim());
/** Nome como a máquina grava → nome para comparar: "KCL -R1", "KCL~45 DAE" e "kcl" são o mesmo KCL. */
export const normalizarProduto = (nome: string) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/~|\s+-/)[0]!.replace(/\s+/g, " ").trim();

/**
 * Produto que identifica o trabalho. Aplicação é por produto (pelo de-para do cadastro, quando o nome está nele);
 * plantio, colheita e preparo são um trabalho só no talhão, seja qual for a variedade.
 */
export function chaveProduto(atividade: string, produto: string, depara?: ReadonlyMap<string, string> | null): string {
  if (atividade !== "FERTILIZANTE" && atividade !== "PULVERIZACAO") return "";
  if (semProduto(produto)) return "—";
  return normalizarProduto(depara?.get(produto.trim()) ?? produto);
}

/** De-para do cadastro: nome que a máquina grava → produto padrão (só os nomes já ligados a um produto). */
export const deparaDe = (produtos?: { nomeJd: string; produto: string }[] | null): Map<string, string> => new Map((produtos ?? []).filter((p) => p.produto).map((p) => [p.nomeJd.trim(), p.produto]));

export interface TrabalhoTalhao {
  chave: string;
  fazenda: string; talhao: string; atividade: string;
  /** Produto (aplicação) ou variedades (plantio e colheita), para mostrar. */
  produto: string;
  ini: string; fim: string;
  linhas: TrabalhoDia[];
  /** Operações da John Deere que formam o trabalho (as que têm mapa), da maior área para a menor. */
  ops: string[];
  ha: number; horas: number; litros: number; dias: number; maquinas: string[];
  taxa: number | null; alvo: number | null; unid: string;
}

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000);
const media = (linhas: TrabalhoDia[], f: (r: TrabalhoDia) => number | null, peso: (r: TrabalhoDia) => number) => {
  let s = 0, w = 0;
  for (const r of linhas) { const v = f(r), p = peso(r); if (v != null && p > 0) { s += v * p; w += p; } }
  return w > 0 ? s / w : null;
};
const haAplic = (r: TrabalhoDia) => r.haAplicada ?? r.ha;

function montar(linhas: TrabalhoDia[], pk: string, depara?: ReadonlyMap<string, string> | null): TrabalhoTalhao {
  const a = linhas[0]!, dias = [...new Set(linhas.map((r) => r.dia))].sort();
  const nomes = [...new Set(linhas.map((r) => r.produto.trim()).filter((p) => !semProduto(p)))];
  const padrao = [...new Set(nomes.map((n) => depara?.get(n)).filter((x): x is string => !!x))];
  const haDaOp = new Map<string, number>();
  for (const r of linhas) if (temMapa(r.operationId)) haDaOp.set(r.operationId, (haDaOp.get(r.operationId) ?? 0) + r.ha);
  return {
    chave: [a.fazenda, a.talhao, a.atividade, pk, dias[0]].join("|"),
    fazenda: a.fazenda, talhao: a.talhao, atividade: a.atividade,
    // aplicação: o nome do cadastro quando todos os nomes da máquina caem no mesmo produto; senão, os nomes como vieram
    produto: pk && padrao.length === 1 && nomes.every((n) => depara?.get(n)) ? padrao[0]! : nomes.join(", "),
    ini: dias[0]!, fim: dias[dias.length - 1]!, linhas,
    ops: [...haDaOp.entries()].sort((x, y) => y[1] - x[1]).map(([op]) => op),
    ha: linhas.reduce((s, r) => s + r.ha, 0), horas: linhas.reduce((s, r) => s + r.horas, 0), litros: linhas.reduce((s, r) => s + (r.litros ?? 0), 0),
    dias: dias.length, maquinas: [...new Set(linhas.map((r) => r.maquina).filter(Boolean))].sort(),
    taxa: media(linhas, (r) => r.taxaAplicada, haAplic), alvo: media(linhas, (r) => r.taxaAlvo, haAplic), unid: linhas.find((r) => r.taxaUnid)?.taxaUnid ?? "",
  };
}

/** Junta as linhas (dia × máquina) em trabalhos por talhão: mesma operação e produto, sem parada maior que FOLGA_DIAS. */
export function agruparTrabalhos(linhas: TrabalhoDia[], depara?: ReadonlyMap<string, string> | null): TrabalhoTalhao[] {
  const baldes = new Map<string, { pk: string; linhas: TrabalhoDia[] }>();
  for (const r of linhas) {
    const pk = chaveProduto(r.atividade, r.produto, depara), k = [r.fazenda, r.talhao, r.atividade, pk].join("|");
    const b = baldes.get(k);
    if (b) b.linhas.push(r); else baldes.set(k, { pk, linhas: [r] });
  }
  const out: TrabalhoTalhao[] = [];
  for (const { pk, linhas: ls } of baldes.values()) {
    ls.sort((x, y) => x.dia.localeCompare(y.dia) || x.maquina.localeCompare(y.maquina));
    let ini = 0;
    for (let i = 1; i <= ls.length; i++) {
      if (i === ls.length || diasEntre(ls[i - 1]!.dia, ls[i]!.dia) > FOLGA_DIAS) { out.push(montar(ls.slice(ini, i), pk, depara)); ini = i; }
    }
  }
  return out.sort((x, y) => y.fim.localeCompare(x.fim) || x.fazenda.localeCompare(y.fazenda) || x.talhao.localeCompare(y.talhao, "pt-BR", { numeric: true }) || x.atividade.localeCompare(y.atividade) || y.ha - x.ha);
}

/** O trabalho do talhão a que pertence a linha (talhão, atividade, produto e dia) de onde o mapa foi aberto. */
export function acharTrabalho(trabalhos: TrabalhoTalhao[], alvo: { fazenda: string; talhao: string; atividade: string; produto: string; dia: string }, depara?: ReadonlyMap<string, string> | null): TrabalhoTalhao | null {
  const pk = chaveProduto(alvo.atividade, alvo.produto, depara);
  const prefixo = [alvo.fazenda, alvo.talhao, alvo.atividade, pk].join("|") + "|";
  const dist = (t: TrabalhoTalhao) => (alvo.dia < t.ini ? diasEntre(alvo.dia, t.ini) : alvo.dia > t.fim ? diasEntre(t.fim, alvo.dia) : 0);
  let melhor: TrabalhoTalhao | null = null;
  for (const t of trabalhos) if (t.chave.startsWith(prefixo) && (!melhor || dist(t) < dist(melhor))) melhor = t;
  return melhor;
}

export interface MaquinaNoTrabalho {
  maquina: string; operadores: string[]; dias: number;
  ha: number; horas: number; litros: number;
  velocidade: number | null; taxa: number | null; alvo: number | null; unid: string;
}

/** O que cada máquina fez no trabalho, da que fez mais área para a que fez menos. */
export function porMaquina(linhas: TrabalhoDia[]): MaquinaNoTrabalho[] {
  const m = new Map<string, TrabalhoDia[]>();
  for (const r of linhas) { const k = r.maquina || "—"; const a = m.get(k); if (a) a.push(r); else m.set(k, [r]); }
  return [...m.entries()].map(([maquina, ls]) => ({
    maquina, operadores: [...new Set(ls.map((r) => r.operador).filter(Boolean))], dias: new Set(ls.map((r) => r.dia)).size,
    ha: ls.reduce((s, r) => s + r.ha, 0), horas: ls.reduce((s, r) => s + r.horas, 0), litros: ls.reduce((s, r) => s + (r.litros ?? 0), 0),
    velocidade: media(ls, (r) => r.velocidade, (r) => r.horas), taxa: media(ls, (r) => r.taxaAplicada, haAplic), alvo: media(ls, (r) => r.taxaAlvo, haAplic), unid: ls.find((r) => r.taxaUnid)?.taxaUnid ?? "",
  })).sort((a, b) => b.ha - a.ha || a.maquina.localeCompare(b.maquina));
}
