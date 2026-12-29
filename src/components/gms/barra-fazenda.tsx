import { corFazenda, corTextoFazenda, siglaDentro } from "@/lib/cores-fazenda";

/** Andamento de uma fazenda: a cor é a dela e a sigla vai dentro da parte pintada (ou logo depois, quando ainda é pouco). */
export function BarraFazenda({ fazenda, pct, alt = 18, letra = 11, minimo = 12 }: { fazenda: string; pct: number | null; alt?: number; letra?: number; minimo?: number }) {
  const v = Math.max(0, Math.min(100, pct ?? 0)), dentro = siglaDentro(v, minimo);
  return (
    <div className="relative overflow-hidden" style={{ height: alt, borderRadius: alt / 4, background: "#D9D4C7" }}>
      <div className="absolute inset-y-0 left-0" style={{ width: `${v > 0 ? Math.max(1, v) : 0}%`, background: corFazenda(fazenda) }} />
      <b className="absolute inset-y-0 whitespace-nowrap" style={{ lineHeight: `${alt}px`, fontSize: letra, ...(dentro ? { left: 0, width: `${v}%`, textAlign: "center" as const, color: corTextoFazenda(fazenda) } : { left: `${Math.max(1, v)}%`, paddingLeft: letra / 2, color: "#3E5923" }) }}>{fazenda}</b>
    </div>
  );
}
