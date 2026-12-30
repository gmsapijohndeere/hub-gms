/** Quanto este navegador baixou do banco e ainda não informou. O pulso manda a soma, e a página Sistema compara com a cota do Supabase. */
const CHAVE = "hubgms:uso";
let bytes = 0;
let reqs = 0;
/** Parte de `bytes` que foi mapa de operação (arquivo da John Deere e mapa guardado). */
let mapas = 0;

if (typeof window !== "undefined") {
  try {
    const g = JSON.parse(window.localStorage.getItem(CHAVE) ?? "null") as { bytes?: number; reqs?: number; mapas?: number } | null;
    bytes = Number(g?.bytes ?? 0) || 0; reqs = Number(g?.reqs ?? 0) || 0; mapas = Number(g?.mapas ?? 0) || 0;
    window.localStorage.removeItem(CHAVE);
  } catch { /* navegador sem armazenamento */ }
  window.addEventListener("pagehide", () => {
    try { if (bytes || reqs) window.localStorage.setItem(CHAVE, JSON.stringify({ bytes, reqs, mapas })); } catch { /* idem */ }
  });
}

/** A cota conta o que trafega, e o banco manda comprimido: mede o tamanho em gzip (ou 1/6 do original, em navegador antigo). */
export async function tamanhoGzip(b: ArrayBuffer): Promise<number> {
  if (b.byteLength < 1400) return b.byteLength;
  if (typeof CompressionStream === "undefined") return b.byteLength / 6;
  const r = new Blob([b]).stream().pipeThrough(new CompressionStream("gzip")).getReader();
  let t = 0;
  for (;;) { const { done, value } = await r.read(); if (done) return t; t += (value as Uint8Array).byteLength; }
}
/** Soma a resposta ao consumo deste navegador (600 bytes de cabeçalhos). */
export function contarResposta(res: Response): void {
  reqs++;
  void res.clone().arrayBuffer().then(tamanhoGzip).then((t) => { bytes += t + 600; }).catch(() => undefined);
}
/**
 * Mapa de operação baixado. `fora` = veio pela função jd-mapa, que não passa pelo medidor das chamadas ao banco:
 * entra também no total. O mapa guardado (Storage) já está no total; aqui só é marcado como mapa.
 */
export function contarMapa(n: number, fora: boolean): void {
  if (!(n > 0)) return;
  mapas += n;
  if (fora) { bytes += n + 600; reqs++; }
}
export function retirarUso(): { bytes: number; reqs: number; mapas: number } {
  const u = { bytes: Math.round(bytes), reqs, mapas: Math.round(mapas) };
  bytes = 0; reqs = 0; mapas = 0;
  return u;
}
export function devolverUso(u: { bytes: number; reqs: number; mapas: number }): void { bytes += u.bytes; reqs += u.reqs; mapas += u.mapas; }
