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

export type FiguraMaquina = "colheitadeira" | "algodao" | "pulverizador" | "distribuidor" | "trator" | "trator-9r" | "plantadeira" | "caminhao";
export function figuraDe(nome: string, tipoJd = ""): FiguraMaquina {
  const n = nome.trim().toUpperCase(), t = tipoJd.toUpperCase();
  if (/^VC\b|CAMINH[AÃ]O/.test(n) || /TRUCK|VE[IÍ]CULO/.test(t)) return "caminhao";
  if (/\bCP ?\d{3}\b/.test(n) || /COTTON|ALGOD/.test(t)) return "algodao";
  // o distribuidor de sólidos (4040DN, 400R DN) chega da John Deere como pulverizador: quem diz é o nome
  if (/\bDN\b|\d+R?DN\b/.test(n) || /SPREADER/.test(t)) return "distribuidor";
  if (/^PV\b/.test(n) || /SPRAYER|PULVER/.test(t)) return "pulverizador";
  if (/^(CL|TC)\b|^(CL|TC) ?\d|\b[ST]\d{3}\b|\bSTS\b/.test(n) || /COMBINE|COLHEDORA/.test(t)) return "colheitadeira";
  if (/^PL\b/.test(n) || /PLANTER|DRILL/.test(t)) return "plantadeira";
  return /\b9\d{3}(R|RX|RT)?\b/.test(n) ? "trator-9r" : "trator";
}
/** largura ÷ altura de cada figura: o PDF do celular não respeita object-fit */
export const PROPORCAO: Record<FiguraMaquina | "colheitadeira-soja" | "colheitadeira-milho", number> = { "colheitadeira-soja": 2.464, "colheitadeira-milho": 2.5, "trator-9r": 1.893, plantadeira: 1.411, colheitadeira: 1.955, algodao: 1.875, pulverizador: 2.259, distribuidor: 1.83, trator: 1.518, caminhao: 2.232 };
export type Plataforma = "soja" | "milho" | null;
/** Plataforma da colheita do dia na fazenda: milho tem a própria; soja e arroz usam a de soja. Com milho e outra cultura no mesmo dia não dá para saber qual máquina levou qual, e a colheitadeira sai sem. */
export function plataformaDe(atividades: { atividade: string; cultura: string }[]): Plataforma {
  const c = new Set(atividades.filter((a) => a.atividade === "COLHEITA").map((a) => a.cultura.split("_")[0]));
  const milho = c.has("CORN"), soja = c.has("SOYBEANS") || c.has("RICE");
  return milho && soja ? null : milho ? "milho" : soja ? "soja" : null;
}
/** Figura da máquina dentro de uma caixa de `w` × `h`; a colheitadeira de grãos que colheu no dia leva a plataforma. */
export function imgMaquina(nome: string, tipoJd = "", w = 46, h = 20, plataforma: Plataforma = null): string {
  const base = figuraDe(nome, tipoJd), f = base === "colheitadeira" && plataforma ? (`colheitadeira-${plataforma}` as const) : base, p = PROPORCAO[f], alt = Math.min(h, w / p);
  return `<img src="/icones/maquinas/${f}.png?v=3" width="${Math.round(alt * p)}" height="${Math.round(alt)}" alt="" style="display:inline-block;max-width:none">`;
}
