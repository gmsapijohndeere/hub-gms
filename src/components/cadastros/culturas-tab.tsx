import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listCulturasRows, salvarCultura } from "@/lib/cadastros";

export function CulturasTab() {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [codigo, setCodigo] = useState("");
  const [dias, setDias] = useState("");
  const q = useQuery({ queryKey: ["culturas-rows"], queryFn: listCulturasRows });
  const m = useMutation({
    mutationFn: () => salvarCultura(codigo, nome, dias ? Number(dias) : null),
    onSuccess: () => {
      setNome(""); setCodigo(""); setDias("");
      void qc.invalidateQueries({ queryKey: ["culturas-rows"] });
      void qc.invalidateQueries({ queryKey: ["culturas"] });
    },
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border p-4 text-sm">
        <b className="w-full">Nova cultura</b>
        <label className="flex flex-col">Nome<input value={nome} onChange={(e) => setNome(e.target.value)} className="w-56 rounded border px-2 py-1" /></label>
        <label className="flex flex-col">Código (opcional)<input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="gerado do nome" className="w-40 rounded border px-2 py-1" /></label>
        <label className="flex flex-col">Dias até emergência<input inputMode="numeric" value={dias} onChange={(e) => setDias(e.target.value)} className="w-28 rounded border px-2 py-1" /></label>
        <button disabled={!nome.trim() || m.isPending} onClick={() => m.mutate()} className="rounded px-3 py-2" style={{ background: "#3E5923", color: "#F1F0E7", opacity: nome.trim() ? 1 : 0.5 }}>Adicionar cultura</button>
      </div>
      {m.error && <p className="text-red-600">Erro ao salvar: {(m.error as Error).message}</p>}
      {q.error && <p className="text-red-600">Erro: {(q.error as Error).message}</p>}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr><th className="px-2 py-2 text-left">Cultura</th><th className="px-2 py-2 text-left">Código</th></tr></thead>
          <tbody>{(q.data ?? []).map((c) => <tr key={c.codigo} className="border-t"><td className="px-2 py-1">{c.nome}</td><td className="px-2 py-1 text-xs">{c.codigo}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
