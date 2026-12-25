/** Quanto este navegador baixou do banco e ainda não informou. O pulso manda a soma, e a página Sistema compara com a cota do Supabase. */
const CHAVE = "hubgms:uso";
let bytes = 0;
let reqs = 0;

if (typeof window !== "undefined") {
  try {
    const g = JSON.parse(window.localStorage.getItem(CHAVE) ?? "null") as { bytes?: number; reqs?: number } | null;
    bytes = Number(g?.bytes ?? 0) || 0; reqs = Number(g?.reqs ?? 0) || 0;
    window.localStorage.removeItem(CHAVE);
  } catch { /* navegador sem armazenamento */ }
  window.addEventListener("pagehide", () => {
    try { if (bytes || reqs) window.localStorage.setItem(CHAVE, JSON.stringify({ bytes, reqs })); } catch { /* idem */ }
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
export function retirarUso(): { bytes: number; reqs: number } {
  const u = { bytes: Math.round(bytes), reqs };
  bytes = 0; reqs = 0;
  return u;
}
export function devolverUso(u: { bytes: number; reqs: number }): void { bytes += u.bytes; reqs += u.reqs; }
