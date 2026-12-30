import { useState } from "react";
import { definirEscolhaPdf, escolhaPdf, modoDesenho, type EscolhaPdf } from "@/lib/pdf-modo";

const OPCOES: { v: EscolhaPdf; nome: string }[] = [{ v: "auto", nome: "Automático" }, { v: "rapido", nome: "Rápido" }, { v: "reserva", nome: "Antigo" }];

/** Como este aparelho gera os PDFs. O desenho rápido é o padrão onde já foi conferido; no iPhone fica em teste até alguém ligar aqui. */
export function PdfDoAparelho() {
  const [escolha, setEscolha] = useState<EscolhaPdf>(escolhaPdf);
  const mudar = (v: EscolhaPdf) => { definirEscolhaPdf(v); setEscolha(v); };
  return (
    <section className="rounded-xl border bg-card p-4">
      <h2 className="font-semibold">PDF neste aparelho</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        O jeito rápido de gerar PDF já vale no computador e no Android. No iPhone ele está em teste: escolha Rápido, gere um PDF e confira se saiu igual ao de sempre.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {OPCOES.map((o) => (
          <button key={o.v} type="button" aria-pressed={escolha === o.v} onClick={() => mudar(o.v)}
            className="min-h-10 rounded-md border px-4 text-sm font-medium" style={escolha === o.v ? { background: "#3E5923", color: "#F1F0E7", borderColor: "#3E5923" } : {}}>{o.nome}</button>
        ))}
        <span className="text-xs text-muted-foreground">Em uso agora: {modoDesenho() === "rapido" ? "rápido" : "antigo"}</span>
      </div>
    </section>
  );
}
