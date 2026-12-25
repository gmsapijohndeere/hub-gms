import { comCache } from "./cache-local";
import { versaoMapa } from "./pulso";
import { getSupabase } from "./supabase";
import { NOME_FAZENDA, fmt } from "./relatorio-html";
import type { GeoTalhao } from "./adubacao";
import { CULTURAS_PLANTIO, corVariedade, dmy, esc, haPorVariedade, svgMapaPlantio, topo, type CoresStatus, type Pagina, type TalhaoPlantio } from "./plantio";

/**
 * Mapa de variedade: polígonos reais da área plantada (shapefile das máquinas da John Deere), por talhão × variedade × dia.
 * Os polígonos são gerados pelo coletor (jd-fila) e lidos pela função app_plantio_geo_rpc.
 */
export interface PoligonoPlantio {
  fazenda: string; talhao: string; variedadeId: number | null; variedade: string; cor: string | null; dia: string; ha: number;
  /** anéis [lon, lat]; regra par-ímpar (furos incluídos) */
  aneis: number[][][];
}

export async function listPoligonosPlantio(safra: string, cultura: string): Promise<PoligonoPlantio[]> {
  return comCache(`poligonos|${safra}|${cultura}`, await versaoMapa(), () => baixarPoligonos(safra, cultura));
}
async function baixarPoligonos(safra: string, cultura: string): Promise<PoligonoPlantio[]> {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  const out: PoligonoPlantio[] = [];
  for (let from = 0; from < 20000; from += 500) {
    const { data, error } = await c.rpc("app_plantio_geo_rpc", { p_safra: safra, p_cultura: cultura }).range(from, from + 499);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    for (const r of rows) {
      out.push({
        fazenda: String(r["fazenda"] ?? ""), talhao: String(r["talhao"] ?? ""), variedadeId: r["variedade_id"] == null ? null : Number(r["variedade_id"]),
        variedade: String(r["variedade"] ?? "Outras"), cor: r["cor"] == null ? null : String(r["cor"]), dia: String(r["dia"] ?? ""), ha: Number(r["ha"] ?? 0),
        aneis: (r["aneis"] as number[][][] | null) ?? [],
      });
    }
    if (rows.length < 500) break;
  }
  return out;
}

export const corPol = (p: Pick<PoligonoPlantio, "variedade" | "cor" | "variedadeId">) => corVariedade({ nome: p.variedade, cor: p.cor, id: p.variedadeId });

/** Ponto dentro de um conjunto de anéis (regra par-ímpar). */
export function dentro(lon: number, lat: number, aneis: number[][][]): boolean {
  let d = false;
  for (const r of aneis) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i]!, b = r[j]!;
      if ((a[1]! > lat) !== (b[1]! > lat) && lon < ((b[0]! - a[0]!) * (lat - a[1]!)) / (b[1]! - a[1]!) + a[0]!) d = !d;
    }
  }
  return d;
}

/** Em que talhão e variedade está uma posição (GPS), se estiver dentro de algum. */
export function localizar(lon: number, lat: number, geo: GeoTalhao[], pol: PoligonoPlantio[]): { fazenda: string; talhao: string; variedade: string | null; dia: string | null; cor: string | null } | null {
  const t = geo.find((g) => g.aneis.length && dentro(lon, lat, g.aneis));
  if (!t) return null;
  const achadas = pol.filter((p) => p.fazenda === t.fazenda && p.talhao === t.talhao && dentro(lon, lat, p.aneis)).sort((a, b) => a.ha - b.ha);
  const p = achadas[0];
  return { fazenda: t.fazenda, talhao: t.talhao, variedade: p?.variedade ?? null, dia: p?.dia ?? null, cor: p ? corPol(p) : null };
}

const nat = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true });

/** Área plantada por variedade em cada talhão (reparte o realizado do talhão pela fatia de cada variedade, como o relatório). */
function haTalhaoVariedade(t: TalhaoPlantio): { nome: string; cor: string; ha: number }[] {
  const tot = t.variedades.reduce((a, v) => a + v.ha, 0);
  if (tot <= 0 || t.meta <= 0) return [];
  const plantado = Math.min(t.realizado, t.meta);
  if (plantado <= 0) return [];
  return t.variedades.filter((v) => v.ha > 0).map((v) => ({ nome: v.nome, cor: corVariedade(v), ha: (plantado * v.ha) / tot })).sort((a, b) => b.ha - a.ha);
}

export interface EntradaMapaVariedade {
  cultura: string; safra: string; talhoes: TalhaoPlantio[]; geo: GeoTalhao[]; poligonos: PoligonoPlantio[]; cores: CoresStatus;
  /** só esta fazenda (código); vazio = todas */
  fazenda?: string | undefined; gerado?: Date | undefined; posicao?: string | undefined;
}

/** PDF do mapa de variedade: resumo geral + uma página por fazenda (mapa, área por variedade e talhões). A4 paisagem, padrão GMS. */
export function paginasMapaVariedade(e: EntradaMapaVariedade): Pagina[] {
  const nomeCultura = CULTURAS_PLANTIO[e.cultura] ?? e.cultura;
  const titulo = `Mapa de Variedades ${nomeCultura} · Safra ${e.safra}`;
  const rodape = `<div class="rod">Mecanização Agrícola GMS</div>`;
  const pol = e.poligonos.filter((p) => !e.posicao || p.dia <= e.posicao);
  const todas = Object.keys(NOME_FAZENDA).filter((f) => e.talhoes.some((t) => t.fazenda === f && t.realizado > 0 && t.meta > 0));
  const lista = e.fazenda ? todas.filter((f) => f === e.fazenda) : todas;
  if (!lista.length) return [{ id: "mv-vazio", titulo: "Mapa de variedades", html: `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Sem plantio registrado</h2><div class="sub">Ainda não há área plantada de ${esc(nomeCultura.toLowerCase())} na safra ${esc(e.safra)}${e.fazenda ? ` na fazenda selecionada` : ""}.</div></div>${rodape}</div>` }];

  const plantados = e.talhoes.filter((t) => lista.includes(t.fazenda) && t.meta > 0 && t.realizado > 0);
  const porVar = haPorVariedade(plantados);
  const totHa = porVar.reduce((a, v) => a + v.ha, 0);
  const faz = (f: string) => NOME_FAZENDA[f] ?? f;
  const chip = (c: string) => `<i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${c};vertical-align:-1px;margin-right:5px"></i>`;
  const kpi = (r: string, v: string, c = "#A0C64B") => `<div class="kpi" style="border-top-color:${c}"><small>${esc(r)}</small><b>${esc(v)}</b></div>`;

  // por variedade: fazendas e nº de talhões
  const infoVar = porVar.map((v) => {
    const fz = new Set<string>(), tl = new Set<string>();
    for (const t of plantados) if (haTalhaoVariedade(t).some((x) => x.nome === v.nome)) { fz.add(t.fazenda); tl.add(`${t.fazenda}|${t.talhao}`); }
    return { ...v, fazendas: [...fz].sort(), talhoes: tl.size };
  });
  const linhasVar = infoVar.map((v) => `<tr><td>${chip(v.cor)}<b>${esc(v.nome)}</b></td><td style="text-align:right">${fmt(v.ha, 0)}</td><td style="text-align:right">${totHa > 0 ? fmt((100 * v.ha) / totHa, 1) : "—"}%</td><td style="text-align:right">${v.talhoes}</td><td>${v.fazendas.map((f) => esc(f)).join(" · ")}</td></tr>`).join("");
  const linhasFaz = lista.map((f) => {
    const ts = plantados.filter((t) => t.fazenda === f);
    const vs = haPorVariedade(ts);
    const ha = vs.reduce((a, v) => a + v.ha, 0);
    return `<tr><td><b>${esc(faz(f))}</b></td><td style="text-align:right">${ts.length}</td><td style="text-align:right">${fmt(ha, 0)}</td><td>${vs.slice(0, 3).map((v) => `${chip(v.cor)}${esc(v.nome)} ${fmt(v.ha, 0)}`).join(" &nbsp; ")}${vs.length > 3 ? ` <small>+${vs.length - 3}</small>` : ""}</td></tr>`;
  }).join("");

  const resumo: Pagina = { id: "mv-resumo", titulo: "Resumo", html: `<div class="pgA">${topo(titulo)}<div class="corpo"><h2>Mapa de variedades · ${esc(nomeCultura)} ${esc(e.safra)}</h2><div class="sub">${e.fazenda ? `Fazenda ${esc(faz(e.fazenda))}` : `Consolidado de ${lista.length} fazendas`}${e.posicao ? ` · posição em ${dmy(e.posicao)}` : ""}</div>
<div class="kpis">${kpi("Área plantada", `${fmt(totHa, 0)} ha`, "#2E9B3E")}${kpi("Variedades", String(porVar.length), "#E1B75A")}${kpi("Talhões plantados", String(plantados.length), "#3E5923")}${kpi("Fazendas", String(lista.length))}</div>
<div class="duas" style="grid-template-columns:1.25fr 1fr"><div class="cartao"><div class="ct">Área por variedade</div><table class="tb"><thead><tr><th>Variedade</th><th style="text-align:right">Área (ha)</th><th style="text-align:right">%</th><th style="text-align:right">Talhões</th><th>Fazendas</th></tr></thead><tbody>${linhasVar}<tr class="tot"><td>TOTAL</td><td style="text-align:right">${fmt(totHa, 0)}</td><td style="text-align:right">100%</td><td style="text-align:right">${plantados.length}</td><td></td></tr></tbody></table></div>
<div class="cartao"><div class="ct">Área por fazenda</div><table class="tb"><thead><tr><th>Fazenda</th><th style="text-align:right">Talhões</th><th style="text-align:right">Área (ha)</th><th>Principais variedades (ha)</th></tr></thead><tbody>${linhasFaz}</tbody></table></div></div></div>${rodape}</div>` };

  const porFaz: Pagina[] = lista.map((f) => {
    const ts = plantados.filter((t) => t.fazenda === f).sort((a, b) => nat(a.talhao, b.talhao));
    const vs = haPorVariedade(ts);
    const ha = vs.reduce((a, v) => a + v.ha, 0);
    const linV = vs.map((v) => {
      const tals = ts.filter((t) => haTalhaoVariedade(t).some((x) => x.nome === v.nome)).map((t) => t.talhao);
      return `<tr><td>${chip(v.cor)}<b>${esc(v.nome)}</b></td><td style="text-align:right">${fmt(v.ha, 0)}</td><td style="text-align:right">${ha > 0 ? fmt((100 * v.ha) / ha, 0) : "—"}%</td><td style="font-size:7px;color:#555">${esc(tals.join(" · "))}</td></tr>`;
    }).join("");
    const linT = ts.map((t) => {
      const hv = haTalhaoVariedade(t);
      return `<div class="mvt"><b>${esc(t.talhao)}</b><span>${fmt(Math.min(t.realizado, t.meta), 1)} ha</span><em>${hv.map((x) => `${chip(x.cor)}${esc(x.nome)}${hv.length > 1 ? ` ${fmt(x.ha, 0)}` : ""}`).join(" ")}</em></div>`;
    }).join("");
    const mapa = svgMapaPlantio(e.geo, e.talhoes, f, e.cores, pol, "variedade");
    const html = `<div class="pgA">${topo(titulo, `FAZENDA ${faz(f).toUpperCase()}`)}<div class="corpo"><div class="mv"><div class="cartao mapacard"><div class="ct">Mapa de variedades — ${esc(faz(f))}</div><div class="mapa"><div class="mapasvg" style="height:100%">${mapa}</div></div><div class="legmapa"><span>${ts.length} talhões plantados · ${fmt(ha, 0)} ha${e.posicao ? ` · posição em ${dmy(e.posicao)}` : ""}</span><span><i style="display:inline-block;width:9px;height:9px;margin-right:4px;vertical-align:-1px;background:#E4E2D6"></i>Ainda sem plantio</span><span><i style="display:inline-block;width:9px;height:9px;margin-right:4px;vertical-align:-1px;background:${e.cores.sem}"></i>Sem plantio (talhão sem ${esc(nomeCultura.toLowerCase())})</span></div></div>
<div class="mvd"><div class="cartao"><div class="ct">Área por variedade</div><table class="tb"><thead><tr><th>Variedade</th><th style="text-align:right">ha</th><th style="text-align:right">%</th><th>Talhões</th></tr></thead><tbody>${linV}<tr class="tot"><td>TOTAL</td><td style="text-align:right">${fmt(ha, 0)}</td><td style="text-align:right">100%</td><td></td></tr></tbody></table></div>
<div class="cartao" style="flex:1"><div class="ct">Talhões</div><div class="mvl">${linT}</div></div></div></div></div>${rodape}</div>`;
    return { id: `mv:${f}`, titulo: `Fazenda ${faz(f)}`, html };
  });
  return [resumo, ...porFaz];
}

export const CSS_MAPA_VARIEDADE = `
.adb .mv { display:grid; grid-template-columns:1fr 104mm; gap:8px; flex:1; min-height:0; }
.adb .mvd { display:flex; flex-direction:column; gap:8px; min-height:0; }
.adb .mvl { column-count:2; column-gap:10px; padding:0 10px; font-size:7.5px; overflow:hidden; flex:1; }
.adb .mvt { break-inside:avoid; display:grid; grid-template-columns:auto auto; gap:0 6px; padding:2px 0; border-bottom:.5px solid #EEEDE3; }
.adb .mvt b { font-size:8.5px; color:#3E5923; } .adb .mvt span { text-align:right; color:#555; } .adb .mvt em { grid-column:1 / -1; font-style:normal; color:#444; font-size:7px; }
.adb .mapacard .mapa { display:flex; } .adb .mapacard .mapasvg { flex:1; }
`;
