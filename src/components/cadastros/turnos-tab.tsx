import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { hh, listTurnoCfg, salvarTurnoCfg, type TurnoCfg } from "@/lib/turnos";
import { CULTURAS_PLANTIO } from "@/lib/plantio";
import { useAuth } from "@/hooks/use-auth";

const HORAS = Array.from({ length: 24 }, (_, i) => i);

export function TurnosTab() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const q = useQuery({ queryKey: ["turnos-cfg"], queryFn: listTurnoCfg, retry: false });
  const [edit, setEdit] = useState<Record<string, TurnoCfg>>({});
  const salva = useMutation({
    mutationFn: salvarTurnoCfg,
    onSuccess: (_d, v) => { setEdit((e) => { const n = { ...e }; delete n[`${v.cultura}|${v.atividade}`]; return n; }); void qc.invalidateQueries({ queryKey: ["turnos-cfg"] }); void qc.invalidateQueries({ queryKey: ["plantio-turnos"] }); },
  });
  const linhas = q.data ?? [];

  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted-foreground">
        Por padrão o plantio trabalha em <b>turno único</b> e os relatórios não dividem a área. Quando uma cultura precisar de <b>2 turnos</b> (ex.: plantio de algodão ou milho), ative aqui e defina os horários:
        o 1º turno vai do seu início até o início do 2º; o 2º vai até o início do 1º do dia seguinte e conta no dia em que começou. A divisão usa a hora em que a máquina trabalhou (horário de Cuiabá)
        e só existe para operações coletadas depois da instalação do SQL <b>turnos_v1</b>.
      </p>
      {q.error && <p className="text-red-600">Turnos indisponíveis: {(q.error as Error).message}. Rode o SQL <b>turnos_v1</b> no Supabase.</p>}
      {salva.error && <p className="text-red-600">Erro ao salvar: {(salva.error as Error).message}</p>}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Plantio de", "2 turnos", "1º turno", "Início", "2º turno", "Início", ""].map((h, i) => <th key={i} className="px-2 py-2 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {linhas.map((c) => {
              const k = `${c.cultura}|${c.atividade}`;
              const v = edit[k] ?? c;
              const sujo = !!edit[k];
              const set = (p: Partial<TurnoCfg>) => setEdit((e) => ({ ...e, [k]: { ...v, ...p } }));
              const invalido = v.t1Inicio >= v.t2Inicio;
              return (
                <tr key={k} className="border-t">
                  <td className="px-2 py-1 font-medium">{CULTURAS_PLANTIO[c.cultura] ?? c.cultura}</td>
                  <td className="px-2 py-1"><input type="checkbox" checked={v.doisTurnos} disabled={!podeEditar} onChange={(e) => set({ doisTurnos: e.target.checked })} /> {v.doisTurnos ? "Sim" : "Turno único"}</td>
                  <td className="px-2 py-1"><input value={v.t1Nome} disabled={!podeEditar || !v.doisTurnos} onChange={(e) => set({ t1Nome: e.target.value })} className="w-24 rounded border px-2 py-0.5 disabled:opacity-50" /></td>
                  <td className="px-2 py-1"><select value={v.t1Inicio} disabled={!podeEditar || !v.doisTurnos} onChange={(e) => set({ t1Inicio: Number(e.target.value) })} className="rounded border px-1 py-0.5 disabled:opacity-50">{HORAS.map((h) => <option key={h} value={h}>{hh(h)}</option>)}</select></td>
                  <td className="px-2 py-1"><input value={v.t2Nome} disabled={!podeEditar || !v.doisTurnos} onChange={(e) => set({ t2Nome: e.target.value })} className="w-24 rounded border px-2 py-0.5 disabled:opacity-50" /></td>
                  <td className="px-2 py-1"><select value={v.t2Inicio} disabled={!podeEditar || !v.doisTurnos} onChange={(e) => set({ t2Inicio: Number(e.target.value) })} className="rounded border px-1 py-0.5 disabled:opacity-50">{HORAS.slice(1).map((h) => <option key={h} value={h}>{hh(h)}</option>)}</select></td>
                  <td className="px-2 py-1">
                    {podeEditar && sujo && (
                      <span className="flex items-center gap-2">
                        <button disabled={salva.isPending || invalido} onClick={() => salva.mutate(v)} className="rounded px-2 py-0.5 text-xs" style={{ background: "#3E5923", color: "#F1F0E7", opacity: invalido ? 0.5 : 1 }}>Salvar</button>
                        {invalido && <span className="text-xs text-red-600">o 1º turno precisa começar antes do 2º</span>}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {linhas.length === 0 && !q.isLoading && !q.error && <tr><td colSpan={7} className="px-2 py-3 text-muted-foreground">Nenhuma configuração.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
