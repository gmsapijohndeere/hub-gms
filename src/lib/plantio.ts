import { getSupabase } from "./supabase";
import { NOME_FAZENDA, fmt } from "./relatorio-html";
import { CSS_ADUBACAO, type GeoTalhao } from "./adubacao";

/**
 * Relatório de plantio (soja, milho, algodão…): andamento por fazenda, linha do tempo, mapa por variedade e eficiência das máquinas.
 * Dados: app_plantio_talhao_rpc (situação por talhão, já somando os planos de cada variedade) e app_plantio_dia_rpc (dia × máquina).
 */

export type SitPlantio = "SEM_CULTURA" | "FALTA" | "PLANTANDO" | "FINALIZADO";
export interface VarTalhao { id: number | null; nome: string; cor: string | null; ha: number }
export interface TalhaoPlantio {
  fazenda: string; talhao: string; areaHa: number; meta: number; realizado: number; pct: number | null; situacao: SitPlantio;
  primeiroDia: string; ultimoDia: string; janelaIni: string; janelaFim: string; variedades: VarTalhao[];
}
export interface DiaPlantio { dia: string; fazenda: string; talhao: string; maquina: string; operador: string; variedadeJd: string; ha: number; horas: number; litros: number }
export interface CoresStatus { sem: string; falta: string; plantando: string; finalizado: string; finalizadoPorVariedade: boolean }

/** Padrão do relatório manual do Evandro: cinza = sem cultura, verde-claro = falta plantar, verde = plantando. */
export const CORES_PADRAO: CoresStatus = { sem: "#BDBDBD", falta: "#D3E6A6", plantando: "#2E9B3E", finalizado: "#3E5923", finalizadoPorVariedade: true };
export const CHAVE_CORES = "plantio.cores_status";
export const CULTURAS_PLANTIO: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };

const n = (v: unknown): number => (v == null ? 0 : Number(v));
const s = (v: unknown) => (v == null ? "" : String(v));

function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}
async function rpcPaginado(fn: string, args: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await sb().rpc(fn, args).range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

const SIT: Record<string, SitPlantio> = { SEM_CULTURA: "SEM_CULTURA", NAO_INICIADO: "FALTA", EM_ANDAMENTO: "PLANTANDO", CONCLUIDO: "FINALIZADO", ENCERRADO_MANUAL: "FINALIZADO" };

export async function listTalhoesPlantio(safra: string, cultura: string): Promise<TalhaoPlantio[]> {
  const rows = await rpcPaginado("app_plantio_talhao_rpc", { p_safra: safra, p_cultura: cultura });
  return rows.map((r) => ({
    fazenda: s(r["fazenda"]), talhao: s(r["talhao"]), areaHa: n(r["area_ha"]), meta: n(r["meta_ha"]), realizado: n(r["realizado_ha"]),
    pct: r["pct"] == null ? null : Number(r["pct"]), situacao: SIT[s(r["situacao"])] ?? "SEM_CULTURA",
    primeiroDia: s(r["primeiro_dia"]), ultimoDia: s(r["ultimo_dia"]), janelaIni: s(r["janela_ini"]), janelaFim: s(r["janela_fim"]),
    variedades: ((r["variedades"] as { id: number | null; nome: string; cor: string | null; ha: number }[] | null) ?? []).map((v) => ({ id: v.id ?? null, nome: v.nome, cor: v.cor ?? null, ha: Number(v.ha ?? 0) })),
  }));
}
export async function listDiasPlantio(safra: string, cultura: string): Promise<DiaPlantio[]> {
  const rows = await rpcPaginado("app_plantio_dia_rpc", { p_safra: safra, p_cultura: cultura });
  return rows.map((r) => ({
    dia: s(r["dia"]), fazenda: s(r["fazenda"]), talhao: s(r["talhao"]), maquina: s(r["maquina"]) || "—", operador: s(r["operador"]) || "—",
    variedadeJd: s(r["variedade_jd"]), ha: n(r["ha"]), horas: n(r["horas"]), litros: n(r["litros"]),
  }));
}
export async function getCoresStatus(): Promise<CoresStatus> {
  const { data, error } = await sb().rpc("app_preferencia_get", { p_chave: CHAVE_CORES });
  if (error || !data) return CORES_PADRAO; // antes do SQL ou sem preferência salva: usa o padrão
  return { ...CORES_PADRAO, ...(data as Partial<CoresStatus>) };
}
export async function setCoresStatus(c: CoresStatus): Promise<void> {
  const { error } = await sb().rpc("app_preferencia_set", { p_chave: CHAVE_CORES, p_valor: c });
  if (error) throw new Error(error.message);
}

// ------------------------------------------------------------------------------------------------
// Cálculos
// ------------------------------------------------------------------------------------------------

const DIA_MS = 86400000;
export const ms = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y!, m! - 1, dd!); };
export const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const dmy = (d: string) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "—");
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const pct1 = (v: number | null) => (v == null ? "—" : `${fmt(Math.min(v, 100))}%`);

const FALLBACK = ["#7B2FBE", "#1F4FE0", "#F28C28", "#D7263D", "#1B998B", "#E83E8C", "#8D5524", "#F2C94C", "#2EC4F1", "#1F3A93", "#B5179E", "#FF6B6B"];
export function corVariedade(v: { nome: string; cor: string | null; id: number | null }): string {
  if (v.cor) return v.cor;
  if (v.id == null) return "#9A968A";
  let h = 0;
  for (const ch of v.nome) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK[h % FALLBACK.length]!;
}

export type StatusFaz = "NAO_INICIADO" | "EM_PLANTIO" | "CONCLUIDO";
export interface ResumoFaz {
  fazenda: string; area: number; plantado: number; restante: number; pct: number | null; talhoes: number; talhoesFeitos: number; talhoesPlantando: number;
  inicio: string; ultimo: string; diasEfetivos: number; diasCalendario: number; maquinas: number; haDia: number | null; haHora: number | null; lHa: number | null;
  janelaFim: string; projecao: string; status: StatusFaz; diasMarcados: string[];
}

const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Dia efetivo de plantio = dia em que a fazenda trabalhou pelo menos 1 ha. */
export function diasEfetivosPorFazenda(dias: DiaPlantio[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const d of dias) {
    const m = out.get(d.fazenda) ?? new Map<string, number>();
    m.set(d.dia, (m.get(d.dia) ?? 0) + d.ha);
    out.set(d.fazenda, m);
  }
  return out;
}

export function resumirFazendas(talhoes: TalhaoPlantio[], dias: DiaPlantio[], base: string): Map<string, ResumoFaz> {
  const out = new Map<string, ResumoFaz>();
  const porDia = diasEfetivosPorFazenda(dias);
  const fazs = [...new Set(talhoes.filter((t) => t.meta > 0).map((t) => t.fazenda))];
  for (const f of fazs) {
    const ts = talhoes.filter((t) => t.fazenda === f && t.meta > 0);
    const area = soma(ts.map((t) => t.meta));
    const plantado = soma(ts.map((t) => Math.min(t.realizado, t.meta)));
    const restante = Math.max(area - plantado, 0);
    const pct = area > 0 ? (100 * plantado) / area : null;
    const mapa = porDia.get(f) ?? new Map<string, number>();
    const marcados = [...mapa.entries()].filter(([, ha]) => ha >= 1).map(([d]) => d).sort();
    const rows = dias.filter((d) => d.fazenda === f);
    const haMaq = soma(rows.map((r) => r.ha)), horas = soma(rows.map((r) => r.horas)), litros = soma(rows.map((r) => r.litros));
    const status: StatusFaz = pct != null && pct >= 98 ? "CONCLUIDO" : plantado > 0 ? "EM_PLANTIO" : "NAO_INICIADO";
    const inicio = marcados[0] ?? "", ultimo = marcados[marcados.length - 1] ?? "";
    const fimCal = status === "CONCLUIDO" ? ultimo : base;
    const diasCalendario = inicio && fimCal ? Math.round((ms(fimCal) - ms(inicio)) / DIA_MS) + 1 : 0;
    const janelaFim = ts.map((t) => t.janelaFim).filter(Boolean).sort().pop() ?? "";
    let projecao = "";
    if (status === "EM_PLANTIO" && restante > 0 && marcados.length) {
      const ult7 = marcados.slice(-7);
      const escala = haMaq > 0 ? plantado / haMaq : 1; // tira a sobreposição que a máquina soma duas vezes
      const ritmo = (soma(ult7.map((d) => mapa.get(d) ?? 0)) / ult7.length) * escala;
      const nos14 = marcados.filter((d) => ms(base) - ms(d) < 14 * DIA_MS).length;
      const frac = Math.min(1, Math.max(0.35, nos14 / 14));
      if (ritmo > 0) projecao = iso(ms(base) + Math.ceil(restante / ritmo / frac) * DIA_MS);
    }
    out.set(f, {
      fazenda: f, area, plantado, restante, pct, talhoes: ts.length, talhoesFeitos: ts.filter((t) => t.situacao === "FINALIZADO").length,
      talhoesPlantando: ts.filter((t) => t.situacao === "PLANTANDO").length, inicio, ultimo, diasEfetivos: marcados.length, diasCalendario,
      maquinas: new Set(rows.map((r) => r.maquina).filter((m) => m !== "—")).size, haDia: marcados.length ? plantado / marcados.length : null,
      haHora: horas > 0 ? haMaq / horas : null, lHa: haMaq > 0 && litros > 0 ? litros / haMaq : null, janelaFim, projecao, status, diasMarcados: marcados,
    });
  }
  return out;
}

/** Área plantada por variedade numa lista de talhões (reparte o plantado do talhão pela fatia de cada variedade na máquina). */
export function haPorVariedade(ts: TalhaoPlantio[]): { id: number | null; nome: string; cor: string; ha: number }[] {
  const acc = new Map<string, { id: number | null; nome: string; cor: string; ha: number }>();
  for (const t of ts) {
    const tot = soma(t.variedades.map((v) => v.ha));
    if (tot <= 0 || t.meta <= 0) continue;
    const plantado = Math.min(t.realizado, t.meta);
    for (const v of t.variedades) {
      const k = `${v.id ?? "x"}|${v.nome}`;
      const a = acc.get(k) ?? { id: v.id, nome: v.nome, cor: corVariedade(v), ha: 0 };
      a.ha += (plantado * v.ha) / tot;
      acc.set(k, a);
    }
  }
  return [...acc.values()].sort((a, b) => b.ha - a.ha);
}

// ------------------------------------------------------------------------------------------------
// HTML (tela e PDF) — A4 paisagem, padrão GMS
// ------------------------------------------------------------------------------------------------

const COR_FAZ: Record<string, string> = { AL: "#A0C64B", CR: "#3E5923", MJ: "#E1B75A", SM: "#6D4B16", UI: "#4A90A4", VS: "#C0504D" };
const topo = (titulo: string) => `<div class="top"><img src="/gms-logo.png" alt="GMS"><span>${esc(titulo)}</span></div>`;
const kpi = (rot: string, val: string, cor = "#A0C64B") => `<div class="kpi" style="border-top-color:${cor}"><small>${esc(rot)}</small><b>${esc(val)}</b></div>`;
const barra = (pct: number | null, cor = "#8DB63C") => `<div class="bar"><i style="width:${Math.min(100, Math.max(0, pct ?? 0)).toFixed(1)}%;background:${cor}"></i></div>`;
const chipStatus = (st: StatusFaz) => {
  const [t, bg, fg] = st === "CONCLUIDO" ? ["CONCLUÍDO", "#A0C64B", "#222"] : st === "EM_PLANTIO" ? ["EM PLANTIO", "#2E9B3E", "#fff"] : ["NÃO INICIADO", "#9a968a", "#fff"];
  return `<span class="chip" style="background:${bg};color:${fg}">${t}</span>`;
};

export interface Pagina { id: string; titulo: string; html: string }
export interface EntradaRelatorio {
  cultura: string; safra: string; talhoes: TalhaoPlantio[]; dias: DiaPlantio[]; geo: GeoTalhao[]; cores: CoresStatus; gerado?: Date;
}

/** Cor do talhão no mapa: por situação; finalizado pode usar a cor da variedade (ou listras, se houver duas). */
function preenchimento(t: TalhaoPlantio, cores: CoresStatus, defs: string[]): string {
  if (t.situacao === "SEM_CULTURA" || t.meta <= 0) return cores.sem;
  if (t.situacao === "FALTA") return cores.falta;
  if (t.situacao === "PLANTANDO") return cores.plantando;
  if (!cores.finalizadoPorVariedade || !t.variedades.length) return cores.finalizado;
  const tot = soma(t.variedades.map((v) => v.ha)) || 1;
  const [a, b] = t.variedades;
  if (b && b.ha / tot >= 0.25) {
    const id = `lst${defs.length}`;
    const c1 = corVariedade(a!), c2 = corVariedade(b);
    defs.push(`<pattern id="${id}" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="14" height="14" fill="${c1}"/><rect width="7" height="14" fill="${c2}"/></pattern>`);
    return `url(#${id})`;
  }
  return corVariedade(a!);
}

let contadorMapa = 0;
function svgMapaPlantio(geo: GeoTalhao[], talhoes: TalhaoPlantio[], fazenda: string, cores: CoresStatus): string {
  const g = geo.filter((x) => x.fazenda === fazenda && x.aneis.length);
  if (!g.length) return `<div class="vazio">Contornos não disponíveis para esta fazenda.</div>`;
  const porTal = new Map(talhoes.filter((t) => t.fazenda === fazenda).map((t) => [t.talhao, t] as const));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const t of g) for (const a of t.aneis) for (const [x, y] of a) { if (x! < minX) minX = x!; if (x! > maxX) maxX = x!; if (y! < minY) minY = y!; if (y! > maxY) maxY = y!; }
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const W = (maxX - minX) * k, H = maxY - minY;
  const esc1000 = 1000 / Math.max(W, H);
  const pw = W * esc1000, ph = H * esc1000, m = 12;
  const P = (x: number, y: number) => `${((x - minX) * k * esc1000 + m).toFixed(1)},${((maxY - y) * esc1000 + m).toFixed(1)}`;
  const fs = Math.min(24, Math.max(8, 1000 / (Math.sqrt(g.length) * 10)));
  const doisNiveis = g.length <= 36;
  const defs: string[] = [];
  let paths = "", rotulos = "";
  for (const t of g) {
    const info = porTal.get(t.talhao);
    const fill = info ? preenchimento(info, cores, defs) : cores.sem;
    const sem = !info || info.meta <= 0;
    const d = t.aneis.map((a) => `M${a.map(([x, y]) => P(x!, y!)).join("L")}Z`).join("");
    paths += `<path d="${d}" fill="${fill}" fill-rule="evenodd" stroke="${sem ? "#8d8a7e" : "#2d3a1a"}" stroke-width="${sem ? 0.8 : 1.1}"${sem ? ' stroke-dasharray="3 2"' : ""}/>`;
    let maior = t.aneis[0]!, am = 0;
    for (const a of t.aneis) { const xs = a.map((p) => p[0]!), ys = a.map((p) => p[1]!); const ar = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)); if (ar > am) { am = ar; maior = a; } }
    let cx = 0, cy = 0;
    for (const [x, y] of maior) { cx += x!; cy += y!; }
    cx /= maior.length; cy /= maior.length;
    const X = ((cx - minX) * k * esc1000 + m).toFixed(1), Y = (maxY - cy) * esc1000 + m;
    const txt = (y: number, t1: string, tam: number) => `<text x="${X}" y="${y.toFixed(1)}" font-size="${tam.toFixed(1)}" text-anchor="middle" font-weight="700" fill="#111" stroke="#fff" stroke-width="${(tam * 0.24).toFixed(1)}" paint-order="stroke">${esc(t1)}</text>`;
    if (doisNiveis && info && info.meta > 0) {
      rotulos += txt(Y - fs * 0.05, t.talhao, fs) + txt(Y + fs * 0.95, pct1(info.pct), fs * 0.82);
    } else rotulos += txt(Y + fs * 0.35, t.talhao, fs);
  }
  const norte = `<g transform="translate(${(pw + m - 16).toFixed(0)},${m + 4})"><path d="M0,0 L-5,14 L0,11 L5,14Z" fill="#222"/><text y="26" font-size="11" text-anchor="middle" font-weight="700" fill="#222">N</text></g>`;
  contadorMapa++;
  const prefixo = `m${contadorMapa}_`;
  const defsTxt = defs.length ? `<defs>${defs.join("").replace(/id="lst/g, `id="${prefixo}lst`)}</defs>` : "";
  const body = (defsTxt + paths + rotulos + norte).replace(/url\(#lst/g, `url(#${prefixo}lst`);
  return `<svg viewBox="0 0 ${(pw + 2 * m).toFixed(0)} ${(ph + 2 * m).toFixed(0)}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%" preserveAspectRatio="xMidYMid meet">${body}</svg>`;
}

function legendaStatus(cores: CoresStatus, nomeCultura: string): string {
  const it = (c: string, t: string) => `<span><i style="background:${c}"></i>${esc(t)}</span>`;
  return `<div class="legmapa">${it(cores.plantando, "Plantando")}${it(cores.falta, `${nomeCultura} restante`)}${it(cores.finalizadoPorVariedade ? "linear-gradient(90deg,#7B2FBE,#F28C28)" : cores.finalizado, "Finalizado")}${it(cores.sem, `Sem ${nomeCultura.toLowerCase()}`)}</div>`;
}

// ---- linha do tempo ---------------------------------------------------------------------------
const ICONE_PLANTA = (x: number, y: number) => `<path d="M${x} ${y}V${y - 13}M${x} ${y - 6}q-5 -1 -6 -6q5 0 6 6M${x} ${y - 9}q5 -1 6 -6q-5 0 -6 6" stroke="#4C8F2A" stroke-width="1.3" fill="#8DB63C" stroke-linecap="round"/>`;
const ICONE_TRATOR = (x: number, y: number) => `<g fill="#3E5923"><rect x="${x - 9}" y="${y - 11}" width="13" height="7" rx="1.5"/><rect x="${x - 3}" y="${y - 18}" width="8" height="8" rx="1.5"/><circle cx="${x - 5}" cy="${y - 3}" r="5.2"/><circle cx="${x + 7}" cy="${y - 1.5}" r="3.2"/><rect x="${x + 10}" y="${y - 6}" width="9" height="3" rx="1" fill="#6D4B16"/></g>`;

function paginaTimeline(e: EntradaRelatorio, res: Map<string, ResumoFaz>, base: string, titulo: string, rodape: string, nomeCultura: string): Pagina {
  const lista = Object.keys(NOME_FAZENDA).filter((f) => res.has(f));
  const ini = ms(`20${e.safra.slice(0, 2)}-09-01`);
  const todas = lista.flatMap((f) => [res.get(f)!.ultimo, res.get(f)!.janelaFim, res.get(f)!.projecao, base]).filter(Boolean).map(ms);
  const fim = Math.max(ms(`20${e.safra.slice(0, 2)}-11-15`), ...todas) + 5 * DIA_MS;
  const W = 740, H = 60, pad = 14;
  const X = (d: string | number) => pad + (((typeof d === "number" ? d : ms(d)) - ini) / (fim - ini)) * (W - 2 * pad);
  // eixo (1º e 15 de cada mês)
  let ticks = "";
  for (let t = ini; t <= fim; t += DIA_MS) {
    const dt = new Date(t), dia = dt.getUTCDate();
    if (dia === 1 || dia === 15) ticks += `<line x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="14" y2="20" stroke="#999"/><text x="${X(t).toFixed(1)}" y="10" font-size="8" text-anchor="middle" fill="#555">${String(dia).padStart(2, "0")}/${String(dt.getUTCMonth() + 1).padStart(2, "0")}</text>`;
  }
  const eixo = `<svg viewBox="0 0 ${W} 22" style="width:100%;display:block">${ticks}<line x1="${pad}" x2="${W - pad}" y1="20" y2="20" stroke="#bbb"/></svg>`;
  const linhas = lista.map((f) => {
    const r = res.get(f)!;
    const y0 = 40;
    let svg = `<line x1="${pad}" x2="${W - pad}" y1="${y0}" y2="${y0}" stroke="#D9D4C7" stroke-width="2"/>`;
    // grade leve nos 1º dias
    for (let t = ini; t <= fim; t += DIA_MS) { if (new Date(t).getUTCDate() === 1) svg += `<line x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="6" y2="${y0}" stroke="#E7E4D8"/>`; }
    for (const d of r.diasMarcados) svg += ICONE_PLANTA(+X(d).toFixed(1), y0 - 2);
    if (r.status === "EM_PLANTIO" && r.ultimo) svg += ICONE_TRATOR(+(X(r.ultimo) + 12).toFixed(1), y0 + 6);
    const fimPrev = r.janelaFim;
    if (fimPrev && r.status !== "CONCLUIDO") svg += `<line x1="${X(fimPrev).toFixed(1)}" x2="${X(fimPrev).toFixed(1)}" y1="6" y2="${y0 + 4}" stroke="#C9A23D" stroke-width="1.4" stroke-dasharray="3 2"/><path d="M${X(fimPrev).toFixed(1)} 6l9 4l-9 4z" fill="#E1B75A"/><text x="${(X(fimPrev) + 11).toFixed(1)}" y="12" font-size="8.5" font-weight="700" fill="#6D4B16">${dmy(fimPrev)}</text>`;
    if (r.projecao) svg += `<line x1="${X(r.projecao).toFixed(1)}" x2="${X(r.projecao).toFixed(1)}" y1="16" y2="${y0 + 4}" stroke="#4A90A4" stroke-width="1.2" stroke-dasharray="1.5 2"/><text x="${X(r.projecao).toFixed(1)}" y="${y0 + 14}" font-size="8" text-anchor="middle" fill="#2c6c80" font-weight="700">proj. ${dmy(r.projecao)}</text>`;
    if (r.status === "CONCLUIDO" && r.ultimo) svg += `<circle cx="${(X(r.ultimo) + 9).toFixed(1)}" cy="${y0 - 8}" r="6" fill="#3E5923"/><path d="M${(X(r.ultimo) + 6).toFixed(1)} ${y0 - 8}l2.2 2.4l4 -4.4" stroke="#fff" stroke-width="1.5" fill="none"/>`;
    const cal = r.diasCalendario ? `${r.diasCalendario} dias corridos` : "";
    return `<div class="tl"><div class="tln"><b>${esc(f)}</b><small>${esc(NOME_FAZENDA[f] ?? f)}</small></div><div class="tls"><svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block">${svg}</svg></div>
<div class="tli"><div><b>${r.diasEfetivos}</b> dias em plantio <small>${esc(cal)}</small></div><div><b>${r.maquinas}</b> máquinas</div><div><b>${fmt(r.plantado, 0)}</b> de ${fmt(r.area, 0)} ha</div><div>Início ${dmy(r.inicio)}</div><div class="tlp">${pct1(r.pct)} ${chipStatus(r.status)}</div></div></div>`;
  }).join("");
  const legenda = `<div class="legmapa"><span>${ICONE_PLANTA(0, 0).length ? `<svg width="12" height="14" viewBox="-8 -15 16 16" style="vertical-align:-3px">${ICONE_PLANTA(0, 0)}</svg>` : ""} Dia efetivo de plantio (≥ 1 ha)</span><span><svg width="12" height="12" viewBox="0 0 12 12"><path d="M0 0l9 4l-9 4z" fill="#E1B75A"/></svg> Fim previsto no Planejamento</span><span><i style="background:#4A90A4"></i>Projeção pelo ritmo atual</span></div>`;
  const html = `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Linha do tempo — Plantio ${esc(nomeCultura)} ${esc(e.safra)}</h2><div class="sub">Posição em ${dmy(base)} · cada marca é um dia em que a fazenda plantou pelo menos 1 ha</div>
<div class="cartao" style="padding:8px 12px 8px"><div class="tl"><div class="tln"></div><div class="tls">${eixo}</div><div class="tli"></div></div>${linhas}${legenda}</div>
<div class="obs">OBS: datas previstas vêm do Planejamento e podem mudar com chuva, máquinas e logística. A projeção usa o ritmo dos últimos dias de plantio.</div></div>${rodape}</div>`;
  return { id: "timeline", titulo: "Linha do tempo", html };
}

// ---- gráficos de eficiência -------------------------------------------------------------------
function graficoDiario(dias: DiaPlantio[], fazs: string[], altura = 150): string {
  if (!dias.length) return "";
  const porDia = new Map<string, Map<string, number>>();
  for (const d of dias) {
    const m = porDia.get(d.dia) ?? new Map<string, number>();
    m.set(d.fazenda, (m.get(d.fazenda) ?? 0) + d.ha);
    porDia.set(d.dia, m);
  }
  const ds = [...porDia.keys()].sort();
  const t0 = ms(ds[0]!), t1 = ms(ds[ds.length - 1]!);
  const nd = Math.round((t1 - t0) / DIA_MS) + 1;
  const W = 900, H = altura, pl = 34, pb = 16, pt = 6;
  const tot = (d: string) => soma([...(porDia.get(d)?.values() ?? [])]);
  const max = Math.max(...ds.map(tot), 1);
  const topo10 = Math.ceil(max / 200) * 200;
  const bw = (W - pl - 4) / nd;
  let bars = "";
  for (let i = 0; i < nd; i++) {
    const d = iso(t0 + i * DIA_MS), m = porDia.get(d);
    if (!m) continue;
    let y = H - pb;
    for (const f of fazs) {
      const v = m.get(f) ?? 0;
      if (v <= 0) continue;
      const h = (v / topo10) * (H - pb - pt);
      y -= h;
      bars += `<rect x="${(pl + i * bw + 0.6).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(bw - 1.2, 0.8).toFixed(1)}" height="${h.toFixed(1)}" fill="${COR_FAZ[f] ?? "#999"}"/>`;
    }
  }
  let eixo = "";
  for (let g = 0; g <= 4; g++) { const v = (topo10 / 4) * g, y = H - pb - (v / topo10) * (H - pb - pt); eixo += `<line x1="${pl}" x2="${W - 4}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#E7E4D8"/><text x="${pl - 4}" y="${(y + 3).toFixed(1)}" font-size="8" text-anchor="end" fill="#666">${fmt(v, 0)}</text>`; }
  for (let i = 0; i < nd; i++) { const t = t0 + i * DIA_MS, dt = new Date(t); if (dt.getUTCDate() === 1 || dt.getUTCDate() === 15) eixo += `<text x="${(pl + i * bw + bw / 2).toFixed(1)}" y="${H - 3}" font-size="8" text-anchor="middle" fill="#666">${dmy(iso(t))}</text>`; }
  const leg = fazs.map((f) => `<span><i style="background:${COR_FAZ[f] ?? "#999"}"></i>${esc(NOME_FAZENDA[f] ?? f)}</span>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block">${eixo}${bars}</svg><div class="legmapa">${leg}</div>`;
}

interface Rank { nome: string; fazs: string; ha: number; horas: number; litros: number; dias: number }
function ranking(dias: DiaPlantio[], chave: (d: DiaPlantio) => string): Rank[] {
  const m = new Map<string, { ha: number; horas: number; litros: number; dias: Set<string>; fz: Set<string> }>();
  for (const d of dias) {
    const k = chave(d);
    const a = m.get(k) ?? { ha: 0, horas: 0, litros: 0, dias: new Set<string>(), fz: new Set<string>() };
    a.ha += d.ha; a.horas += d.horas; a.litros += d.litros; if (d.ha >= 0.5) a.dias.add(d.dia); a.fz.add(d.fazenda);
    m.set(k, a);
  }
  return [...m.entries()].map(([nome, a]) => ({ nome, fazs: [...a.fz].sort().join(", "), ha: a.ha, horas: a.horas, litros: a.litros, dias: a.dias.size })).sort((a, b) => b.ha - a.ha);
}
const tabelaRank = (titulo: string, col: string, rs: Rank[]) => `<div class="cartao"><div class="ct">${esc(titulo)}</div><table class="tb"><thead><tr><th>${esc(col)}</th><th>Faz.</th><th>ha</th><th>Horas</th><th>ha/h</th><th>L/ha</th><th>Dias</th></tr></thead><tbody>${rs.map((r) => `<tr><td><b>${esc(r.nome)}</b></td><td>${esc(r.fazs)}</td><td>${fmt(r.ha, 0)}</td><td>${fmt(r.horas, 0)}</td><td>${r.horas > 0 ? fmt(r.ha / r.horas) : "—"}</td><td>${r.ha > 0 && r.litros > 0 ? fmt(r.litros / r.ha) : "—"}</td><td>${r.dias}</td></tr>`).join("")}</tbody></table></div>`;

function paginasEficiencia(e: EntradaRelatorio, res: Map<string, ResumoFaz>, titulo: string, rodape: string, nomeCultura: string, lista: string[]): Pagina[] {
  const rows = e.dias.filter((d) => res.has(d.fazenda));
  const totHa = soma(rows.map((r) => r.ha)), totH = soma(rows.map((r) => r.horas)), totL = soma(rows.map((r) => r.litros));
  const efet = soma(lista.map((f) => res.get(f)!.diasEfetivos));
  const plantadoGms = soma(lista.map((f) => res.get(f)!.plantado));
  const melhor = (() => { const m = new Map<string, number>(); for (const r of rows) m.set(r.dia, (m.get(r.dia) ?? 0) + r.ha); let b = ["", 0] as [string, number]; for (const [d, v] of m) if (v > b[1]) b = [d, v]; return b; })();
  const tabela = `<table class="tb"><thead><tr><th>Fazenda</th><th>Dias efetivos</th><th>ha/dia</th><th>Máquinas</th><th>ha/h</th><th>L/ha</th><th>Início</th><th>Último dia</th></tr></thead><tbody>${lista.map((f) => { const r = res.get(f)!; return `<tr><td><b>${esc(NOME_FAZENDA[f] ?? f)}</b></td><td>${r.diasEfetivos}</td><td>${fmt(r.haDia, 0)}</td><td>${r.maquinas}</td><td>${fmt(r.haHora)}</td><td>${fmt(r.lHa)}</td><td>${dmy(r.inicio)}</td><td>${dmy(r.ultimo)}</td></tr>`; }).join("")}<tr class="tot"><td>GMS</td><td>${efet}</td><td>${efet ? fmt(plantadoGms / efet, 0) : "—"}</td><td>${new Set(rows.map((r) => r.maquina)).size}</td><td>${totH > 0 ? fmt(totHa / totH) : "—"}</td><td>${totHa > 0 && totL > 0 ? fmt(totL / totHa) : "—"}</td><td></td><td></td></tr></tbody></table>`;
  const p1 = `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Eficiência do plantio — ${esc(nomeCultura)} ${esc(e.safra)}</h2><div class="sub">Dados das máquinas John Deere · ha/dia usa a área plantada sem sobreposição; ha/h e L/ha usam a área trabalhada pela máquina</div>
<div class="kpis">${kpi("Dias efetivos (soma)", String(efet))}${kpi("Média ha/dia por fazenda", efet ? `${fmt(plantadoGms / efet, 0)} ha` : "—")}${kpi("Eficiência", totH > 0 ? `${fmt(totHa / totH)} ha/h` : "—", "#E1B75A")}${kpi("Melhor dia (GMS)", melhor[0] ? `${fmt(melhor[1], 0)} ha · ${dmy(melhor[0])}` : "—", "#9a968a")}</div>
<div class="cartao"><div class="ct">Resumo por fazenda</div>${tabela}</div>
<div class="cartao" style="margin-top:8px;flex:1"><div class="ct">Área trabalhada por dia (ha) — por fazenda</div><div style="padding:4px 10px">${graficoDiario(rows, lista)}</div></div></div>${rodape}</div>`;
  const maq = ranking(rows, (d) => d.maquina).slice(0, 14), ope = ranking(rows, (d) => d.operador).slice(0, 14);
  const p2 = `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Máquinas e operadores — Plantio ${esc(nomeCultura)} ${esc(e.safra)}</h2><div class="sub">Maiores áreas trabalhadas · ha/h = área trabalhada ÷ horas de máquina · L/ha = combustível ÷ área</div><div class="duas iguais">${tabelaRank("Por máquina", "Máquina", maq)}${tabelaRank("Por operador", "Operador", ope)}</div></div>${rodape}</div>`;
  return [{ id: "eficiencia", titulo: "Eficiência", html: p1 }, { id: "maquinas", titulo: "Máquinas e operadores", html: p2 }];
}

// ---- páginas principais ------------------------------------------------------------------------
export function montarRelatorioPlantio(e: EntradaRelatorio): Pagina[] {
  contadorMapa = 0;
  const nomeCultura = CULTURAS_PLANTIO[e.cultura] ?? e.cultura;
  const titulo = `Relatório de Plantio ${nomeCultura} · Safra ${e.safra}`;
  const gerado = e.gerado ?? new Date();
  const rodape = `<div class="rod">Fonte: John Deere Operations Center (área trabalhada registrada pelas máquinas) e Planejamento do Hub · Gerado pelo Hub GMS em ${gerado.toLocaleString("pt-BR", { timeZone: "America/Cuiaba" })}</div>`;
  const base = e.dias.map((d) => d.dia).sort().pop() ?? iso(Date.now());
  const res = resumirFazendas(e.talhoes, e.dias, base);
  const lista = Object.keys(NOME_FAZENDA).filter((f) => res.has(f));
  if (!lista.length) return [{ id: "geral", titulo: "Visão geral", html: `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Sem planejamento de plantio de ${esc(nomeCultura.toLowerCase())} na safra ${esc(e.safra)}</h2><div class="sub">Cadastre em Planejamento (Plantio · ${esc(nomeCultura)}) para acompanhar aqui.</div></div></div>` }];
  const area = soma(lista.map((f) => res.get(f)!.area)), plantado = soma(lista.map((f) => res.get(f)!.plantado)), restante = Math.max(area - plantado, 0);
  const pctGms = area > 0 ? (100 * plantado) / area : null;
  const todosPlan = e.talhoes.filter((t) => t.meta > 0);
  const vars = haPorVariedade(todosPlan);
  const maxVar = Math.max(1, ...vars.map((v) => v.ha));

  const linhasFaz = lista.map((f) => { const r = res.get(f)!; return `<tr><td><b>${esc(NOME_FAZENDA[f] ?? f)}</b></td><td>${fmt(r.area)}</td><td>${fmt(r.plantado)}</td><td>${fmt(r.restante)}</td><td>${pct1(r.pct)}</td><td style="width:22%">${barra(r.pct)}</td><td>${chipStatus(r.status)}</td></tr>`; }).join("");
  const cultivares = vars.slice(0, 14).map((v) => `<div class="bl"><div class="bn" style="display:flex;align-items:center;gap:5px"><i style="width:9px;height:9px;background:${v.cor};display:inline-block;flex:none"></i>${esc(v.nome)}</div><div class="bb"><div style="width:${((v.ha / maxVar) * 100).toFixed(1)}%;background:${v.cor}"></div></div><div class="bv">${fmt(v.ha, 0)} ha · ${plantado > 0 ? fmt((100 * v.ha) / plantado) : "—"}%</div></div>`).join("");
  const geral: Pagina = { id: "geral", titulo: "Visão geral", html: `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Andamento · Plantio ${esc(nomeCultura)} ${esc(e.safra)}</h2><div class="sub">Consolidado das ${lista.length} fazendas · posição em ${dmy(base)}</div>
<div class="kpis">${kpi("Área total", `${fmt(area)} ha`)}${kpi("Plantado", `${fmt(plantado)} ha`, "#2E9B3E")}${kpi("Restante", `${fmt(restante)} ha`, "#E1B75A")}${kpi("% de plantio", pctGms != null ? `${fmt(pctGms)} %` : "—", "#3E5923")}</div>
<div class="duas" style="grid-template-columns:1.25fr 1fr"><div style="display:flex;flex-direction:column;gap:8px;min-height:0"><div class="cartao"><div class="ct">Resumo por fazenda</div><table class="tb"><thead><tr><th>Fazenda</th><th>Área (ha)</th><th>Plantado (ha)</th><th>Restante (ha)</th><th>% plantio</th><th></th><th>Status</th></tr></thead><tbody>${linhasFaz}<tr class="tot"><td>GMS GERAL</td><td>${fmt(area)}</td><td>${fmt(plantado)}</td><td>${fmt(restante)}</td><td>${pct1(pctGms)}</td><td>${barra(pctGms, "#3E5923")}</td><td></td></tr></tbody></table></div>
<div class="cartao" style="flex:1"><div class="ct">Área trabalhada por dia (ha)</div><div style="padding:2px 10px">${graficoDiario(e.dias.filter((d) => res.has(d.fazenda)), lista, 330)}</div></div></div>
<div class="cartao"><div class="ct">Cultivares plantadas (GMS)</div><div class="barras">${cultivares || '<div class="vazio">Sem plantio registrado.</div>'}</div></div></div></div>${rodape}</div>` };

  const tl = paginaTimeline(e, res, base, titulo, rodape, nomeCultura);

  const porFaz: Pagina[] = lista.map((f) => {
    const r = res.get(f)!, nome = NOME_FAZENDA[f] ?? f;
    const ts = e.talhoes.filter((t) => t.fazenda === f);
    const vs = haPorVariedade(ts.filter((t) => t.meta > 0));
    const legV = vs.map((v) => `<div class="cv"><i style="background:${v.cor}"></i><span>${esc(v.nome)}</span><b>${fmt(v.ha)} ha</b></div>`).join("") || '<div class="cv"><span>Sem plantio registrado</span></div>';
    const semCult = ts.filter((t) => t.meta <= 0);
    const html = `<div class="pgA">${topo(titulo)}<div class="corpo"><div class="fz"><div class="lat">
<div><h2>Fazenda ${esc(nome)}</h2><div class="sub">${dmy(base)} · ${r.talhoes} talhões com ${esc(nomeCultura.toLowerCase())}${semCult.length ? ` · ${semCult.length} sem` : ""}</div></div>
<div class="kpi3">${kpi("Área total", `${fmt(r.area, 0)} ha`)}${kpi("Plantado", `${fmt(r.plantado, 0)} ha`, "#2E9B3E")}${kpi("Restante", `${fmt(r.restante, 0)} ha`, "#E1B75A")}</div>
<div class="big"><small>% DE PLANTIO</small><b>${pct1(r.pct)}</b>${barra(r.pct, "#A0C64B")}<div class="bigi">${chipStatus(r.status)} <span>${r.diasEfetivos} dias efetivos · ${fmt(r.haDia, 0)} ha/dia · ${fmt(r.haHora)} ha/h</span></div></div>
<div class="cartao" style="flex:1"><div class="ct">Cultivares plantadas</div><div class="cvs">${legV}</div></div></div>
<div class="cartao mapacard"><div class="ct">Mapa — ${esc(nome)}</div><div class="mapa">${svgMapaPlantio(e.geo, e.talhoes, f, e.cores)}</div>${legendaStatus(e.cores, nomeCultura)}</div></div></div>${rodape}</div>`;
    return { id: `faz:${f}`, titulo: `Fazenda ${nome}`, html };
  });

  const efi = paginasEficiencia(e, res, titulo, rodape, nomeCultura, lista);
  return [geral, tl, ...porFaz, ...efi];
}

export const CSS_PLANTIO = `${CSS_ADUBACAO}
.adb .fz { display:grid; grid-template-columns:86mm 1fr; gap:8px; flex:1; min-height:0; }
.adb .lat { display:flex; flex-direction:column; gap:6px; min-height:0; }
.adb .kpi3 { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; }
.adb .kpi3 .kpi b { font-size:13px; }
.adb .big { background:#3E5923; color:#F1F0E7; border-radius:5px; padding:7px 10px 8px; } .adb .big small { display:block; font-size:7.5px; letter-spacing:.4px; opacity:.85; } .adb .big b { display:block; font-size:30px; line-height:1.1; margin-bottom:4px; }
.adb .big .bar { background:rgba(255,255,255,.25); } .adb .bigi { display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin-top:6px; font-size:8px; }
.adb .bar { height:8px; background:#D9D4C7; border-radius:4px; overflow:hidden; } .adb .bar i { display:block; height:100%; }
.adb .cvs { padding:0 10px; overflow:hidden; } .adb .cv { display:grid; grid-template-columns:12px 1fr auto; gap:6px; align-items:center; padding:2.5px 0; font-size:8.5px; border-bottom:.5px solid #EEEDE3; } .adb .cv i { width:10px; height:10px; border-radius:2px; display:block; }
.adb .tl { display:grid; grid-template-columns:72px 1fr 150px; gap:8px; align-items:center; border-bottom:.5px solid #EEEDE3; padding:2px 0; }
.adb .tln b { display:block; font-size:14px; color:#3E5923; } .adb .tln small { color:#6b6b60; font-size:8px; }
.adb .tli { font-size:8px; line-height:1.45; color:#444; } .adb .tli b { font-size:10px; color:#222; } .adb .tli small { color:#888; } .adb .tlp { font-weight:700; font-size:12px; color:#3E5923; display:flex; gap:6px; align-items:center; }
.adb .obs { margin-top:5px; font-size:7.5px; color:#6b6b60; font-style:italic; }
@media screen and (max-width: 900px) { .adb .pgA { zoom:.36; margin-bottom:0; } }
@media screen and (min-width: 901px) and (max-width: 1300px) { .adb .pgA { zoom:.8; } }
`;
