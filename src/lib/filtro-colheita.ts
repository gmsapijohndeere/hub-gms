/**
 * Limpeza do mapa de colheita (no estilo do MapFilter, LAP/ESALQ): tira os pontos que não representam a lavoura
 * (posição, produtividade, velocidade ou largura inválidas) e depois os que destoam do talhão (global) e dos vizinhos
 * (local, na mesma passada e em volta). Não altera os dados originais: devolve só o motivo de cada ponto.
 * Os pontos vêm em colunas (um vetor por atributo): um talhão tem centenas de milhares de registros.
 */
export interface PontosColheita {
  n: number;
  /** posição em metros a partir do canto sudoeste do mapa */
  x: Float32Array; y: Float32Array;
  /** produtividade do registro */
  v: Float32Array;
  /** km/h */
  vel: Float32Array;
  /** segundos (hora universal) */
  t: Float64Array;
  /** área do registro (largura × distância) */
  area: Float32Array;
  /** largura colhida no registro, em metros (plataforma cheia ou só parte dela) */
  largura: Float32Array;
  /** rumo da máquina, em graus */
  rumo: Float32Array;
  /** máquina (os registros da mesma máquina, em ordem de tempo, formam as passadas) */
  maquina: Int32Array;
  /** 0 quando o ponto está fora do contorno do talhão */
  dentro: Uint8Array;
}

export type PontoSolto = { x: number; y: number; v: number; vel: number; t: number; area: number; largura: number; rumo?: number; maquina: number; dentro?: boolean };
/** Monta as colunas a partir de uma lista de pontos (testes e arquivos pequenos). */
export function pontosDe(lista: PontoSolto[]): PontosColheita {
  const n = lista.length;
  const P: PontosColheita = { n, x: new Float32Array(n), y: new Float32Array(n), v: new Float32Array(n), vel: new Float32Array(n), t: new Float64Array(n), area: new Float32Array(n), largura: new Float32Array(n), rumo: new Float32Array(n), maquina: new Int32Array(n), dentro: new Uint8Array(n) };
  lista.forEach((q, i) => { P.x[i] = q.x; P.y[i] = q.y; P.v[i] = q.v; P.vel[i] = q.vel; P.t[i] = q.t; P.area[i] = q.area; P.largura[i] = q.largura; P.rumo[i] = q.rumo ?? 0; P.maquina[i] = q.maquina; P.dentro[i] = q.dentro === false ? 0 : 1; });
  return P;
}

export interface Limites {
  velMin: number; velMax: number;
  /** largura mínima, em fração da plataforma cheia (a mais comum no talhão) */
  larguraMin: number;
  /** mudança de velocidade em relação ao registro anterior da máquina (fração) */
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

/** Mediana dos `n` primeiros valores do vetor (ordena esse trecho no lugar). */
export function medianaDe(a: Float32Array | Float64Array, n: number): number {
  const s = a.subarray(0, n).sort(), m = n >> 1;
  return n % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Índices dos pontos em ordem de máquina e, dentro dela, de tempo. */
export function ordemDeTrabalho(P: PontosColheita): Uint32Array {
  const o = new Uint32Array(P.n);
  for (let i = 0; i < P.n; i++) o[i] = i;
  return o.sort((a, b) => P.maquina[a]! - P.maquina[b]! || P.t[a]! - P.t[b]! || a - b);
}

/** Média e CV ponderados pela área de cada registro. */
export function resumir(P: PontosColheita, usar: (i: number) => boolean, valor: ArrayLike<number> = P.v): Resumo {
  let n = 0, A = 0, s = 0, s2 = 0, min = Infinity, max = -Infinity;
  for (let i = 0; i < P.n; i++) {
    const v = valor[i]!, area = P.area[i]!;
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
export function filtrarColheita(P: PontosColheita, lim: Limites = LIMITES_SOJA, ordem: Uint32Array = ordemDeTrabalho(P)): Uint8Array {
  const { n, x, y, v, vel, t, largura, maquina } = P;
  const motivo = new Uint8Array(n);
  // plataforma cheia: a largura dos três quartos dos registros (as colheitadeiras do talhão costumam ter a mesma)
  const larg = largura.filter((w) => w > 0).sort();
  const cheia = larg.length ? larg[Math.floor(larg.length * 0.75)]! : 0;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(x[i]!) || !Number.isFinite(y[i]!)) motivo[i] = 1;
    else if (!P.dentro[i]) motivo[i] = 2;
    else if (!(v[i]! > 0)) motivo[i] = 3;
    else if (!(vel[i]! >= lim.velMin && vel[i]! <= lim.velMax)) motivo[i] = 4;
    else if (largura[i]! < lim.larguraMin * cheia) motivo[i] = 9;
  }
  // só compara registros seguidos da mesma máquina (depois de uma parada a velocidade é outra história)
  for (let k = 1; k < n; k++) {
    const i = ordem[k]!, a = ordem[k - 1]!;
    if (!motivo[i] && maquina[i] === maquina[a] && t[i]! - t[a]! <= 3 && vel[a]! > 0 && Math.abs(vel[i]! - vel[a]!) / vel[a]! > lim.saltoVel) motivo[i] = 5;
  }
  let vivos = 0;
  const buf = new Float32Array(n);
  for (let i = 0; i < n; i++) if (!motivo[i]) buf[vivos++] = v[i]!;
  if (!vivos) return motivo;
  const med = medianaDe(buf, vivos);
  for (let i = 0; i < n; i++) if (!motivo[i] && Math.abs(v[i]! - med) > lim.global * med) motivo[i] = 6;

  // mesma passada: a decisão usa os pontos vivos antes desta etapa, para a ordem não influenciar
  const antes = motivo.slice();
  for (let k = 0; k < n; k++) {
    const i = ordem[k]!;
    if (antes[i]) continue;
    let q = 0;
    for (let d = -lim.janela; d <= lim.janela; d++) {
      if (!d || k + d < 0 || k + d >= n) continue;
      const j = ordem[k + d]!;
      if (!antes[j] && maquina[j] === maquina[i] && Math.abs(t[j]! - t[i]!) <= lim.janela * 2) buf[q++] = v[j]!;
    }
    if (q < 3) continue;
    const m = medianaDe(buf, q);
    if (Math.abs(v[i]! - m) > lim.passada * m) motivo[i] = 7;
  }

  // em volta: os pontos são separados em quadras do tamanho do raio; só as nove quadras vizinhas são percorridas
  const R = lim.raioM, base = motivo.slice();
  let maxX = 0, maxY = 0;
  for (let i = 0; i < n; i++) if (!base[i]) { if (x[i]! > maxX) maxX = x[i]!; if (y[i]! > maxY) maxY = y[i]!; }
  const qx = Math.floor(maxX / R) + 1, qy = Math.floor(maxY / R) + 1;
  const quadra = (i: number) => Math.max(0, Math.floor(y[i]! / R)) * qx + Math.max(0, Math.floor(x[i]! / R));
  const inicio = new Uint32Array(qx * qy + 1);
  for (let i = 0; i < n; i++) if (!base[i]) inicio[quadra(i) + 1]!++;
  for (let c = 0; c < qx * qy; c++) inicio[c + 1] = inicio[c + 1]! + inicio[c]!;
  const lista = new Uint32Array(inicio[qx * qy]!), pos = inicio.slice(0, qx * qy);
  for (let i = 0; i < n; i++) if (!base[i]) { const c = quadra(i); lista[pos[c]!] = i; pos[c] = pos[c]! + 1; }
  for (let i = 0; i < n; i++) {
    if (base[i]) continue;
    const cx = Math.max(0, Math.floor(x[i]! / R)), cy = Math.max(0, Math.floor(y[i]! / R));
    let q = 0;
    for (let yy = Math.max(0, cy - 1); yy <= Math.min(qy - 1, cy + 1); yy++) for (let xx = Math.max(0, cx - 1); xx <= Math.min(qx - 1, cx + 1); xx++) {
      const c = yy * qx + xx;
      for (let k = inicio[c]!; k < inicio[c + 1]!; k++) {
        const j = lista[k]!;
        if (j !== i && (x[j]! - x[i]!) ** 2 + (y[j]! - y[i]!) ** 2 <= R * R) buf[q++] = v[j]!;
      }
    }
    if (q < 5) continue;
    const m = medianaDe(buf, q);
    if (Math.abs(v[i]! - m) > lim.local * m) motivo[i] = 8;
  }
  return motivo;
}
