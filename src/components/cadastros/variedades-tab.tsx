import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listCulturasRows, listVariedadesRows, salvarVariedade } from "@/lib/cadastros";

export function VariedadesTab() {
  const qc = useQueryClient();
  const [cultura, setCultura] = useState("");
  const [nome, setNome] = useState("");
  const [ciclo, setCiclo] = useState("");
  const [emerg, setEmerg] = useState("");
  const [filtro, setFiltro] = useState("");
  const [busca, setBusca] = useState("");
  const cult = useQuery({ queryKey: ["culturas-rows"], queryFn: listCulturasRows });
  const q = useQuery({ queryKey: ["variedades-rows"], queryFn: listVariedadesRows });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["variedades-rows"] });
    void qc.invalidateQueries({ queryKey: ["variedades"] });
  };
  const novo = useMutation({
    mutationFn: () => salvarVariedade("", nome, cultura, ciclo ? Number(ciclo) : null, emerg ? Number(emerg) : null, true),
    onSuccess: () => { setNome(""); setCiclo(""); setEmerg(""); refresh(); },
  });
  const alterna = useMutation({
    mutationFn: (v: { id: string; nome: string; cultura: string; ativo: boolean }) => salvarVariedade(v.id, v.nome, v.cultura, null, null, v.ativo),
    onSuccess: refresh,
  });
  const nomeCult = new Map((cult.data ?? []).map((c) => [c.codigo, c.nome]));
  const lista = (q.data ?? []).filter((v) => (!filtro || v.cultura === filtro) && (!busca || v.nome.toLowerCase().includes(busca.toLowerCase())));
  const ok = !!cultura && !!nome.trim();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border p-4 text-sm">
        <b className="w-full">Nova variedade</b>
        <label className="flex flex-col">Cultura
          <select value={cultura} onChange={(e) => setCultura(e.target.value)} className="rounded border px-2 py-1">
            <option value="">Selecione…</option>
            {(cult.data ?? []).map((c) => <option key={c.codigo} value={c.codigo}>{c.nome}</option>)}
          </select>
        </label>
        <label className="flex flex-col">Variedade / híbrido<input value={nome} onChange={(e) => setNome(e.target.value)} className="w-56 rounded border px-2 py-1" /></label>
        <label className="flex flex-col">Ciclo (dias)<input inputMode="numeric" value={ciclo} onChange={(e) => setCiclo(e.target.value)} className="w-24 rounded border px-2 py-1" /></label>
        <label className="flex flex-col">Emergência (dias)<input inputMode="numeric" value={emerg} onChange={(e) => setEmerg(e.target.value)} className="w-24 rounded border px-2 py-1" /></label>
        <button disabled={!ok || novo.isPending} onClick={() => novo.mutate()} className="rounded px-3 py-2" style={{ background: "#3E5923", color: "#F1F0E7", opacity: ok ? 1 : 0.5 }}>Adicionar variedade</button>
      </div>
      {novo.error && <p className="text-red-600">Erro ao salvar: {(novo.error as Error).message}</p>}
      {alterna.error && <p className="text-red-600">Erro ao salvar: {(alterna.error as Error).message}</p>}
      <div className="flex flex-wrap gap-3 text-sm">
        <input placeholder="Buscar variedade" value={busca} onChange={(e) => setBusca(e.target.value)} className="rounded border px-2 py-1" />
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)} className="rounded border px-2 py-1">
          <option value="">Todas as culturas</option>
          {(cult.data ?? []).map((c) => <option key={c.codigo} value={c.codigo}>{c.nome}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Variedade", "Cultura", "Situação", ""].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {lista.map((v) => (
              <tr key={v.id} className="border-t">
                <td className="px-2 py-1">{v.nome}</td>
                <td className="px-2 py-1">{nomeCult.get(v.cultura) ?? v.cultura}</td>
                <td className="px-2 py-1">{v.ativo ? "Ativa" : "Inativa"}</td>
                <td className="px-2 py-1"><button disabled={alterna.isPending} onClick={() => alterna.mutate({ id: v.id, nome: v.nome, cultura: v.cultura, ativo: !v.ativo })} className="rounded border px-2 py-0.5 text-xs">{v.ativo ? "Inativar" : "Ativar"}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
