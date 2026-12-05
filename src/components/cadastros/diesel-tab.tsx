import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { listDiesel, salvarDiesel } from "@/lib/diesel";

const br = (iso: string) => iso.split("-").reverse().join("/");

export function DieselTab() {
  const qc = useQueryClient();
  const [data, setData] = useState(format(new Date(), "yyyy-MM-dd"));
  const [preco, setPreco] = useState("");
  const [obs, setObs] = useState("");
  const q = useQuery({ queryKey: ["diesel"], queryFn: listDiesel });
  const m = useMutation({
    mutationFn: () => salvarDiesel(data, Number(preco.replace(",", ".")), obs),
    onSuccess: () => {
      setPreco("");
      setObs("");
      void qc.invalidateQueries({ queryKey: ["diesel"] });
      void qc.invalidateQueries({ queryKey: ["rel-maquinas"] });
    },
  });
  const atual = q.data?.[0];
  const ok = Number(preco.replace(",", ".")) > 0 && !!data;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Preço do diesel usado nos relatórios de custo (R$/ha). Cada preço vale a partir da data de vigência até o próximo cadastro.
      </p>
      {atual && (
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">Preço mais recente · desde {br(atual.vigenciaIni)}</div>
          <div className="text-2xl font-bold" style={{ color: "#3E5923" }}>R$ {atual.preco.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} / litro</div>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3 rounded-lg border p-4 text-sm">
        <label className="flex flex-col">Vigência a partir de<input type="date" value={data} onChange={(e) => setData(e.target.value)} className="rounded border px-2 py-1" /></label>
        <label className="flex flex-col">Preço (R$/l)<input inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="7,30" className="w-28 rounded border px-2 py-1" /></label>
        <label className="flex flex-col">Observação<input value={obs} onChange={(e) => setObs(e.target.value)} className="w-64 rounded border px-2 py-1" /></label>
        <button disabled={!ok || m.isPending} onClick={() => m.mutate()} className="rounded px-3 py-2" style={{ background: "#3E5923", color: "#F1F0E7", opacity: ok ? 1 : 0.5 }}>
          Salvar preço
        </button>
      </div>
      {m.error && <p className="text-red-600">Erro ao salvar: {(m.error as Error).message}</p>}
      {q.error && <p className="text-red-600">Erro: {(q.error as Error).message}</p>}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}>
            <tr>{["Vigência", "R$/litro", "Observação", "Cadastrado por"].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr>
          </thead>
          <tbody>
            {(q.data ?? []).map((p) => (
              <tr key={p.vigenciaIni} className="border-t">
                <td className="px-2 py-1">{br(p.vigenciaIni)}</td>
                <td className="px-2 py-1">{p.preco.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</td>
                <td className="px-2 py-1">{p.observacao || "—"}</td>
                <td className="px-2 py-1 text-xs">{p.atualizadoPor || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
