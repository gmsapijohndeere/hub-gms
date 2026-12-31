import type { QueryClient } from "@tanstack/react-query";
import { getSupabase } from "./supabase";

/**
 * Ajustes do Andamento: o que conta e o que não conta nos relatórios e no VAR, para todas as operações.
 * Nada da John Deere é apagado: uma linha (operação + máquina + dia) ou um período sai da conta e pode voltar,
 * e o que a máquina não enviou é lançado à mão. Tudo passa pelas funções app_ajuste_* e app_lancamento_* do banco.
 */
export type Atividade = "PLANTIO" | "COLHEITA" | "PULVERIZACAO" | "FERTILIZANTE" | "PREPARO_SOLO";
export const ATIVIDADES: { id: Atividade; nome: string }[] = [
  { id: "PLANTIO", nome: "Plantio" }, { id: "COLHEITA", nome: "Colheita" }, { id: "PULVERIZACAO", nome: "Pulverização" },
  { id: "FERTILIZANTE", nome: "Fertilizante" }, { id: "PREPARO_SOLO", nome: "Preparo de solo" },
];
export const NOME_ATIVIDADE: Record<string, string> = Object.fromEntries(ATIVIDADES.map((a) => [a.id, a.nome]));
export const NOME_CULTURA: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz", MILLET: "Milheto", BARLEY: "Cevada" };
/** Culturas do cadastro: são as que o lançamento à mão aceita. */
export const CULTURAS_CADASTRO = ["SOYBEANS", "CORN", "COTTON", "RICE"].map((id) => ({ id, nome: NOME_CULTURA[id]! }));
export const nomeAtividade = (a: string) => NOME_ATIVIDADE[a] ?? a;
export const nomeCultura = (c: string) => (c === "NONE" ? "" : NOME_CULTURA[c] ?? c);

export const MOTIVOS = ["Teste ou manutenção", "Máquina registrou no talhão errado", "Dado duplicado", "Área passada sem trabalhar", "Outro"] as const;

/**
 * OK: conta · DESCARTADO: tirada por alguém (na linha ou por regra de período) · AUTOMATICO: colheita registrada por máquina que não colhe ·
 * DUPLICADO: a mesma colheita já conta pela outra conta da John Deere (GMS e parceiro) ·
 * OPERACAO_FORA: operação sem área válida ou desconsiderada por inteiro · MANUAL: lançada à mão ·
 * MANUAL_PARCIAL: a máquina registrou parte, conta a diferença · SUBSTITUIDO: a máquina enviou o dado e o lançamento deixou de contar.
 */
export type SituacaoLinha = "OK" | "DESCARTADO" | "AUTOMATICO" | "DUPLICADO" | "OPERACAO_FORA" | "MANUAL" | "MANUAL_PARCIAL" | "SUBSTITUIDO";
export type FiltroSituacao = "" | "CONTANDO" | "FORA" | "MANUAL";

export interface LinhaAjuste {
  chave: string; origem: "MAQUINA" | "MANUAL"; lancamentoId: number | null; operationId: string; serial: string;
  dia: string; fazenda: string; talhao: string; atividade: string; cultura: string;
  maquina: string; maquinaJd: string; tipoMaquina: string; parceiro: string; operador: string; item: string; seletiva: boolean;
  ha: number; haConta: number; horas: number | null; combustivel: number | null;
  situacao: SituacaoLinha; motivo: string; ajusteId: number | null; ajusteRegra: boolean; ajusteAcao: string; ajustePor: string; ajusteEm: string;
  observacao: string; variedadeId: string; produtoId: string; dose: number | null; produtividadeSc: number | null;
}
export interface RegraPeriodo {
  id: number; ini: string; fim: string; fazenda: string; talhao: string; atividade: string; cultura: string; serial: string; maquina: string; incluiMotor: boolean;
  motivo: string; observacao: string; criadoPor: string; criadoEm: string; desfeitoPor: string; desfeitoEm: string; linhas: number; ha: number;
}
/** Identificação de uma linha da máquina no banco. */
export interface RefLinha { operation_id: string; serial: string; dia: string }
export interface CriterioPeriodo { ini: string; fim: string; fazenda: string; talhao: string; atividade: string; cultura: string; serial: string }
export interface Previa { linhas: number; maquinas: number; talhoes: number; ha: number }

const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown): number | null => (v == null ? null : Number(v));

function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}
async function gravar(fn: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await sb().rpc(fn, args);
  if (error) throw new Error(error.message);
  return (data ?? {}) as Record<string, unknown>;
}

export function paraLinha(r: Record<string, unknown>): LinhaAjuste {
  const manual = s(r["origem"]) === "MANUAL";
  const operationId = s(r["operation_id"]), serial = s(r["serial"]), dia = s(r["dia"]);
  return {
    chave: manual ? operationId : `${operationId}|${serial}|${dia}`, origem: manual ? "MANUAL" : "MAQUINA", lancamentoId: n(r["lancamento_id"]), operationId, serial, dia,
    fazenda: s(r["fazenda"]), talhao: s(r["talhao"]), atividade: s(r["atividade"]), cultura: s(r["cultura"]),
    maquina: s(r["maquina"]), maquinaJd: s(r["maquina_jd"]), tipoMaquina: s(r["tipo_maquina"]), parceiro: s(r["parceiro"]), operador: s(r["operador"]), item: s(r["item"]), seletiva: Boolean(r["seletiva"]),
    ha: n(r["ha"]) ?? 0, haConta: n(r["ha_conta"]) ?? 0, horas: n(r["horas"]), combustivel: n(r["combustivel_l"]),
    situacao: (s(r["situacao"]) || "OK") as SituacaoLinha, motivo: s(r["motivo"]), ajusteId: n(r["ajuste_id"]), ajusteRegra: Boolean(r["ajuste_regra"]), ajusteAcao: s(r["ajuste_acao"]),
    ajustePor: s(r["ajuste_por"]), ajusteEm: s(r["ajuste_em"]), observacao: s(r["observacao"]), variedadeId: s(r["variedade_id"]), produtoId: s(r["produto_id"]),
    dose: n(r["dose"]), produtividadeSc: n(r["produtividade_sc"]),
  };
}

/** Linhas do período. Fazenda e talhão são filtrados no banco para baixar só o necessário. */
export async function listLinhasAjuste(ini: string, fim: string, filtro: { fazenda?: string; talhao?: string } = {}): Promise<LinhaAjuste[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    let q = sb().rpc("app_ajustes_linhas_rpc", { p_ini: ini, p_fim: fim });
    if (filtro.fazenda) q = q.eq("fazenda", filtro.fazenda);
    if (filtro.talhao) q = q.eq("talhao", filtro.talhao);
    const { data, error } = await q.range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out.map(paraLinha);
}

export async function listRegras(): Promise<RegraPeriodo[]> {
  const { data, error } = await sb().rpc("app_ajustes_regras_rpc");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: Number(r["id"]), ini: s(r["dia_ini"]), fim: s(r["dia_fim"]), fazenda: s(r["fazenda"]), talhao: s(r["talhao"]), atividade: s(r["atividade"]), cultura: s(r["cultura"]),
    serial: s(r["serial"]), maquina: s(r["maquina"]), incluiMotor: Boolean(r["inclui_motor"]), motivo: s(r["motivo"]), observacao: s(r["observacao"]),
    criadoPor: s(r["criado_por"]), criadoEm: s(r["criado_em"]), desfeitoPor: s(r["desfeito_por"]), desfeitoEm: s(r["desfeito_em"]), linhas: n(r["linhas"]) ?? 0, ha: n(r["ha"]) ?? 0,
  }));
}

export async function previaPeriodo(c: CriterioPeriodo): Promise<Previa> {
  const { data, error } = await sb().rpc("app_ajuste_previa_rpc", {
    p_ini: c.ini, p_fim: c.fim, p_fazenda: c.fazenda || null, p_talhao: c.talhao || null, p_atividade: c.atividade || null, p_cultura: c.cultura || null, p_serial: c.serial || null,
  });
  if (error) throw new Error(error.message);
  const r = ((data ?? []) as Record<string, unknown>[])[0] ?? {};
  return { linhas: n(r["linhas"]) ?? 0, maquinas: n(r["maquinas"]) ?? 0, talhoes: n(r["talhoes"]) ?? 0, ha: n(r["ha"]) ?? 0 };
}

/** O banco aceita até 500 linhas por vez: seleções maiores vão em partes. */
export const LOTE_LINHAS = 500;
export async function ajustarLinhas(linhas: RefLinha[], contar: boolean, motivo = "", observacao = ""): Promise<number> {
  let total = 0;
  for (let i = 0; i < linhas.length; i += LOTE_LINHAS) {
    const r = await gravar("app_ajuste_linhas", { p_linhas: linhas.slice(i, i + LOTE_LINHAS), p_contar: contar, p_motivo: motivo || null, p_observacao: observacao || null });
    total += Number(r["linhas"] ?? 0);
  }
  return total;
}
export const descartarPeriodo = (c: CriterioPeriodo & { incluiMotor: boolean; motivo: string; observacao: string }) =>
  gravar("app_ajuste_periodo", {
    p_ini: c.ini, p_fim: c.fim, p_fazenda: c.fazenda, p_talhao: c.talhao, p_atividade: c.atividade, p_cultura: c.cultura, p_serial: c.serial,
    p_inclui_motor: c.incluiMotor, p_motivo: c.motivo, p_observacao: c.observacao || null,
  });
export const desfazerRegra = (id: number) => gravar("app_ajuste_desfazer", { p_id: id });
export const salvarLancamento = (f: LancamentoForm) => gravar("app_lancamento_salvar", { p_id: f.id, p_dados: payloadLancamento(f) });
export const excluirLancamento = (id: number) => gravar("app_lancamento_excluir", { p_id: id });

/** Tudo que usa dados de operação precisa ser lido de novo depois de um ajuste. */
export const CONSULTAS_AFETADAS = [
  "ajustes-linhas", "ajustes-regras", "ajuste-previa", "andamento", "fora-plano", "trabalho-dia", "plantio-talhoes", "plantio-dias", "plantio-turnos", "plantio-poligonos", "prazos-plantio-dias", "colheita-op", "op-maq", "operacao-linhas",
  "adubacao", "lancamentos", "lancar-existente", "maquina-dia", "rel-maquinas", "utilizacao", "utilizacao-colheita", "util-op", "util-colh", "util-semanal", "economia-seletiva", "colheita-painel", "terceiras", "pendencias",
] as const;
export const invalidarAjustes = (qc: QueryClient) => { for (const k of CONSULTAS_AFETADAS) void qc.invalidateQueries({ queryKey: [k] }); };

// ------------------------------------------------------------------------------------------------
// Regras de tela (sem banco)
// ------------------------------------------------------------------------------------------------
export const estaContando = (l: Pick<LinhaAjuste, "situacao">) => l.situacao === "OK" || l.situacao === "MANUAL" || l.situacao === "MANUAL_PARCIAL";
export const estaFora = (l: Pick<LinhaAjuste, "situacao">) => !estaContando(l);

export type TomSituacao = "ok" | "voltou" | "fora" | "manual" | "trocado";
/** Situação em uma frase curta + a explicação que aparece embaixo. */
export function situacaoPt(l: Pick<LinhaAjuste, "situacao" | "motivo" | "ajusteRegra" | "ajusteAcao" | "haConta" | "seletiva">): { texto: string; detalhe: string; tom: TomSituacao } {
  switch (l.situacao) {
    case "OK":
      if (l.ajusteAcao === "CONTAR") return { texto: "Voltou a contar", detalhe: l.seletiva ? "conta na página Seletiva" : "", tom: "voltou" };
      return { texto: "Contando", detalhe: l.seletiva ? "conta na página Seletiva" : "", tom: "ok" };
    case "DESCARTADO": return { texto: "Fora da conta", detalhe: [l.motivo, l.ajusteRegra ? "regra do período" : ""].filter(Boolean).join(" · "), tom: "fora" };
    case "AUTOMATICO": return { texto: "Fora, automático", detalhe: l.motivo || "Colheita registrada por máquina que não colhe", tom: "fora" };
    case "DUPLICADO": return { texto: "Repetida, não soma", detalhe: "a mesma colheita já conta pela outra conta da John Deere", tom: "fora" };
    case "OPERACAO_FORA": return { texto: "Fora da conta", detalhe: l.motivo || "Operação sem área válida", tom: "fora" };
    case "MANUAL": return { texto: "Lançado à mão", detalhe: "", tom: "manual" };
    case "MANUAL_PARCIAL": return { texto: "Lançado à mão", detalhe: `a máquina já enviou parte; conta a diferença de ${haPt(l.haConta)} ha`, tom: "manual" };
    case "SUBSTITUIDO": return { texto: "Trocado pela máquina", detalhe: "o dado da máquina chegou e vale no lugar deste", tom: "trocado" };
  }
}

export function passaSituacao(l: LinhaAjuste, f: FiltroSituacao): boolean {
  if (f === "CONTANDO") return estaContando(l);
  if (f === "FORA") return estaFora(l);
  if (f === "MANUAL") return l.origem === "MANUAL";
  return true;
}
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Busca por talhão, máquina, operador ou item; todas as palavras precisam aparecer. */
export function passaBusca(l: Pick<LinhaAjuste, "talhao" | "maquina" | "maquinaJd" | "operador" | "item">, busca: string): boolean {
  const alvo = semAcento(`${l.talhao} ${l.maquina} ${l.maquinaJd} ${l.operador} ${l.item}`);
  return semAcento(busca).split(/\s+/).filter(Boolean).every((p) => alvo.includes(p));
}

export interface Resumo { linhas: number; contando: number; seletiva: number; fora: number; nFora: number; manual: number; nManual: number }
/** `contando` é o que entra nos relatórios de atividade; a seletiva é somada à parte porque conta em outra página. */
export function resumir(linhas: LinhaAjuste[]): Resumo {
  const r: Resumo = { linhas: linhas.length, contando: 0, seletiva: 0, fora: 0, nFora: 0, manual: 0, nManual: 0 };
  for (const l of linhas) {
    if (estaContando(l)) { if (l.seletiva) r.seletiva += l.haConta; else r.contando += l.haConta; }
    else if (l.origem === "MAQUINA") { r.fora += l.ha; r.nFora++; }
    if (l.origem === "MANUAL") { r.manual += l.haConta; r.nManual++; }
  }
  return r;
}

/** Só linhas da máquina podem sair ou voltar; cada operação + máquina + dia vai uma vez. */
export function refsDe(linhas: LinhaAjuste[]): RefLinha[] {
  const m = new Map<string, RefLinha>();
  for (const l of linhas) if (l.origem === "MAQUINA") m.set(l.chave, { operation_id: l.operationId, serial: l.serial, dia: l.dia });
  return [...m.values()];
}
export const somaHa = (linhas: LinhaAjuste[]) => linhas.reduce((a, l) => a + l.ha, 0);

/** "1.234,5" → 1234.5 · "12,5" ou "12.5" → 12.5 · vazio → null · texto → NaN */
export function numeroPt(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, "");
  if (!t) return null;
  if (t.includes(",")) return /^\d{1,3}(\.\d{3})*,\d+$|^\d+,\d+$/.test(t) ? Number(t.replace(/\./g, "").replace(",", ".")) : NaN;
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ""));
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
export const textoPt = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? "" : String(Math.round(v * 100) / 100).replace(".", ","));
export const haPt = (v: number, d = 1) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

/** O que a regra atinge, em uma frase: "Colheita · Vale do Sol · VS 01 · TC EA 01 - S770". */
export function alcanceRegra(r: Pick<RegraPeriodo, "fazenda" | "talhao" | "atividade" | "cultura" | "serial" | "maquina">, nomeFazenda: (c: string) => string = (c) => c): string {
  const p = [r.atividade ? nomeAtividade(r.atividade) : "Todas as operações", r.cultura ? nomeCultura(r.cultura) : ""].filter(Boolean).join(" de ").replace(/ de (.)/, (_, c: string) => ` de ${c.toLowerCase()}`);
  return [p, r.talhao || (r.fazenda ? nomeFazenda(r.fazenda) : "todas as fazendas"), r.serial ? r.maquina || r.serial : ""].filter(Boolean).join(" · ");
}
export function erroPeriodo(c: CriterioPeriodo): string {
  if (!c.ini || !c.fim) return "Informe as duas datas.";
  if (c.fim < c.ini) return "A data final é anterior à inicial.";
  if ((Date.parse(c.fim) - Date.parse(c.ini)) / 86400000 > 366) return "O período tem no máximo um ano.";
  if (!c.atividade && !c.fazenda && !c.serial) return "Escolha pelo menos a atividade, a fazenda ou a máquina.";
  return "";
}
/** As horas de motor só saem da utilização quando a regra vale para colheitadeiras (atividade Colheita) ou para uma máquina, sem talhão. */
export const podeTirarMotor = (c: Pick<CriterioPeriodo, "atividade" | "serial" | "talhao">) => !c.talhao && (c.atividade === "COLHEITA" || !!c.serial);

// ------------------------------------------------------------------------------------------------
// Lançamento à mão
// ------------------------------------------------------------------------------------------------
export interface LancamentoForm {
  id: number | null; dia: string; fazenda: string; talhao: string; atividade: string; cultura: string; serial: string; maquinaNome: string; /** de quem é a colheita lançada sem máquina: "" = frota GMS */ parceiro: string; operador: string;
  variedadeId: string; produtoId: string; item: string; ha: string; horas: string; combustivel: string; dose: string; produtividadeSc: string; observacao: string; substitui: RefLinha[];
}
export const lancamentoVazio = (p: Partial<LancamentoForm> = {}): LancamentoForm => ({
  id: null, dia: "", fazenda: "", talhao: "", atividade: "", cultura: "", serial: "", maquinaNome: "", parceiro: "", operador: "", variedadeId: "", produtoId: "", item: "", ha: "", horas: "", combustivel: "",
  dose: "", produtividadeSc: "", observacao: "", substitui: [], ...p,
});
/** Série que não identifica máquina cadastrada: o monitor mandou só o nome digitado, ou nem isso. */
const semSerie = (serial: string) => serial === "" || serial === "SEM_ID" || serial.startsWith("NOME:");

/** Preenche o formulário com uma linha: "corrigir" troca o dado da máquina pelo lançamento; "editar" abre um lançamento já feito. */
export function lancamentoDaLinha(l: LinhaAjuste, modo: "corrigir" | "editar", cadastrada: (serial: string) => boolean = (x) => !semSerie(x)): LancamentoForm {
  const serial = l.serial && cadastrada(l.serial) ? l.serial : "";
  return lancamentoVazio({
    id: modo === "editar" ? l.lancamentoId : null, dia: l.dia, fazenda: l.fazenda, talhao: l.talhao, atividade: l.atividade, cultura: CULTURAS_CADASTRO.some((c) => c.id === l.cultura) ? l.cultura : "",
    serial, maquinaNome: serial ? "" : l.maquina, parceiro: serial ? "" : l.parceiro, operador: l.operador, variedadeId: l.variedadeId, produtoId: l.produtoId,
    item: l.variedadeId || l.produtoId ? "" : l.item, ha: textoPt(l.ha), horas: textoPt(l.horas), combustivel: textoPt(l.combustivel), dose: textoPt(l.dose), produtividadeSc: textoPt(l.produtividadeSc),
    observacao: modo === "editar" ? l.observacao : "", substitui: modo === "corrigir" ? refsDe([l]) : [],
  });
}

export const pedeCultura = (a: string) => a === "PLANTIO" || a === "COLHEITA";
export const pedeProduto = (a: string) => a === "FERTILIZANTE";
export const temDose = (a: string) => a === "FERTILIZANTE" || a === "PULVERIZACAO";
export const temProdutividade = (a: string, cultura: string) => a === "COLHEITA" && cultura !== "" && cultura !== "COTTON";

export type ErrosLancamento = Partial<Record<keyof LancamentoForm, string>>;
export function validarLancamento(f: LancamentoForm, hoje: string): ErrosLancamento {
  const e: ErrosLancamento = {};
  if (!f.dia) e.dia = "Informe o dia.";
  else if (f.dia > hoje) e.dia = "O dia não pode ser no futuro.";
  if (!f.fazenda) e.fazenda = "Escolha a fazenda.";
  if (!f.talhao) e.talhao = "Escolha o talhão.";
  if (!f.atividade) e.atividade = "Escolha a atividade.";
  if (pedeCultura(f.atividade) && !f.cultura) e.cultura = "Escolha a cultura.";
  if (pedeProduto(f.atividade) && !f.produtoId) e.produtoId = "Escolha o produto.";
  const ha = numeroPt(f.ha), horas = numeroPt(f.horas);
  if (ha == null) e.ha = "Informe os hectares.";
  else if (Number.isNaN(ha) || ha <= 0 || ha > 5000) e.ha = "Confira os hectares.";
  if (horas != null && (Number.isNaN(horas) || horas > 24)) e.horas = "As horas do dia vão de 0 a 24.";
  if (Number.isNaN(numeroPt(f.combustivel))) e.combustivel = "Confira o combustível.";
  if (temDose(f.atividade) && Number.isNaN(numeroPt(f.dose))) e.dose = "Confira a dose.";
  if (temProdutividade(f.atividade, f.cultura) && Number.isNaN(numeroPt(f.produtividadeSc))) e.produtividadeSc = "Confira a produtividade.";
  return e;
}
/** Só vai para o banco o que faz sentido na atividade escolhida (trocar de atividade não carrega variedade, produto ou dose da anterior). */
export function payloadLancamento(f: LancamentoForm): Record<string, unknown> {
  const t = (v: string) => v.trim() || null;
  return {
    dia: f.dia, fazenda: f.fazenda, talhao: f.talhao, atividade: f.atividade, cultura: t(f.cultura), serial: t(f.serial), maquina_nome: f.serial ? null : t(f.maquinaNome), parceiro: f.serial ? null : t(f.parceiro), operador: t(f.operador),
    variedade_id: pedeCultura(f.atividade) ? t(f.variedadeId) : null, produto_id: pedeProduto(f.atividade) ? t(f.produtoId) : null,
    item: f.atividade === "PREPARO_SOLO" || pedeProduto(f.atividade) || (pedeCultura(f.atividade) && f.variedadeId) ? null : t(f.item),
    ha: numeroPt(f.ha), horas: numeroPt(f.horas), combustivel_l: numeroPt(f.combustivel), dose: temDose(f.atividade) ? numeroPt(f.dose) : null,
    produtividade_sc: temProdutividade(f.atividade, f.cultura) ? numeroPt(f.produtividadeSc) : null, observacao: t(f.observacao),
    ...(f.id == null && f.substitui.length ? { substitui: f.substitui } : {}),
  };
}

/** Tipos de máquina que costumam fazer cada atividade: aparecem primeiro na lista. */
const TIPOS_DA: Record<string, string[]> = {
  PLANTIO: ["TRATOR", "PLANTADEIRA"], COLHEITA: ["COLHEDORA", "COLHEDORA_ALGODAO"], PULVERIZACAO: ["PULVERIZADOR"], FERTILIZANTE: ["DISTRIBUIDOR", "TRATOR", "PULVERIZADOR", "VEICULO"], PREPARO_SOLO: ["TRATOR"],
};
export interface OpcaoMaquina { serial: string; nome: string; tipo: string; modelo: string; fazenda: string; arquivada: boolean }
/** Ordena a lista: tipo certo para a atividade, depois a fazenda escolhida, depois o nome. A busca olha nome, modelo e série. */
export function ordenarMaquinas<T extends OpcaoMaquina>(lista: T[], atividade: string, fazenda: string, cultura: string, busca: string, emUso: (serial: string) => boolean = () => true): T[] {
  const tipos = atividade === "COLHEITA" && cultura ? [cultura === "COTTON" ? "COLHEDORA_ALGODAO" : "COLHEDORA"] : TIPOS_DA[atividade] ?? [];
  const termos = semAcento(busca).split(/\s+/).filter(Boolean);
  const nota = (m: T) => (tipos.length && !tipos.includes(m.tipo) ? 4 : 0) + (fazenda && m.fazenda !== fazenda ? 2 : 0) + (emUso(m.serial) ? 0 : 1);
  return lista.filter((m) => !m.arquivada && termos.every((t) => semAcento(`${m.nome} ${m.modelo} ${m.serial}`).includes(t)))
    .sort((a, b) => nota(a) - nota(b) || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
}
