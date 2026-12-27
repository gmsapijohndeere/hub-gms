import type { GeoTalhao } from "./adubacao";
import { corOp } from "./cores-operacao";

/** Desenhos do relatório diário: contorno do talhão e a figura de cada tipo de máquina. Só atributos no SVG: o PDF do celular não lê CSS dentro dele. */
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

export type FiguraMaquina = "colheitadeira" | "algodao" | "pulverizador" | "distribuidor" | "trator" | "caminhao";
export function figuraDe(nome: string, tipoJd = ""): FiguraMaquina {
  const n = nome.trim().toUpperCase(), t = tipoJd.toUpperCase();
  if (/^VC\b/.test(n) || /TRUCK|VE[IÍ]CULO/.test(t)) return "caminhao";
  if (/\bCP ?\d{3}\b/.test(n) || /COTTON|ALGOD/.test(t)) return "algodao";
  // o distribuidor de sólidos (4040DN, 400R DN) chega da John Deere como pulverizador: quem diz é o nome
  if (/\bDN\b|\d+R?DN\b/.test(n) || /SPREADER/.test(t)) return "distribuidor";
  if (/^PV\b/.test(n) || /SPRAYER|PULVER/.test(t)) return "pulverizador";
  if (/^(CL|TC)\b|^(CL|TC) ?\d|\b[ST]\d{3}\b|\bSTS\b/.test(n) || /COMBINE|COLHEDORA/.test(t)) return "colheitadeira";
  return "trator";
}
/** largura ÷ altura de cada figura: o PDF do celular não respeita object-fit */
const PROPORCAO: Record<FiguraMaquina, number> = { colheitadeira: 1.955, algodao: 1.875, pulverizador: 2.259, distribuidor: 1.83, trator: 1.518, caminhao: 2.232 };
/** Figura da máquina dentro de uma caixa de `w` × `h`. */
export function imgMaquina(nome: string, tipoJd = "", w = 40, h = 20): string {
  const f = figuraDe(nome, tipoJd), p = PROPORCAO[f], alt = Math.min(h, w / p);
  return `<img src="/icones/maquinas/${f}.png?v=2" width="${Math.round(alt * p)}" height="${Math.round(alt)}" alt="" style="display:inline-block;max-width:none">`;
}
