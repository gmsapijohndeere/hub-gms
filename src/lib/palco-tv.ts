/** Encaixe do painel TV (desenhado em 1920 × 1080) na tela. */
export interface Palco { larg: number; alt: number; escala: number; coluna: number; girar: boolean; celular: boolean }

/** Largura reservada para os botões ao lado do painel no celular. */
const COLUNA = 56;

/** No celular em pé o painel sai deitado: quem está com a rotação travada só vira o aparelho. */
export function medirPalco(w: number, h: number): Palco {
  const celular = Math.min(w, h) < 600;
  const girar = celular && h > w;
  const larg = girar ? h : w, alt = girar ? w : h, coluna = celular ? COLUNA : 0;
  return { larg, alt, coluna, girar, celular, escala: Math.min((larg - coluna) / 1920, alt / 1080) };
}

/** Android: tela cheia e deitada ao abrir. O iPhone não permite isso a um site; lá o painel já abre girado. */
export async function deitarCelular(): Promise<void> {
  if (Math.min(window.innerWidth, window.innerHeight) >= 600) return;
  try {
    await document.documentElement.requestFullscreen?.();
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape");
  } catch { /* sem suporte: segue girado */ }
}
