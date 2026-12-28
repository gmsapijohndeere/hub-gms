/** Preferências guardadas no aparelho. O VAR já se chamou de outro jeito: quem tinha algo guardado com a chave antiga não perde. */
const ANTIGA = "hub-gms:", NOVA = "var-gms:";
export function lerGuardado(chave: string): string | null {
  const v = localStorage.getItem(chave);
  if (v != null || !chave.startsWith(NOVA)) return v;
  const velha = ANTIGA + chave.slice(NOVA.length), a = localStorage.getItem(velha);
  if (a != null) { localStorage.setItem(chave, a); localStorage.removeItem(velha); }
  return a;
}
