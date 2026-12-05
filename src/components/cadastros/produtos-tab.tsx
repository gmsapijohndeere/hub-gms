import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listProdutosRows, salvarProduto, TIPOS_PRODUTO } from "@/lib/cadastros";

export function ProdutosTab() {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState("SOLIDO");
  const [busca, setBusca] = useState("");
  const q = useQuery({ queryKey: ["produtos-rows"], queryFn: listProdutosRows });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["produtos-rows"] });
    void qc.invalidateQueries({ queryKey: ["produtos"] });
  };
  const novo = useMutation({ mutationFn: () => salvarProduto("", nome, tipo, true), onSuccess: () => { setNome(""); refresh(); } });
  const alterna = useMutation({ mutationFn: (p: { id: string; nome: string; tipo: string; ativo: boolean }) => salvarProduto(p.id, p.nome, p.tipo, p.ativo), onSuccess: refresh });
  const lista = (q.data ?? []).filter((p) => !busca || p.nome.toLowerCase().includes(busca.toLowerCase()));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border p-4 text-sm">
        <b className="w-full">Novo produto</b>
        <label className="flex flex-col">Nome do produto<input value={nome} onChange={(e) => setNome(e.target.value)} className="w-64 rounded border px-2 py-1" /></label>
        <label className="flex flex-col">Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="rounded border px-2 py-1">
            {Object.entries(TIPOS_PRODUTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <button disabled={!nome.trim() || novo.isPending} onClick={() => novo.mutate()} className="rounded px-3 py-2" style={{ background: "#3E5923", color: "#F1F0E7", opacity: nome.trim() ? 1 : 0.5 }}>Adicionar produto</button>
      </div>
      {novo.error && <p className="text-red-600">Erro ao salvar: {(novo.error as Error).message}</p>}
      {alterna.error && <p className="text-red-600">Erro ao salvar: {(alterna.error as Error).message}</p>}
      <input placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} className="rounded border px-2 py-1 text-sm" />
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Produto", "Tipo", "Situação", ""].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} className="border-t">
                <td className="px-2 py-1">{p.nome}</td>
                <td className="px-2 py-1">{TIPOS_PRODUTO[p.tipo] ?? p.tipo}</td>
                <td className="px-2 py-1">{p.ativo ? "Ativo" : "Inativo"}</td>
                <td className="px-2 py-1"><button disabled={alterna.isPending} onClick={() => alterna.mutate({ id: p.id, nome: p.nome, tipo: p.tipo, ativo: !p.ativo })} className="rounded border px-2 py-0.5 text-xs">{p.ativo ? "Inativar" : "Ativar"}</button></td>
              </tr>
            ))}
            {lista.length === 0 && <tr><td colSpan={4} className="px-2 py-3 text-muted-foreground">Nenhum produto cadastrado ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
