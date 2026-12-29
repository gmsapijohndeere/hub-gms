import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { listNomesMaquina, salvarVariedade, salvarVariedadeCor, salvarVariedadeDepara } from "@/lib/cadastros";
import { corVariedade, type TalhaoPlantio } from "@/lib/plantio";

interface Usada { id: number; nome: string; cor: string | null; ha: number }
/** Variedades plantadas na safra, da maior área para a menor. */
export function variedadesUsadas(ts: TalhaoPlantio[]): Usada[] {
  const m = new Map<number, Usada>();
  for (const t of ts) for (const v of t.variedades) if (v.id != null) { const a = m.get(v.id) ?? { id: v.id, nome: v.nome, cor: v.cor, ha: 0 }; a.ha += v.ha; m.set(v.id, a); }
  return [...m.values()].sort((a, b) => b.ha - a.ha);
}

/** Cor, nome e junção de variedades, direto do relatório (plantio e colheita). O que muda aqui vale para todos os relatórios. */
export function VariedadesRelatorio({ cultura, nomeCultura, talhoes }: { cultura: string; nomeCultura: string; talhoes: TalhaoPlantio[] }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const usadas = variedadesUsadas(talhoes);
  const [juntar, setJuntar] = useState<{ de: Usada; para: number } | null>(null);
  const nomes = useQuery({ queryKey: ["nomes-maquina", cultura], queryFn: () => listNomesMaquina(cultura), enabled: podeEditar });
  const atualizar = () => { for (const k of ["plantio-talhoes", "plantio-poligonos", "nomes-maquina", "variedades-rows", "variedades"]) void qc.invalidateQueries({ queryKey: [k] }); };
  /** Nomes do monitor que hoje caem nessa variedade. */
  const doMonitor = (id: number) => (nomes.data ?? []).filter((n) => n.variedadeId === id).map((n) => n.nomeJd);

  const cor = useMutation({ mutationFn: (v: { id: number; cor: string }) => salvarVariedadeCor(String(v.id), v.cor), onSuccess: atualizar });
  const nome = useMutation({
    mutationFn: async (v: { id: number; nome: string }) => {
      // o monitor continua mandando o nome antigo: prende cada nome à variedade antes de trocar o nome dela
      for (const n of doMonitor(v.id)) await salvarVariedadeDepara(n, v.id);
      await salvarVariedade(String(v.id), v.nome, cultura, null, null, true);
    },
    onSuccess: atualizar,
  });
  const junta = useMutation({
    mutationFn: async (v: { de: number; para: number }) => { for (const n of doMonitor(v.de)) await salvarVariedadeDepara(n, v.para); },
    onSuccess: () => { setJuntar(null); atualizar(); },
  });
  const ocupado = nome.isPending || junta.isPending || cor.isPending;
  const erro = cor.error ?? nome.error ?? junta.error;
  const renomear = (v: Usada, el: HTMLInputElement) => {
    const n = el.value.trim();
    if (!n || n === v.nome) { el.value = v.nome; return; }
    if (usadas.some((u) => u.id !== v.id && u.nome.toLowerCase() === n.toLowerCase())) { el.value = v.nome; setJuntar({ de: v, para: usadas.find((u) => u.nome.toLowerCase() === n.toLowerCase())!.id }); return; }
    nome.mutate({ id: v.id, nome: n });
  };

  return (
    <div className="no-print rounded-lg border bg-card p-3 text-sm">
      <p className="mb-2 text-muted-foreground">Variedades de {nomeCultura.toLowerCase()} plantadas na safra. A mudança vale para todos os relatórios.</p>
      {erro && <p className="mb-2 text-red-600">Não foi salvo. Tente de novo.</p>}
      {nomes.error && <p className="mb-2 text-red-600">Não foi possível carregar os nomes do monitor. Por enquanto só dá para mudar a cor.</p>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {usadas.map((v) => (
          <div key={`${v.id}|${v.nome}|${v.cor}`} className="rounded border p-2">
            <div className="flex items-center gap-2">
              <input type="color" aria-label={`Cor de ${v.nome}`} defaultValue={corVariedade({ nome: v.nome, cor: v.cor, id: v.id })} disabled={!podeEditar} onBlur={(e) => { if (e.target.value.toUpperCase() !== corVariedade({ nome: v.nome, cor: v.cor, id: v.id }).toUpperCase()) cor.mutate({ id: v.id, cor: e.target.value.toUpperCase() }); }} className="h-10 w-12 shrink-0 cursor-pointer rounded border" />
              <div className="min-w-0 flex-1">
                <input aria-label={`Nome de ${v.nome}`} defaultValue={v.nome} disabled={!podeEditar || !nomes.data || ocupado} maxLength={60} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = v.nome; e.currentTarget.blur(); } }} onBlur={(e) => renomear(v, e.currentTarget)} className="w-full rounded border bg-transparent px-2 py-1 font-semibold" />
                <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{v.ha.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} ha{v.cor ? "" : " · cor automática"}</span>
                  {podeEditar && nomes.data && usadas.length > 1 && (
                    <select aria-label={`Juntar ${v.nome} com outra`} value="" disabled={ocupado} onChange={(e) => setJuntar({ de: v, para: Number(e.target.value) })} className="max-w-[130px] rounded border px-1 py-1">
                      <option value="">Juntar com…</option>
                      {usadas.filter((u) => u.id !== v.id).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                    </select>
                  )}
                </div>
              </div>
            </div>
            {juntar?.de.id === v.id && (
              <div className="mt-2 rounded border border-accent p-2">
                <p>Juntar <b>{v.nome}</b> em <b>{usadas.find((u) => u.id === juntar.para)?.nome}</b>? As áreas passam a somar em uma só.</p>
                <div className="mt-2 flex gap-2">
                  <button disabled={ocupado} onClick={() => junta.mutate({ de: v.id, para: juntar.para })} className="rounded px-3 py-1.5" style={{ background: "#3E5923", color: "#F1F0E7" }}>{junta.isPending ? "Juntando…" : "Juntar"}</button>
                  <button onClick={() => setJuntar(null)} className="rounded border px-3 py-1.5">Cancelar</button>
                </div>
              </div>
            )}
          </div>
        ))}
        {usadas.length === 0 && <p className="text-muted-foreground">Nenhuma variedade registrada no plantio desta safra.</p>}
      </div>
      {!podeEditar && <p className="mt-2 text-xs text-muted-foreground">Somente editores podem alterar.</p>}
    </div>
  );
}
