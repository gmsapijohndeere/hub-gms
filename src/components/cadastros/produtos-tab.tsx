import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listProdutosRows, salvarProduto, TIPOS_PRODUTO } from "@/lib/cadastros";
import { listProdutosJd, salvarDepara } from "@/lib/adubacao";
import { useAuth } from "@/hooks/use-auth";

/** Nomes que são só lote/código (ex.: 3118, SS3240, SF2714) — escondidos por padrão no de-para. */
const ehCodigo = (t: string) => /^[0-9.\-/ ]+(~[0-9]+)?$/.test(t.trim()) || /^(SS|SF|OS|SV)[ /-]?[0-9]+/i.test(t.trim()) || t.trim() === "---";

export function ProdutosTab() {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState("SOLIDO");
  const [busca, setBusca] = useState("");
  const [painel, setPainel] = useState(false);
  const [verCodigos, setVerCodigos] = useState(false);
  const [soSem, setSoSem] = useState(false);
  const [buscaNome, setBuscaNome] = useState("");
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const q = useQuery({ queryKey: ["produtos-rows"], queryFn: listProdutosRows });
  const nomes = useQuery({ queryKey: ["produtos-jd"], queryFn: listProdutosJd });
  const dep = useMutation({
    mutationFn: (v: { nomeJd: string; id: number | null }) => salvarDepara(v.nomeJd, v.id),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["produtos-jd"] }); void qc.invalidateQueries({ queryKey: ["adubacao"] }); void qc.invalidateQueries({ queryKey: ["pendencias"] }); },
  });
  const todos = nomes.data ?? [];
  const codigos = todos.filter((n) => ehCodigo(n.nomeJd) && n.produtoId == null);
  const semProduto = todos.filter((n) => n.produtoId == null && !ehCodigo(n.nomeJd)).length;
  const porProduto = new Map<number, number>();
  for (const n of todos) if (n.produtoId != null) porProduto.set(n.produtoId, (porProduto.get(n.produtoId) ?? 0) + 1);
  const nomesVis = todos.filter((n) => (verCodigos || !(ehCodigo(n.nomeJd) && n.produtoId == null)) && (!soSem || n.produtoId == null) && (!buscaNome || n.nomeJd.toLowerCase().includes(buscaNome.toLowerCase())));
  const opcoes = (q.data ?? []).filter((p) => p.ativo);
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
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <input placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} className="rounded border px-2 py-1" />
        <button onClick={() => setPainel(!painel)} className="rounded border px-3 py-1" style={painel ? { background: "#3E5923", color: "#F1F0E7" } : {}}>
          Nomes da máquina (de-para){semProduto > 0 ? ` — ${semProduto} sem produto` : ""}
        </button>
      </div>
      {painel && (
        <div className="rounded-lg border p-3 text-sm">
          <p className="mb-2 text-muted-foreground">
            O monitor da máquina grava o produto como o operador digitou (ex.: <i>KCL~17</i>, <i>Micron</i>, <i>Raspa monte</i>). Associe cada nome ao produto padrão para que adubação e relatórios somem tudo no mesmo produto.
            Os dados da máquina nunca são alterados. Lista dos nomes usados em adubação/aplicação de sólidos, do maior para o menor em hectares.
          </p>
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <input placeholder="Buscar nome" value={buscaNome} onChange={(e) => setBuscaNome(e.target.value)} className="rounded border px-2 py-1" />
            <label className="flex items-center gap-1"><input type="checkbox" checked={soSem} onChange={(e) => setSoSem(e.target.checked)} /> Só sem produto</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={verCodigos} onChange={(e) => setVerCodigos(e.target.checked)} /> Mostrar códigos de lote ({codigos.length})</label>
          </div>
          {nomes.isLoading && <p>Carregando…</p>}
          {nomes.error && <p className="text-red-600">Erro: {(nomes.error as Error).message}</p>}
          {dep.error && <p className="text-red-600">Erro ao salvar: {(dep.error as Error).message}</p>}
          <div className="max-h-96 overflow-auto">
            <table className="w-full">
              <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Nome na máquina", "ha", "Talhões", "Produto padrão"].map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
              <tbody>
                {nomesVis.map((n) => (
                  <tr key={n.nomeJd} className="border-t">
                    <td className="px-2 py-1 font-medium">{n.nomeJd}</td>
                    <td className="px-2 py-1">{n.ha.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</td>
                    <td className="px-2 py-1">{n.talhoes}</td>
                    <td className="px-2 py-1">
                      <select value={n.produtoId ?? ""} disabled={!podeEditar || dep.isPending} onChange={(e) => dep.mutate({ nomeJd: n.nomeJd, id: e.target.value ? Number(e.target.value) : null })} className="max-w-56 rounded border px-2 py-0.5">
                        <option value="">— sem produto —</option>
                        {opcoes.concat((q.data ?? []).filter((p) => !p.ativo && Number(p.id) === n.produtoId)).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
                {nomesVis.length === 0 && !nomes.isLoading && <tr><td colSpan={4} className="px-2 py-3 text-muted-foreground">Nenhum nome para mostrar.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Produto", "Tipo", "Nomes da máquina", "Situação", ""].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} className="border-t">
                <td className="px-2 py-1">{p.nome}</td>
                <td className="px-2 py-1">{TIPOS_PRODUTO[p.tipo] ?? p.tipo}</td>
                <td className="px-2 py-1 text-muted-foreground">{porProduto.get(Number(p.id)) ? `${porProduto.get(Number(p.id))} nome(s)` : "—"}</td>
                <td className="px-2 py-1">{p.ativo ? "Ativo" : "Inativo"}</td>
                <td className="px-2 py-1"><button disabled={alterna.isPending} onClick={() => alterna.mutate({ id: p.id, nome: p.nome, tipo: p.tipo, ativo: !p.ativo })} className="rounded border px-2 py-0.5 text-xs">{p.ativo ? "Inativar" : "Ativar"}</button></td>
              </tr>
            ))}
            {lista.length === 0 && <tr><td colSpan={5} className="px-2 py-3 text-muted-foreground">Nenhum produto cadastrado ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
