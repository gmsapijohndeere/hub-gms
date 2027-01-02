/**
 * Filtragem de mapa de colheita no estilo MapFilter 2.0 (LAP/ESALQ): tira os pontos que não representam a lavoura
 * (posição, produtividade ou velocidade inválidas) e depois os que destoam do talhão (global) e dos vizinhos (local,
 * na mesma passada e em volta). Não altera os dados originais: devolve só o motivo de cada ponto.
 */
export interface PontoColheita {
  /** posição em metros a partir de um canto qualquer */
  x: number; y: number;
  /** produtividade do registro */
  v: number;
  /** km/h */
  vel: number;
  /** máquina e seção: os registros da mesma trilha vêm em ordem de tempo */
  trilha: number;
  /** segundos */
  t: number;
  /** área do registro (largura × distância), para as médias */
  area: number;
  /** largura colhida no registro, em metros (plataforma cheia ou só parte dela) */
  largura: number;
  /** false quando o ponto está fora do contorno do talhão */
  dentro: boolean;
}

export interface Limites {
  velMin: number; velMax: number;
  /** largura mínima, em fração da plataforma cheia (a mais comum no talhão) */
  larguraMin: number;
  /** mudança de velocidade em relação ao registro anterior da trilha (fração) */
  saltoVel: number;
  /** distância máxima da mediana do talhão (fração) */
  global: number;
  /** vizinhos em volta: raio em metros e distância máxima da mediana deles (fração) */
  raioM: number; local: number;
  /** mesma passada: registros para cada lado e distância máxima da mediana deles (fração) */
  janela: number; passada: number;
}

export const LIMITES_SOJA: Limites = { velMin: 2, velMax: 9, larguraMin: 0.5, saltoVel: 0.2, global: 0.6, raioM: 25, local: 0.3, janela: 5, passada: 0.25 };

export const MOTIVOS = ["", "Sem coordenada válida", "Fora do talhão", "Produtividade zero ou nula", "Velocidade fora da faixa", "Mudança brusca de velocidade", "Longe da mediana do talhão", "Destoa da mesma passada", "Destoa dos vizinhos", "Plataforma parcial"] as const;

export interface Resumo { pontos: number; media: number; min: number; max: number; cv: number }

const mediana = (a: number[]) => { a.sort((p, q) => p - q); const m = a.length >> 1; return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2; };

/** Média e CV ponderados pela área de cada registro. */
export function resumir(p: PontoColheita[], usar: (i: number) => boolean): Resumo {
  let n = 0, A = 0, s = 0, s2 = 0, min = Infinity, max = -Infinity;
  for (let i = 0; i < p.length; i++) {
    const { v, area } = p[i]!;
    if (!usar(i) || !(v > 0) || !(area > 0)) continue;
    n++; A += area; s += v * area; s2 += v * v * area;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!n) return { pontos: 0, media: 0, min: 0, max: 0, cv: 0 };
  const media = s / A;
  return { pontos: n, media, min, max, cv: (Math.sqrt(Math.max(0, s2 / A - media * media)) / media) * 100 };
}

/** Motivo de cada ponto (índice em MOTIVOS; 0 = fica). Cada etapa só olha os pontos que passaram nas anteriores. */
export function filtrarColheita(p: PontoColheita[], lim: Limites = LIMITES_SOJA): Uint8Array {
  const motivo = new Uint8Array(p.length);
  const trilhas = new Map<number, number[]>();
  // plataforma cheia: a maior largura entre as bem frequentes (as colheitadeiras do talhão costumam ter a mesma)
  const larguras = p.map((q) => q.largura).filter((w) => w > 0).sort((a, b) => a - b);
  const cheia = larguras.length ? larguras[Math.floor(larguras.length * 0.75)]! : 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i]!;
    let a = trilhas.get(q.trilha);
    if (!a) trilhas.set(q.trilha, (a = []));
    a.push(i);
    if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) motivo[i] = 1;
    else if (!q.dentro) motivo[i] = 2;
    else if (!(q.v > 0)) motivo[i] = 3;
    else if (!(q.vel >= lim.velMin && q.vel <= lim.velMax)) motivo[i] = 4;
    else if (q.largura < lim.larguraMin * cheia) motivo[i] = 9;
  }
  for (const a of trilhas.values()) {
    a.sort((i, j) => p[i]!.t - p[j]!.t);
    for (let k = 1; k < a.length; k++) {
      const q = p[a[k]!]!, ant = p[a[k - 1]!]!;
      // só compara registros seguidos (depois de uma parada a velocidade é outra história)
      if (!motivo[a[k]!] && q.t - ant.t <= 3 && ant.vel > 0 && Math.abs(q.vel - ant.vel) / ant.vel > lim.saltoVel) motivo[a[k]!] = 5;
    }
  }
  const vivos: number[] = [];
  for (let i = 0; i < p.length; i++) if (!motivo[i]) vivos.push(p[i]!.v);
  if (!vivos.length) return motivo;
  const med = mediana(vivos);
  for (let i = 0; i < p.length; i++) if (!motivo[i] && Math.abs(p[i]!.v - med) > lim.global * med) motivo[i] = 6;

  // mesma passada: a decisão usa os pontos vivos antes desta etapa, para a ordem não influenciar
  const antes = motivo.slice();
  for (const a of trilhas.values()) {
    for (let k = 0; k < a.length; k++) {
      const i = a[k]!;
      if (antes[i]) continue;
      const viz: number[] = [];
      for (let d = -lim.janela; d <= lim.janela; d++) {
        const j = a[k + d];
        if (d && j !== undefined && !antes[j] && Math.abs(p[j]!.t - p[i]!.t) <= lim.janela * 2) viz.push(p[j]!.v);
      }
      if (viz.length < 3) continue;
      const m = mediana(viz);
      if (Math.abs(p[i]!.v - m) > lim.passada * m) motivo[i] = 7;
    }
  }

  // em volta: grade de células do tamanho do raio; só as 9 células vizinhas são percorridas
  const R = lim.raioM, grade = new Map<number, number[]>();
  const chave = (cx: number, cy: number) => cx * 100_003 + cy;
  const base = motivo.slice();
  for (let i = 0; i < p.length; i++) {
    if (base[i]) continue;
    const k = chave(Math.floor(p[i]!.x / R), Math.floor(p[i]!.y / R));
    const c = grade.get(k);
    if (c) c.push(i); else grade.set(k, [i]);
  }
  for (let i = 0; i < p.length; i++) {
    if (base[i]) continue;
    const q = p[i]!, cx = Math.floor(q.x / R), cy = Math.floor(q.y / R);
    const viz: number[] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const j of grade.get(chave(cx + dx, cy + dy)) ?? []) {
        if (j !== i && (p[j]!.x - q.x) ** 2 + (p[j]!.y - q.y) ** 2 <= R * R) viz.push(p[j]!.v);
      }
    }
    if (viz.length < 5) continue;
    const m = mediana(viz);
    if (Math.abs(q.v - m) > lim.local * m) motivo[i] = 8;
  }
  return motivo;
}
