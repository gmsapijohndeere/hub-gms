/**
 * Mapa de colheita corrigido: iguala a calibração das colheitadeiras onde elas trabalharam lado a lado e interpola os
 * pontos já filtrados numa grade contínua e suave, dentro do contorno do talhão.
 */

export interface Amostra { x: number; y: number; v: number; area: number; maquina: number }

/**
 * Fator de correção de cada máquina. Em cada quadra de `ladoM` com duas ou mais máquinas, o chão é praticamente o
 * mesmo: a diferença entre as médias delas é calibração. Os fatores saem do conjunto das quadras (mínimos quadrados no
 * logaritmo) e são ajustados para a média do talhão não mudar. Máquina sem vizinha fica com fator 1.
 */
export function fatoresMaquina(p: Amostra[], ladoM = 40, minPontos = 8): Map<number, number> {
  const quadras = new Map<string, Map<number, { s: number; a: number; n: number }>>();
  for (const q of p) {
    const k = `${Math.floor(q.x / ladoM)},${Math.floor(q.y / ladoM)}`;
    let m = quadras.get(k);
    if (!m) quadras.set(k, (m = new Map()));
    const c = m.get(q.maquina) ?? { s: 0, a: 0, n: 0 };
    c.s += q.v * q.area; c.a += q.area; c.n++;
    m.set(q.maquina, c);
  }
  const grupos = [...quadras.values()]
    .map((m) => [...m].filter(([, c]) => c.n >= minPontos && c.a > 0).map(([maq, c]) => ({ maq, log: Math.log(c.s / c.a), peso: c.n })))
    .filter((g) => g.length > 1);
  const f = new Map<number, number>(p.map((q) => [q.maquina, 0]));
  // alterna: produtividade real de cada quadra ↔ desvio de cada máquina
  for (let it = 0; it < 200; it++) {
    const soma = new Map<number, [number, number]>();
    for (const g of grupos) {
      let s = 0, w = 0;
      for (const c of g) { s += (c.log - f.get(c.maq)!) * c.peso; w += c.peso; }
      for (const c of g) {
        const t = soma.get(c.maq) ?? [0, 0];
        t[0] += (c.log - s / w) * c.peso; t[1] += c.peso;
        soma.set(c.maq, t);
      }
    }
    for (const [maq, [s, w]] of soma) f.set(maq, s / w);
  }
  let antes = 0, depois = 0;
  for (const q of p) { antes += q.v * q.area; depois += q.v * Math.exp(-f.get(q.maquina)!) * q.area; }
  const ajuste = depois > 0 ? antes / depois : 1;
  return new Map([...f].map(([maq, d]) => [maq, Math.exp(-d) * ajuste]));
}

export interface Superficie { nx: number; ny: number; celulaM: number; x0: number; y0: number; valores: Float32Array }

/** Borra a grade com uma gaussiana (em linhas e depois em colunas). */
function borrar(g: Float64Array, nx: number, ny: number, sigma: number): Float64Array {
  const r = Math.ceil(3 * sigma);
  const k = Float64Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const passo = (a: Float64Array, horizontal: boolean) => {
    const out = new Float64Array(a.length);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const v = a[y * nx + x]!;
      if (!v) continue;
      for (let d = -r; d <= r; d++) {
        const xx = horizontal ? x + d : x, yy = horizontal ? y : y + d;
        if (xx >= 0 && xx < nx && yy >= 0 && yy < ny) out[yy * nx + xx] = out[yy * nx + xx]! + v * k[d + r]!;
      }
    }
    return out;
  };
  return passo(passo(g, true), false);
}

/**
 * Interpolação contínua: média dos pontos em volta de cada célula, com peso que cai com a distância (gaussiana de
 * `suaveM` metros). Onde não há ponto perto, vale uma vizinhança quatro vezes maior. `dentro` recorta no talhão (NaN fora).
 */
export function interpolar(p: Amostra[], dentro: (x: number, y: number) => boolean, celulaM = 5, suaveM = 12): Superficie {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of p) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
  if (!p.length) return { nx: 0, ny: 0, celulaM, x0: 0, y0: 0, valores: new Float32Array(0) };
  const nx = Math.floor((x1 - x0) / celulaM) + 1, ny = Math.floor((y1 - y0) / celulaM) + 1;
  const soma = new Float64Array(nx * ny), peso = new Float64Array(nx * ny);
  for (const q of p) {
    const i = Math.floor((q.y - y0) / celulaM) * nx + Math.floor((q.x - x0) / celulaM);
    soma[i] = soma[i]! + q.v * q.area; peso[i] = peso[i]! + q.area;
  }
  const camada = (m: number) => ({ s: borrar(soma, nx, ny, m / celulaM), w: borrar(peso, nx, ny, m / celulaM) });
  const perto = camada(suaveM), longe = camada(suaveM * 4);
  // menos que isto de peso é só a cauda da gaussiana de um ponto distante
  let maxW = 0;
  for (const w of perto.w) maxW = Math.max(maxW, w);
  const minimo = maxW * 0.01;
  const valores = new Float32Array(nx * ny).fill(NaN);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    if (!dentro(x0 + (x + 0.5) * celulaM, y0 + (y + 0.5) * celulaM)) continue;
    const i = y * nx + x, c = perto.w[i]! > minimo ? perto : longe;
    if (c.w[i]! > 0) valores[i] = c.s[i]! / c.w[i]!;
  }
  return { nx, ny, celulaM, x0, y0, valores };
}
