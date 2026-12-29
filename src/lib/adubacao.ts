import { CSS_BARRA_FAZENDA, corFazenda, corTextoFazenda } from "./cores-fazenda";
import { CSS_CABECALHO_GMS, cabecalhoGms } from "./brand";
import { comCache } from "./cache-local";
import { versaoMapa } from "./pulso";
import { getSupabase } from "./supabase";
import { NOME_FAZENDA, fmt } from "./relatorio-html";

/** Andamento da adubação por cultura, produto e aplicação (ex.: algodão · KCL · pré-plantio), por talhão: planejado × realizado pela máquina. */

export type SitAdub = "CONCLUIDO" | "EM_ANDAMENTO" | "PENDENTE" | "NAO_PLANEJADO";

export interface TalhaoAdub {
  fazenda: string; talhao: string; areaReal: number | null; planejado: boolean;
  meta: number; realizado: number; pct: number | null; situacao: SitAdub;
  primeiroDia: string; ultimoDia: string; taxaAplicada: number | null; taxaAlvo: number | null; dosePlano: number | null;
  planejamentoId: number | null; manualHa: number | null; fonte: "MAQUINA" | "MANUAL"; maquinaHa: number | null;
  cultura: string; produtoId: number | null; produto: string; aplicacao: number | null; aplicacaoNome: string;
}
export interface GeoTalhao { fazenda: string; talhao: string; areaHa: number | null; aneis: number[][][] }
export interface ProdutoJd { nomeJd: string; ha: number; talhoes: number; primeiroDia: string; ultimoDia: string; produtoId: number | null; produto: string }

const n = (v: unknown): number | null => (v == null ? null : Number(v));
const s = (v: unknown) => (v == null ? "" : String(v));

function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}

async function rpcPaginado(fn: string, args: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await sb().rpc(fn, args).range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

/** Toda a adubação planejada da safra (todas as culturas, produtos e aplicações) numa resposta só. */
export async function listAdubacao(safra: string): Promise<TalhaoAdub[]> {
  const { data, error } = await sb().rpc("app_adubacao_plano_rpc", { p_safra: safra });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    fazenda: s(r["fazenda"]), talhao: s(r["talhao"]), areaReal: n(r["area_real_ha"]), planejado: true,
    meta: n(r["meta_ha"]) ?? 0, realizado: n(r["realizado_ha"]) ?? 0, pct: n(r["pct"]), situacao: s(r["situacao"]) as SitAdub,
    primeiroDia: s(r["primeiro_dia"]), ultimoDia: s(r["ultimo_dia"]), taxaAplicada: n(r["taxa_aplicada"]), taxaAlvo: n(r["taxa_alvo"]), dosePlano: n(r["dose_plano"]),
    planejamentoId: n(r["id"]), manualHa: n(r["manual_ha"]), fonte: s(r["fonte"]) === "MANUAL" ? "MANUAL" : "MAQUINA", maquinaHa: n(r["maquina_ha"]),
    cultura: s(r["cultura"]), produtoId: n(r["produto_id"]), produto: s(r["produto"]), aplicacao: n(r["aplicacao"]), aplicacaoNome: s(r["aplicacao_nome"]),
  }));
}

export const NOME_CULTURA: Record<string, string> = { SOYBEANS: "Soja", CORN: "Milho", COTTON: "Algodão", RICE: "Arroz" };
/** Uma aplicação do plano: mesmo produto, mesma ordem, na mesma cultura. */
export interface AplicacaoPlano { chave: string; produtoId: number | null; produto: string; nome: string; rotulo: string; ordem: number; ultimoDia: string; linhas: TalhaoAdub[] }
/** Ordem do campo: primeiro o pré-plantio, depois pela época (V1, V4, 10 DAE, 25 DAE…). */
const epoca = (nome: string) => (/^pr/i.test(nome) ? -1 : Number(/\d+/.exec(nome)?.[0] ?? 0));
export function aplicacoesDaCultura(rows: TalhaoAdub[], cultura: string): AplicacaoPlano[] {
  const m = new Map<string, AplicacaoPlano>();
  for (const r of rows) {
    if (r.cultura !== cultura) continue;
    const chave = `${r.produtoId}|${r.aplicacao ?? 0}|${r.aplicacaoNome}`;
    const a = m.get(chave) ?? { chave, produtoId: r.produtoId, produto: r.produto, nome: r.aplicacaoNome, rotulo: [r.produto, r.aplicacaoNome].filter(Boolean).join(" · "), ordem: epoca(r.aplicacaoNome), ultimoDia: "", linhas: [] };
    a.linhas.push(r); if (r.ultimoDia > a.ultimoDia) a.ultimoDia = r.ultimoDia;
    m.set(chave, a);
  }
  return [...m.values()].sort((a, b) => a.ordem - b.ordem || a.produto.localeCompare(b.produto, "pt-BR"));
}
/** "200 kg/ha" ou, quando muda de talhão para talhão, "90 a 180 kg/ha". */
export function doseTexto(rows: TalhaoAdub[]): string {
  const d = rows.map((r) => r.dosePlano).filter((x): x is number => x != null && x > 0);
  if (!d.length) return "";
  const a = Math.min(...d), b = Math.max(...d);
  return a === b ? `${fmt(a, 0)} kg/ha` : `${fmt(a, 0)} a ${fmt(b, 0)} kg/ha`;
}

export async function listGeoTalhoes(): Promise<GeoTalhao[]> {
  return comCache("talhoes", await versaoMapa(), baixarGeoTalhoes);
}
async function baixarGeoTalhoes(): Promise<GeoTalhao[]> {
  const rows = await rpcPaginado("app_geo_talhoes_rpc", {});
  return rows.map((r) => ({ fazenda: s(r["fazenda"]), talhao: s(r["talhao"]), areaHa: n(r["area_ha"]), aneis: (r["aneis"] as number[][][] | null) ?? [] }));
}

export async function listProdutosJd(): Promise<ProdutoJd[]> {
  const rows = await rpcPaginado("app_produtos_jd_rpc", {});
  return rows.map((r) => ({
    nomeJd: s(r["nome_jd"]), ha: n(r["ha"]) ?? 0, talhoes: Number(r["talhoes"] ?? 0), primeiroDia: s(r["primeiro_dia"]), ultimoDia: s(r["ultimo_dia"]),
    produtoId: r["produto_id"] == null ? null : Number(r["produto_id"]), produto: s(r["produto"]),
  }));
}

export async function salvarDepara(nomeJd: string, produtoId: number | null): Promise<void> {
  const { error } = await sb().rpc("app_salvar_depara", { p_nome_jd: nomeJd, p_produto_id: produtoId });
  if (error) throw new Error(error.message);
}

// ------------------------------------------------------------------------------------------------
// Relatório (HTML usado na tela e no PDF) — padrão GMS, A4 paisagem
// ------------------------------------------------------------------------------------------------

const COR: Record<SitAdub, string> = { CONCLUIDO: "#A0C64B", EM_ANDAMENTO: "#E1B75A", PENDENTE: "#CFCABB", NAO_PLANEJADO: "#EEECE3" };
const NOME_SIT: Record<SitAdub, string> = { CONCLUIDO: "Concluído", EM_ANDAMENTO: "Em andamento", PENDENTE: "Pendente", NAO_PLANEJADO: "Não planejado" };
const cod = (t: string) => t.replace(/\s+/g, ""); // padrão do PCP: "CR 13" → "CR13"
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

interface Total { meta: number; aplicada: number; faltante: number; pct: number | null }
function total(rows: TalhaoAdub[]): Total {
  const pl = rows.filter((r) => r.planejado);
  const meta = pl.reduce((a, r) => a + r.meta, 0);
  const aplicada = pl.reduce((a, r) => a + Math.min(r.realizado, r.meta), 0);
  return { meta, aplicada, faltante: Math.max(meta - aplicada, 0), pct: meta > 0 ? (100 * aplicada) / meta : null };
}
const statusFazenda = (t: Total): { txt: string; cls: SitAdub } =>
  t.meta <= 0 ? { txt: "Não planejado", cls: "NAO_PLANEJADO" } : t.pct != null && t.pct >= 98 ? { txt: "Concluído", cls: "CONCLUIDO" } : t.aplicada > 0 ? { txt: "Em andamento", cls: "EM_ANDAMENTO" } : { txt: "Pendente", cls: "PENDENTE" };
const chip = (txt: string, cls: SitAdub) => `<span class="chip" style="background:${cls === "PENDENTE" ? "#9a968a" : cls === "NAO_PLANEJADO" ? "#E6E3D6" : cls === "CONCLUIDO" ? "#A0C64B" : "#C9A23D"};color:${cls === "NAO_PLANEJADO" ? "#6b6b60" : cls === "CONCLUIDO" ? "#222" : "#fff"}">${esc(txt)}</span>`;

/** Mapa SVG de status dos talhões de uma fazenda. */
export function svgMapa(geo: GeoTalhao[], st: Map<string, SitAdub>, fazenda: string): string {
  const g = geo.filter((x) => x.fazenda === fazenda && x.aneis.length);
  if (!g.length) return `<div class="vazio">Contornos não disponíveis para esta fazenda.</div>`;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const t of g) for (const a of t.aneis) for (const [x, y] of a) { if (x! < minX) minX = x!; if (x! > maxX) maxX = x!; if (y! < minY) minY = y!; if (y! > maxY) maxY = y!; }
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const W = (maxX - minX) * k, H = maxY - minY;
  const esc1000 = 1000 / Math.max(W, H);
  const pw = W * esc1000, ph = H * esc1000, m = 12;
  const P = (x: number, y: number) => `${((x - minX) * k * esc1000 + m).toFixed(1)},${((maxY - y) * esc1000 + m).toFixed(1)}`;
  const fs = Math.min(26, Math.max(9, 1000 / (Math.sqrt(g.length) * 10)));
  let paths = "", rotulos = "";
  for (const t of g) {
    const sit = st.get(t.talhao) ?? "NAO_PLANEJADO";
    const d = t.aneis.map((a) => `M${a.map(([x, y]) => P(x!, y!)).join("L")}Z`).join("");
    paths += `<path d="${d}" fill="${COR[sit]}" fill-rule="evenodd" stroke="${sit === "NAO_PLANEJADO" ? "#B9B6A8" : "#5b6b3a"}" stroke-width="${sit === "NAO_PLANEJADO" ? 0.8 : 1.1}"${sit === "NAO_PLANEJADO" ? ' stroke-dasharray="3 2"' : ""}/>`;
    let maior = t.aneis[0]!, am = 0;
    for (const a of t.aneis) { const xs = a.map((p) => p[0]!), ys = a.map((p) => p[1]!); const ar = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)); if (ar > am) { am = ar; maior = a; } }
    let cx = 0, cy = 0;
    for (const [x, y] of maior) { cx += x!; cy += y!; }
    cx /= maior.length; cy /= maior.length;
    rotulos += `<text x="${((cx - minX) * k * esc1000 + m).toFixed(1)}" y="${((maxY - cy) * esc1000 + m + fs * 0.35).toFixed(1)}" font-size="${fs.toFixed(1)}" text-anchor="middle" font-weight="700" fill="#222" stroke="#fff" stroke-width="${(fs * 0.22).toFixed(1)}" paint-order="stroke">${esc(cod(t.talhao))}</text>`;
  }
  const norte = `<g transform="translate(${(pw + m - 16).toFixed(0)},${m + 4})"><path d="M0,0 L-5,14 L0,11 L5,14Z" fill="#222"/><text y="26" font-size="11" text-anchor="middle" font-weight="700" fill="#222">N</text></g>`;
  return `<svg viewBox="0 0 ${(pw + 2 * m).toFixed(0)} ${(ph + 2 * m).toFixed(0)}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%" preserveAspectRatio="xMidYMid meet">${paths}${rotulos}${norte}</svg>`;
}

const legenda = `<div class="legmapa">${(["CONCLUIDO", "EM_ANDAMENTO", "PENDENTE", "NAO_PLANEJADO"] as SitAdub[]).map((k) => `<span><i style="background:${COR[k]}"></i>${NOME_SIT[k]}</span>`).join("")}</div>`;

const kpis = (t: Total, rotuloMeta: string) =>
  `<div class="kpis">${[[rotuloMeta, `${fmt(t.meta)} ha`, "#A0C64B"], ["Área aplicada", `${fmt(t.aplicada)} ha`, "#A0C64B"], ["Área faltante", `${fmt(t.faltante)} ha`, "#E1B75A"], ["% concluído", t.pct != null ? `${fmt(t.pct)} %` : "—", "#9a968a"]]
    .map(([k, v, c]) => `<div class="kpi" style="border-top-color:${c}"><small>${esc(k!)}</small><b>${esc(v!)}</b></div>`).join("")}</div>`;

const topo = (titulo: string) => cabecalhoGms({ titulo });

function donut(pct: number): string {
  const r = 70, c = 2 * Math.PI * r, f = Math.max(0, Math.min(100, pct)) / 100;
  return `<svg viewBox="0 0 200 200" style="width:100%;max-height:100%"><circle cx="100" cy="100" r="${r}" fill="none" stroke="#D9D4C7" stroke-width="30"/><circle cx="100" cy="100" r="${r}" fill="none" stroke="#8DB63C" stroke-width="30" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 100 100)"/><text x="100" y="108" text-anchor="middle" font-size="28" font-weight="700" fill="#3E5923">${fmt(pct)} %</text></svg>`;
}

function barras(linhas: { fazenda: string; nome: string; aplicada: number; faltante: number }[]): string {
  const max = Math.max(1, ...linhas.map((l) => l.aplicada + l.faltante));
  return `<div class="barras">${linhas.map((l) => `<div class="bl"><div class="bn">${esc(l.nome)}</div><div class="bb"><div style="width:${((l.aplicada / max) * 100).toFixed(1)}%;background:${corFazenda(l.fazenda)};color:${corTextoFazenda(l.fazenda)}">${l.aplicada / max >= 0.05 ? l.fazenda : ""}</div><div style="width:${((l.faltante / max) * 100).toFixed(1)}%;background:#D9D4C7"></div></div><div class="bv">${fmt(l.aplicada, 0)} / ${fmt(l.aplicada + l.faltante, 0)} ha</div></div>`).join("")}<div class="legmapa"><span>Cor da fazenda: área aplicada</span><span><i style="background:#D9D4C7"></i>Faltante</span></div></div>`;
}

type Pagina = { id: string; titulo: string; html: string };
/** Relatório de uma aplicação: visão geral e uma página por fazenda. `semPlano`: fazendas sem plano que ainda assim aparecem na visão geral. */
export function paginasAdubacao(produto: string, safra: string, rows: TalhaoAdub[], geo: GeoTalhao[], semPlano: string[] = []): Pagina[] {
  const titulo = `Relatório de Adubação — ${produto} · Safra 20${safra.replace("/", "/20")}`;
  const porFaz = new Map<string, TalhaoAdub[]>();
  for (const r of rows) porFaz.set(r.fazenda, [...(porFaz.get(r.fazenda) ?? []), r]);
  const fazendas = Object.keys(NOME_FAZENDA).filter((f) => porFaz.has(f) || semPlano.includes(f));
  const tot = total(rows), dose = doseTexto(rows), doseSub = dose ? ` · Dose planejada ${dose}` : "";
  const resumo = fazendas.map((f) => ({ f, t: total(porFaz.get(f) ?? []) }));
  const rodape = `<div class="rod">Mecanização Agrícola GMS</div>`;

  const p1 = `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Visão Geral — ${esc(produto)}</h2><div class="sub">${fazendas.length === 1 ? `Fazenda ${esc(NOME_FAZENDA[fazendas[0]!] ?? fazendas[0]!)}` : `Consolidado das ${fazendas.length} fazendas`} · Safra ${esc(safra)}${doseSub}</div>${kpis(tot, "Área total planejada")}
<div class="duas"><div class="cartao"><div class="ct">Resumo operacional por fazenda</div><table class="tb"><thead><tr><th>Fazenda</th><th>Área total (ha)</th><th>Aplicada (ha)</th><th>Faltante (ha)</th><th>% concluído</th><th>Status</th></tr></thead><tbody>${resumo.map(({ f, t }) => { const sf = statusFazenda(t); return `<tr><td><b>${esc(NOME_FAZENDA[f] ?? f)}</b></td><td>${fmt(t.meta)}</td><td>${fmt(t.aplicada)}</td><td>${fmt(t.faltante)}</td><td>${t.pct != null ? `${fmt(t.pct)}%` : "0,0%"}</td><td>${chip(sf.txt, sf.cls)}</td></tr>`; }).join("")}<tr class="tot"><td>Total GMS</td><td>${fmt(tot.meta)}</td><td>${fmt(tot.aplicada)}</td><td>${fmt(tot.faltante)}</td><td>${tot.pct != null ? `${fmt(tot.pct)}%` : "—"}</td><td></td></tr></tbody></table></div>
<div class="cartao"><div class="ct">Progresso geral</div><div class="donut">${donut(tot.pct ?? 0)}</div><div class="legmapa"><span><i style="background:#8DB63C"></i>Aplicada</span><span><i style="background:#D9D4C7"></i>Faltante</span></div></div></div>
<div class="cartao" style="margin-top:8px"><div class="ct">Área aplicada × faltante por fazenda (ha)</div>${barras(resumo.map(({ f, t }) => ({ fazenda: f, nome: NOME_FAZENDA[f] ?? f, aplicada: t.aplicada, faltante: t.faltante })))}</div></div>${rodape}</div>`;

  const paginas = resumo.filter(({ t }) => t.meta > 0).flatMap(({ f, t }) => {
    const pagina = (h: string, talhoes = false) => ({ id: `faz:${f}${talhoes ? ":talhoes" : ""}`, titulo: `Fazenda ${NOME_FAZENDA[f] ?? f}${talhoes ? " · talhões" : ""}`, html: h });
    const linhas = (porFaz.get(f) ?? []).filter((r) => r.planejado);
    const st = new Map(porFaz.get(f)!.map((r) => [r.talhao, r.situacao] as const));
    const nome = NOME_FAZENDA[f] ?? f;
    const cab = `<h2>Fazenda ${esc(nome)} — ${esc(produto)}</h2><div class="sub">${linhas.length} talhões planejados · Safra ${esc(safra)}${doseTexto(linhas) ? ` · Dose planejada ${doseTexto(linhas)}` : ""}</div>${kpis(t, "Área total")}`;
    const tabela = (ls: TalhaoAdub[], cls = "") => `<table class="tb ${cls}"><thead><tr><th>Talhão</th><th>Área total (ha)</th><th>Aplicada (ha)</th><th>Faltante (ha)</th><th>%</th><th>Dose plano</th><th>Dose aplic.</th><th>Status</th></tr></thead><tbody>${ls.map((r) => `<tr><td><b>${esc(cod(r.talhao))}</b></td><td>${fmt(r.meta)}</td><td>${fmt(Math.min(r.realizado, r.meta))}</td><td>${fmt(Math.max(r.meta - r.realizado, 0))}</td><td>${r.pct != null ? `${fmt(Math.min(r.pct, 100))}%` : "—"}</td><td>${r.dosePlano != null ? fmt(r.dosePlano, 0) : "—"}</td><td>${r.taxaAplicada != null && r.realizado > 0 ? fmt(r.taxaAplicada, 0) : "—"}</td><td>${chip(NOME_SIT[r.situacao], r.situacao)}</td></tr>`).join("")}<tr class="tot"><td>Total ${esc(nome)}</td><td>${fmt(t.meta)}</td><td>${fmt(t.aplicada)}</td><td>${fmt(t.faltante)}</td><td>${t.pct != null ? `${fmt(t.pct)}%` : "—"}</td><td></td><td></td><td></td></tr></tbody></table>`;
    const mapa = `<div class="cartao mapacard"><div class="ct">Mapa — status de aplicação</div><div class="mapa">${svgMapa(geo, st, f)}</div>${legenda}</div>`;
    if (linhas.length <= 14) return [pagina(`<div class="pgA">${topo(titulo)}<div class="corpo">${cab}<div class="duas"><div class="cartao"><div class="ct">Área por talhão</div>${tabela(linhas)}</div>${mapa}</div></div>${rodape}</div>`)];
    const meio = Math.ceil(linhas.length / 2);
    return [
      pagina(`<div class="pgA">${topo(titulo)}<div class="corpo">${cab}${mapa.replace('class="cartao mapacard"', 'class="cartao mapacard grande"')}</div>${rodape}</div>`),
      pagina(`<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Fazenda ${esc(nome)} — área por talhão</h2><div class="sub">${linhas.length} talhões planejados · Safra ${esc(safra)}</div><div class="duas iguais"><div class="cartao">${tabela(linhas.slice(0, meio))}</div><div class="cartao">${tabela(linhas.slice(meio))}</div></div></div>${rodape}</div>`, true),
    ];
  });
  return [{ id: "geral", titulo: "Visão geral", html: p1 }, ...paginas];
}

/** Célula de avanço: fundo na cor da situação e o percentual aplicado. */
function celula(t: Total, detalhe: boolean): string {
  if (t.meta <= 0) return `<td class="av"><div class="vz">—</div></td>`;
  const st = statusFazenda(t), p = Math.min(t.pct ?? 0, 100);
  return `<td class="av"><div style="background:${st.cls === "CONCLUIDO" ? "#A0C64B" : st.cls === "EM_ANDAMENTO" ? `linear-gradient(90deg,#E1B75A ${Math.max(p, 3).toFixed(0)}%,#F3E6C4 0)` : "#E9E6DA"}"><b>${st.cls === "PENDENTE" ? "0%" : `${fmt(p, p >= 10 || p === 0 ? 0 : 1)}%`}</b>${detalhe ? `<small>${fmt(t.aplicada, 0)} / ${fmt(t.meta, 0)} ha</small>` : ""}</div></td>`;
}
/** Resumo de uma cultura: todas as aplicações por fazenda e, em cada fazenda, talhão a talhão. */
export function paginasResumoCultura(cultura: string, safra: string, rows: TalhaoAdub[]): Pagina[] {
  const nomeC = NOME_CULTURA[cultura] ?? cultura, aps = aplicacoesDaCultura(rows, cultura);
  if (!aps.length) return [];
  const titulo = `Relatório de Adubação — ${nomeC} · Safra 20${safra.replace("/", "/20")}`, rodape = `<div class="rod">Mecanização Agrícola GMS</div>`;
  const legAv = `<div class="legmapa"><span><i style="background:#A0C64B"></i>Concluído</span><span><i style="background:#E1B75A"></i>Em andamento</span><span><i style="background:#E9E6DA"></i>Pendente</span></div>`;
  const todas = aps.flatMap((a) => a.linhas), fazendas = Object.keys(NOME_FAZENDA).filter((f) => todas.some((r) => r.fazenda === f));
  const ton = (ls: TalhaoAdub[]) => ls.reduce((s0, r) => s0 + (r.meta * (r.dosePlano ?? 0)) / 1000, 0);
  const comecadas = aps.filter((a) => a.linhas.some((r) => r.realizado > 0)).length;
  const caixas = (ls: TalhaoAdub[]) => { const t = total(ls), area = new Map(ls.map((r) => [r.talhao, Math.max(...ls.filter((x) => x.talhao === r.talhao).map((x) => x.meta))]));
    return `<div class="kpis">${[["Área adubada da cultura", `${fmt([...area.values()].reduce((x, y) => x + y, 0))} ha`, "#A0C64B"], ["Adubo planejado", `${fmt(ton(ls), 0)} t`, "#A0C64B"], ["Aplicações já feitas", `${fmt(t.aplicada, 0)} de ${fmt(t.meta, 0)} ha`, "#E1B75A"], ["% do plano de adubação", t.pct != null ? `${fmt(t.pct)} %` : "—", "#9a968a"]].map(([k, v, c]) => `<div class="kpi" style="border-top-color:${c}"><small>${esc(k!)}</small><b>${esc(v!)}</b></div>`).join("")}</div>`; };
  const cabFaz = fazendas.map((f) => `<th class="cf"><span style="background:${corFazenda(f)};color:${corTextoFazenda(f)}">${f}</span>${fazendas.length <= 4 ? ` ${esc(NOME_FAZENDA[f] ?? f)}` : ""}</th>`).join("");
  const geral: Pagina = { id: "geral", titulo: "Visão geral", html: `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Adubação do ${esc(nomeC.toLowerCase())} — todas as aplicações</h2><div class="sub">${aps.length} aplicações planejadas, ${comecadas} em execução ou concluídas · ${fazendas.length} fazenda${fazendas.length > 1 ? "s" : ""} · Safra ${esc(safra)}</div>${caixas(todas)}
<div class="cartao"><div class="ct">Avanço por aplicação e fazenda</div><table class="tb mz"><thead><tr><th>Aplicação</th><th>Dose</th><th>Previsto (t)</th>${cabFaz}<th class="cf">Total</th></tr></thead><tbody>${aps.map((a) => `<tr><td><b>${esc(a.produto)}</b> · ${esc(a.nome)}</td><td>${doseTexto(a.linhas)}</td><td>${fmt(ton(a.linhas), 0)}</td>${fazendas.map((f) => celula(total(a.linhas.filter((r) => r.fazenda === f)), true)).join("")}${celula(total(a.linhas), true)}</tr>`).join("")}</tbody></table>${legAv}</div></div>${rodape}</div>` };
  const porFazenda = fazendas.map((f): Pagina => {
    const ls = todas.filter((r) => r.fazenda === f), minhas = aps.filter((a) => a.linhas.some((r) => r.fazenda === f)), tals = [...new Set(ls.map((r) => r.talhao))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })), nome = NOME_FAZENDA[f] ?? f;
    return { id: `faz:${f}`, titulo: `Fazenda ${nome}`, html: `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Fazenda ${esc(nome)} — adubação do ${esc(nomeC.toLowerCase())}</h2><div class="sub">${tals.length} talhões · ${minhas.length} aplicações planejadas · Safra ${esc(safra)}</div>${caixas(ls)}
<div class="cartao"><div class="ct">Avanço por talhão</div><table class="tb mz ${tals.length > 22 ? "mini" : ""}"><thead><tr><th>Talhão</th><th>Área (ha)</th>${minhas.map((a) => `<th class="cf">${esc(a.rotulo)}</th>`).join("")}</tr></thead><tbody>${tals.map((t) => `<tr><td><b>${esc(cod(t))}</b></td><td>${fmt(Math.max(...ls.filter((r) => r.talhao === t).map((r) => r.meta)))}</td>${minhas.map((a) => celula(total(a.linhas.filter((r) => r.fazenda === f && r.talhao === t)), false)).join("")}</tr>`).join("")}<tr class="tot"><td>Total</td><td></td>${minhas.map((a) => celula(total(a.linhas.filter((r) => r.fazenda === f)), false)).join("")}</tr></tbody></table>${legAv}</div></div>${rodape}</div>` };
  });
  return [geral, ...porFazenda];
}

export const CSS_ADUBACAO = `
${CSS_CABECALHO_GMS}
${CSS_BARRA_FAZENDA}
@page { size: A4 landscape; margin: 6mm; }
.adb { font-family: Gilroy, Montserrat, Poppins, 'Helvetica Neue', Arial, sans-serif; color:#222; font-size:10px; }
.adb .pgA { background:#F1F0E7; width:285mm; height:197mm; box-sizing:border-box; position:relative; overflow:hidden; page-break-after:always; break-after:page; margin:0 auto 10px; display:flex; flex-direction:column; }
.adb .pgA:last-child { page-break-after:auto; break-after:auto; }
.adb .gh { padding:8px 14px 0; }
.adb .corpo { padding:10px 14px 4px; flex:1; min-height:0; display:flex; flex-direction:column; }
.adb h2 { margin:0; font-size:14px; color:#222; } .adb .sub { color:#6b6b60; font-size:8.5px; margin:1px 0 7px; }
.adb .kpis { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin-bottom:8px; }
.adb .kpi { background:#fff; border-radius:5px; border-top:2px solid #A0C64B; padding:6px 10px; } .adb .kpi small { display:block; color:#6b6b60; font-size:7.5px; text-transform:uppercase; letter-spacing:.3px; } .adb .kpi b { font-size:16px; color:#3E5923; }
.adb .duas { display:grid; grid-template-columns:1.05fr 1fr; gap:8px; flex:1; min-height:0; } .adb .duas.iguais { grid-template-columns:1fr 1fr; }
.adb .cartao { background:#fff; border-radius:5px; padding:0 0 6px; min-height:0; overflow:hidden; display:flex; flex-direction:column; }
.adb .ct { background:#3E5923; color:#F1F0E7; font-weight:700; font-size:8.5px; text-transform:uppercase; padding:5px 10px; margin-bottom:4px; }
.adb .tb { width:100%; border-collapse:collapse; font-size:8.5px; } .adb .tb th { text-align:left; background:#EDEBDD; color:#444; font-weight:600; padding:4px 8px; } .adb .tb td { padding:3.2px 8px; border-bottom:.5px solid #EEEDE3; }
.adb .tb tr.tot td { font-weight:700; background:#EDEBDD; border-top:1.5px solid #8DB63C; }
.adb .mz td { vertical-align:middle; } .adb .mz .cf { text-align:center; } .adb .mz .cf span { display:inline-block; min-width:18px; border-radius:3px; padding:1px 4px; font-weight:700; }
.adb .mz .av { padding:2px 4px; text-align:center; } .adb .mz .av div { border-radius:3px; padding:4px 3px; color:#222; } .adb .mz .av small { display:block; font-size:7px; color:#444; margin-top:1px; } .adb .mz .av .vz { background:none; color:#9a968a; }
.adb .mz.mini td { padding:1px 8px; font-size:7.6px; } .adb .mz.mini .av { padding:1px 4px; } .adb .mz.mini .av div { padding:1.4px 3px; }
.adb .chip { display:inline-block; border-radius:9px; padding:1px 7px; font-size:7.5px; font-weight:700; white-space:nowrap; }
.adb .mapa { flex:1; min-height:0; margin:0 8px; background:#E3E1DA; border-radius:3px; overflow:hidden; }
.adb .mapacard.grande { flex:1; } .adb .vazio { padding:20px; color:#6b6b60; }
.adb .legmapa { display:flex; gap:12px; justify-content:center; font-size:8px; padding-top:5px; color:#444; } .adb .legmapa i { display:inline-block; width:9px; height:9px; margin-right:4px; vertical-align:-1px; }
.adb .donut { flex:1; min-height:0; display:flex; align-items:center; justify-content:center; padding:4px 30px; }
.adb .barras { padding:2px 10px; } .adb .bl { display:grid; grid-template-columns:78px 1fr 92px; gap:8px; align-items:center; margin:4px 0; font-size:8.5px; } .adb .bb { display:flex; height:13px; background:#F1F0E7; } .adb .bb div { text-align:center; font-size:8px; font-weight:700; line-height:13px; overflow:hidden; white-space:nowrap; } .adb .bv { text-align:right; color:#555; }
.adb .rod { padding:3px 14px 6px; color:#6b6b60; font-size:7.5px; text-align:center; }
@media screen { .adb .pgA { box-shadow:0 1px 4px rgba(0,0,0,.2); } }
`;
