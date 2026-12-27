import type { GeoTalhao } from "./adubacao";
import { corOp } from "./cores-operacao";

/** Desenhos do relatório diário: contorno do talhão, mapa da fazenda e a figura de cada tipo de máquina. Só atributos no SVG: o PDF do celular não lê CSS dentro dele. */
type Anel = number[][];
interface Caixa { d: (aneis: Anel[]) => string }

function caixa(todos: Anel[], w: number, h: number, folga: number): Caixa {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const a of todos) for (const p of a) { const x = p[0]!, y = p[1]!; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180), L = Math.max((x1 - x0) * k, 1e-9), A = Math.max(y1 - y0, 1e-9);
  const e = Math.min((w - 2 * folga) / L, (h - 2 * folga) / A), dx = (w - L * e) / 2, dy = (h - A * e) / 2;
  return { d: (aneis) => aneis.map((a) => {
    // ponto a menos de meio pixel do anterior não aparece no desenho e só pesaria no PDF
    const pts: [number, number][] = [];
    for (const p of a) { const x = (p[0]! - x0) * k * e + dx, y = (y1 - p[1]!) * e + dy, u = pts[pts.length - 1]; if (!u || Math.hypot(x - u[0], y - u[1]) >= 0.5) pts.push([x, y]); }
    return pts.length > 2 ? `M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L")}Z` : "";
  }).join("") };
}
const svg = (w: number, h: number, corpo: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${corpo}</svg>`;

const achar = (geo: GeoTalhao[], fazenda: string, talhao: string) => geo.find((g) => g.fazenda === fazenda && g.talhao === talhao && g.aneis.length > 0);

/** Contorno do talhão na cor da operação; vazio quando o talhão não tem desenho. */
export function svgTalhao(geo: GeoTalhao[], fazenda: string, talhao: string, atividade: string, w = 26, h = 20): string {
  const g = achar(geo, fazenda, talhao);
  if (!g) return "";
  const cor = corOp(atividade);
  return svg(w, h, `<path d="${caixa(g.aneis, w, h, 1).d(g.aneis)}" fill="${cor}" fill-opacity="0.35" fill-rule="evenodd" stroke="${cor}" stroke-width="1.3" stroke-linejoin="round"/>`);
}

const PESO = ["COLHEITA", "PLANTIO", "PREPARO_SOLO", "FERTILIZANTE", "PULVERIZACAO"];
/** Mapa da fazenda: os talhões trabalhados no dia na cor da operação, os outros em cinza. */
export function svgFazenda(geo: GeoTalhao[], fazenda: string, feitos: { talhao: string; atividade: string }[], w = 120, h = 54): string {
  const g = geo.filter((x) => x.fazenda === fazenda && x.aneis.length > 0);
  if (!g.length) return "";
  const c = caixa(g.flatMap((x) => x.aneis), w, h, 1), op = new Map<string, string>();
  for (const f of feitos) { const a = op.get(f.talhao); if (!a || PESO.indexOf(f.atividade) < PESO.indexOf(a)) op.set(f.talhao, f.atividade); }
  const um = (x: GeoTalhao) => { const a = op.get(x.talhao); return `<path d="${c.d(x.aneis)}" fill="${a ? corOp(a) : "#E3E0D3"}" fill-rule="evenodd" stroke="${a ? "#FFFFFF" : "#BDB9A8"}" stroke-width="0.6"/>`; };
  return svg(w, h, [...g].sort((a, b) => Number(op.has(a.talhao)) - Number(op.has(b.talhao))).map(um).join(""));
}

export type FiguraMaquina = "colheitadeira" | "algodao" | "pulverizador" | "trator-8r" | "trator-9r";
/** O distribuidor autopropelido (DN) usa o mesmo chassi do pulverizador, por isso a mesma figura. */
export function figuraDe(nome: string, tipoJd = ""): FiguraMaquina {
  const n = nome.toUpperCase(), t = tipoJd.toUpperCase();
  if (/\bCP ?\d{3}\b/.test(n) || /COTTON|ALGOD/.test(t)) return "algodao";
  if (/^PV\b|\bDN\b|\d+DN\b/.test(n) || /SPRAYER|PULVER|SPREADER/.test(t)) return "pulverizador";
  if (/^(CL|TC)\b|^(CL|TC) ?\d|\b[ST]\d{3}\b|\bSTS\b/.test(n) || /COMBINE|COLHEDORA/.test(t)) return "colheitadeira";
  return /\b9\d{3}R?/.test(n) ? "trator-9r" : "trator-8r";
}
/** largura ÷ altura de cada figura: o PDF do celular não respeita object-fit */
const PROPORCAO: Record<FiguraMaquina, number> = { colheitadeira: 1.438, algodao: 1.458, pulverizador: 1.448, "trator-8r": 1.458, "trator-9r": 1.448 };
export function imgMaquina(nome: string, tipoJd = "", h = 19): string {
  const f = figuraDe(nome, tipoJd);
  return `<img src="/icones/maquinas/${f}.png" width="${Math.round(h * PROPORCAO[f])}" height="${h}" alt="" style="display:inline-block;max-width:none">`;
}
