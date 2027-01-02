import { medianaDe, ordemDeTrabalho, type PontosColheita } from "./filtro-colheita";

/**
 * Mapa de colheita corrigido. Depois da limpeza (filtro-colheita), as leituras são igualadas em dois passos e viram
 * uma superfície contínua:
 * 1) máquina e dia: onde passadas de máquinas diferentes ficaram lado a lado o chão é o mesmo, e a diferença entre elas
 *    é calibração;
 * 2) passada: cada passada é comparada com a produtividade da região em volta e alinhada a ela;
 * 3) interpolação: média dos pontos em volta de cada célula, com peso que cai com a distância.
 */

/** Grade de células quadradas a partir do canto sudoeste (0, 0); `valores` por linha, do sul para o norte. */
export interface Superficie { nx: number; ny: number; celulaM: number; valores: Float32Array }

export interface OpcoesCorrecao {
  /** lado da célula da superfície, em metros */
  celulaM: number;
  /** passadas vizinhas: distância máxima entre pontos, em metros */
  vizinhoM: number;
  /** a "região em volta" de uma passada: suavização em metros */
  regiaoM: number;
  /** suavização do mapa final, em metros */
  suaveM: number;
  /** correção máxima de uma passada (fração) */
  limitePassada: number;
  /** a passada acaba quando a máquina fica este tempo sem registro (s) ou muda de rumo (graus) */
  pausaS: number; viradaGraus: number;
  /** a média (ponderada pela área) que o mapa corrigido deve ter; sem ela, fica a média dos pontos limpos */
  mediaAlvo?: number;
}
export const CORRECAO_PADRAO: OpcoesCorrecao = { celulaM: 5, vizinhoM: 16, regiaoM: 40, suaveM: 15, limitePassada: 0.25, pausaS: 45, viradaGraus: 30 };

/** Borra a grade com uma gaussiana de `sigma` células (em linhas e depois em colunas). */
export function borrar(g: Float64Array, nx: number, ny: number, sigma: number): Float64Array {
  const r = Math.max(1, Math.ceil(3 * sigma));
  const k = new Float64Array(2 * r + 1);
  let sk = 0;
  for (let i = 0; i <= 2 * r; i++) { k[i] = Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)); sk += k[i]!; }
  for (let i = 0; i <= 2 * r; i++) k[i] = k[i]! / sk;
  const tmp = new Float64Array(g.length), out = new Float64Array(g.length);
  for (let y = 0; y < ny; y++) {
    const o = y * nx;
    for (let x = 0; x < nx; x++) {
      let s = 0;
      for (let d = Math.max(-r, -x), f = Math.min(r, nx - 1 - x); d <= f; d++) s += g[o + x + d]! * k[d + r]!;
      tmp[o + x] = s;
    }
  }
  for (let y = 0; y < ny; y++) {
    const d0 = Math.max(-r, -y), d1 = Math.min(r, ny - 1 - y), o = y * nx;
    for (let d = d0; d <= d1; d++) {
      const kk = k[d + r]!, oo = (y + d) * nx;
      for (let x = 0; x < nx; x++) out[o + x] = out[o + x]! + tmp[oo + x]! * kk;
    }
  }
  return out;
}

/** Resolve o sistema linear A·x = b (eliminação de Gauss com pivô); A é alterada. */
function resolver(A: Float64Array[], b: Float64Array): Float64Array {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    if (p !== c) { const t = A[p]!; A[p] = A[c]!; A[c] = t; const tb = b[p]!; b[p] = b[c]!; b[c] = tb; }
    const piv = A[c]![c]!;
    if (Math.abs(piv) < 1e-12) continue;
    for (let r = c + 1; r < n; r++) {
      const f = A[r]![c]! / piv;
      if (!f) continue;
      for (let q = c; q < n; q++) A[r]![q] = A[r]![q]! - f * A[c]![q]!;
      b[r] = b[r]! - f * b[c]!;
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r]!;
    for (let q = r + 1; q < n; q++) s -= A[r]![q]! * x[q]!;
    x[r] = Math.abs(A[r]![r]!) < 1e-12 ? 0 : s / A[r]![r]!;
  }
  return x;
}

export interface Correcao {
  /** índices (em P) dos pontos que ficaram depois da limpeza */
  idx: Uint32Array;
  /** produtividade corrigida de cada um deles */
  v: Float32Array;
  passadas: number;
  /** menor e maior fator de máquina e dia */
  fatorMin: number; fatorMax: number;
}

/** Iguala as máquinas (por dia) e as passadas. `motivo` vem de filtrarColheita (0 = o ponto fica). */
export function corrigirPassadas(P: PontosColheita, motivo: Uint8Array, op: OpcoesCorrecao = CORRECAO_PADRAO, ordem: Uint32Array = ordemDeTrabalho(P)): Correcao {
  // pontos bons, já em ordem de máquina e tempo
  let n = 0;
  for (let i = 0; i < P.n; i++) if (!motivo[i]) n++;
  const idx = new Uint32Array(n);
  { let q = 0; for (let k = 0; k < P.n; k++) { const i = ordem[k]!; if (!motivo[i]) idx[q++] = i; } }
  const x = new Float32Array(n), y = new Float32Array(n), A = new Float32Array(n), L = new Float64Array(n);
  const ps = new Int32Array(n), md = new Int32Array(n);
  const diaDe = new Map<number, number>();
  let np = 0, maxX = 0, maxY = 0;
  for (let k = 0; k < n; k++) {
    const i = idx[k]!;
    x[k] = P.x[i]!; y[k] = P.y[i]!; A[k] = P.area[i]!; L[k] = Math.log(P.v[i]!);
    if (x[k]! > maxX) maxX = x[k]!;
    if (y[k]! > maxY) maxY = y[k]!;
    if (k) {
      const a = idx[k - 1]!, virada = Math.abs(((P.rumo[i]! - P.rumo[a]! + 540) % 360) - 180);
      if (P.maquina[i] !== P.maquina[a] || P.t[i]! - P.t[a]! > op.pausaS || virada > op.viradaGraus) np++;
    }
    ps[k] = np;
    // dia de trabalho no fuso de Cuiabá; cada par (máquina, dia) ganha um número
    const chave = P.maquina[i]! * 100000 + Math.floor((P.t[i]! - 4 * 3600) / 86400) % 100000;
    let g = diaDe.get(chave);
    if (g === undefined) diaDe.set(chave, (g = diaDe.size));
    md[k] = g;
  }
  np++;
  const nMD = diaDe.size;

  // ---- 1) máquina e dia: diferença entre pontos vizinhos de passadas diferentes
  const R = op.vizinhoM, qx = Math.floor(maxX / R) + 1, qy = Math.floor(maxY / R) + 1;
  const quadra = (k: number) => Math.max(0, Math.floor(y[k]! / R)) * qx + Math.max(0, Math.floor(x[k]! / R));
  const inicio = new Uint32Array(qx * qy + 1);
  for (let k = 0; k < n; k++) inicio[quadra(k) + 1]!++;
  for (let c = 0; c < qx * qy; c++) inicio[c + 1] = inicio[c + 1]! + inicio[c]!;
  const lista = new Uint32Array(n), pos = inicio.slice(0, qx * qy);
  for (let k = 0; k < n; k++) { const c = quadra(k); lista[pos[c]!] = k; pos[c] = pos[c]! + 1; }
  const difs = new Map<number, { v: Float32Array; n: number }>();
  for (let k = 0; k < n; k++) {
    const cx = Math.max(0, Math.floor(x[k]! / R)), cy = Math.max(0, Math.floor(y[k]! / R));
    for (let yy = Math.max(0, cy - 1); yy <= Math.min(qy - 1, cy + 1); yy++) for (let xx = Math.max(0, cx - 1); xx <= Math.min(qx - 1, cx + 1); xx++) {
      const c = yy * qx + xx;
      for (let q = inicio[c]!; q < inicio[c + 1]!; q++) {
        const j = lista[q]!;
        if (j <= k || md[j] === md[k] || ps[j] === ps[k] || (x[j]! - x[k]!) ** 2 + (y[j]! - y[k]!) ** 2 > R * R) continue;
        const a = Math.min(md[k]!, md[j]!), b = Math.max(md[k]!, md[j]!), d = md[k]! < md[j]! ? L[k]! - L[j]! : L[j]! - L[k]!;
        let e = difs.get(a * nMD + b);
        if (!e) difs.set(a * nMD + b, (e = { v: new Float32Array(256), n: 0 }));
        if (e.n === e.v.length) { const maior = new Float32Array(e.v.length * 2); maior.set(e.v); e.v = maior; }
        e.v[e.n++] = d;
      }
    }
  }
  const M = Array.from({ length: nMD }, () => new Float64Array(nMD)), rhs = new Float64Array(nMD);
  for (const [chave, e] of difs) {
    const a = Math.floor(chave / nMD), b = chave % nMD, w = e.n, med = medianaDe(e.v, e.n);
    M[a]![a] = M[a]![a]! + w; M[b]![b] = M[b]![b]! + w; M[a]![b] = M[a]![b]! - w; M[b]![a] = M[b]![a]! - w;
    rhs[a] = rhs[a]! + w * med; rhs[b] = rhs[b]! - w * med;
  }
  // um mínimo na diagonal: quem não tem vizinha fica sem correção, e a solução fica em torno de zero
  for (let a = 0; a < nMD; a++) M[a]![a] = M[a]![a]! + 1e-6 * (1 + M[a]![a]!);
  const offMD = resolver(M, rhs);
  { let s = 0, w = 0; for (let k = 0; k < n; k++) { s += offMD[md[k]!]! * A[k]!; w += A[k]!; } const m = w ? s / w : 0; for (let a = 0; a < nMD; a++) offMD[a] = offMD[a]! - m; }
  let fatorMin = Infinity, fatorMax = -Infinity;
  for (let a = 0; a < nMD; a++) { const f = Math.exp(-offMD[a]!); if (f < fatorMin) fatorMin = f; if (f > fatorMax) fatorMax = f; }
  for (let k = 0; k < n; k++) L[k] = L[k]! - offMD[md[k]!]!;

  // ---- 2) passada: desvio (mediana) em relação à região em volta, com freio nas passadas curtas
  const cel = op.celulaM, nx = Math.floor(maxX / cel) + 1, ny = Math.floor(maxY / cel) + 1;
  const celula = new Uint32Array(n);
  for (let k = 0; k < n; k++) celula[k] = Math.max(0, Math.floor(y[k]! / cel)) * nx + Math.max(0, Math.floor(x[k]! / cel));
  const W = new Float64Array(nx * ny);
  for (let k = 0; k < n; k++) W[celula[k]!] = W[celula[k]!]! + A[k]!;
  const sig = op.regiaoM / cel, bW = borrar(W, nx, ny, sig);
  const conta = new Uint32Array(np + 1);
  for (let k = 0; k < n; k++) conta[ps[k]! + 1]!++;
  for (let p = 0; p < np; p++) conta[p + 1] = conta[p + 1]! + conta[p]!;
  // os pontos já estão em ordem de passada (máquina e tempo)
  const offP = new Float64Array(np), res = new Float64Array(n);
  for (let volta = 0; volta < 6; volta++) {
    const S = new Float64Array(nx * ny);
    for (let k = 0; k < n; k++) S[celula[k]!] = S[celula[k]!]! + (L[k]! - offP[ps[k]!]!) * A[k]!;
    const bS = borrar(S, nx, ny, sig);
    for (let p = 0; p < np; p++) {
      const a = conta[p]!, c = conta[p + 1]! - a;
      if (!c) continue;
      for (let q = 0; q < c; q++) { const k = a + q, ce = celula[k]!; res[q] = L[k]! - bS[ce]! / Math.max(bW[ce]!, 1e-9); }
      const m = medianaDe(res, c) * (c / (c + 15));
      offP[p] = Math.max(-op.limitePassada, Math.min(op.limitePassada, m));
    }
  }
  const v = new Float32Array(n);
  let antes = 0, depois = 0, area = 0;
  for (let k = 0; k < n; k++) { v[k] = Math.exp(L[k]! - offP[ps[k]!]!); antes += P.v[idx[k]!]! * A[k]!; depois += v[k]! * A[k]!; area += A[k]!; }
  const alvo = op.mediaAlvo != null && op.mediaAlvo > 0 ? op.mediaAlvo * area : antes;
  const ajuste = depois > 0 ? alvo / depois : 1;
  for (let k = 0; k < n; k++) v[k] = v[k]! * ajuste;
  return { idx, v, passadas: np, fatorMin, fatorMax };
}

/**
 * Superfície contínua dos pontos corrigidos, do canto (0, 0) até (largM, altM). Onde não há colheita por perto
 * (menos de 15 % de cobertura na vizinhança) a célula fica vazia (NaN).
 */
export function interpolar(P: PontosColheita, c: Correcao, largM: number, altM: number, op: OpcoesCorrecao = CORRECAO_PADRAO): Superficie {
  const cel = op.celulaM, nx = Math.max(1, Math.ceil(largM / cel)), ny = Math.max(1, Math.ceil(altM / cel));
  const S = new Float64Array(nx * ny), W = new Float64Array(nx * ny);
  for (let k = 0; k < c.idx.length; k++) {
    const i = c.idx[k]!, ix = Math.floor(P.x[i]! / cel), iy = Math.floor(P.y[i]! / cel);
    if (ix < 0 || iy < 0 || ix >= nx || iy >= ny) continue;
    const a = P.area[i]!;
    S[iy * nx + ix] = S[iy * nx + ix]! + c.v[k]! * a; W[iy * nx + ix] = W[iy * nx + ix]! + a;
  }
  const sig = op.suaveM / cel, bS = borrar(S, nx, ny, sig), bW = borrar(W, nx, ny, sig);
  const minimo = 0.15 * cel * cel;
  const valores = new Float32Array(nx * ny);
  for (let k = 0; k < valores.length; k++) valores[k] = bW[k]! > minimo ? bS[k]! / bW[k]! : NaN;
  return { nx, ny, celulaM: cel, valores };
}

/** Valor da superfície num ponto (metros), interpolando entre as células vizinhas que têm valor; NaN se nenhuma tem. */
export function valorEm(s: Superficie, xm: number, ym: number): number {
  const u = xm / s.celulaM - 0.5, w = ym / s.celulaM - 0.5;
  const x0 = Math.floor(u), y0 = Math.floor(w), fx = u - x0, fy = w - y0;
  let soma = 0, peso = 0;
  for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) {
    const xx = x0 + dx, yy = y0 + dy;
    if (xx < 0 || yy < 0 || xx >= s.nx || yy >= s.ny) continue;
    const val = s.valores[yy * s.nx + xx]!;
    if (val !== val) continue;
    const p = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy);
    soma += val * p; peso += p;
  }
  return peso > 0.25 ? soma / peso : NaN;
}
