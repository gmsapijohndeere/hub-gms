import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cadastrarOperadorDoJd, importarOperadores, listOperadores, listOperadoresJd, salvarOperador, salvarOperadorDepara, sugerirOperador } from "@/lib/operadores";
import { useAuth } from "@/hooks/use-auth";

const dmy = (d: string) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
const nf = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });

export function OperadoresTab() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const [nome, setNome] = useState("");
  const [busca, setBusca] = useState("");
  const [painel, setPainel] = useState(true);
  const [soSem, setSoSem] = useState(false);
  const [buscaNome, setBuscaNome] = useState("");
  const [edit, setEdit] = useState<{ id: number; nome: string } | null>(null);
  const ops = useQuery({ queryKey: ["operadores-rows"], queryFn: listOperadores });
  const nomes = useQuery({ queryKey: ["operadores-jd"], queryFn: listOperadoresJd });
  const refresh = () => void qc.invalidateQueries();
  const novo = useMutation({ mutationFn: () => salvarOperador(null, nome, true), onSuccess: () => { setNome(""); refresh(); } });
  const salva = useMutation({ mutationFn: (v: { id: number; nome: string; ativo: boolean }) => salvarOperador(v.id, v.nome, v.ativo), onSuccess: () => { setEdit(null); refresh(); } });
  const dep = useMutation({ mutationFn: (v: { nomeJd: string; id: number | null }) => salvarOperadorDepara(v.nomeJd, v.id), onSuccess: refresh });
  const cad = useMutation({ mutationFn: (nomeJd: string) => cadastrarOperadorDoJd(nomeJd), onSuccess: refresh });
  const imp = useMutation({ mutationFn: importarOperadores, onSuccess: refresh });

  const lista = ops.data ?? [];
  const todos = nomes.data ?? [];
  const semOperador = todos.filter((n) => n.operadorId == null).length;
  const nomesVis = todos.filter((n) => (!soSem || n.operadorId == null) && (!buscaNome || n.nomeJd.toLowerCase().includes(buscaNome.toLowerCase())));
  const vis = lista.filter((o) => !busca || o.nome.toLowerCase().includes(busca.toLowerCase()));
  const erro = [novo, salva, dep, cad, imp].map((m) => m.error as Error | null).find(Boolean);

  return (
    <div className="space-y-4">
      {podeEditar && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border p-4 text-sm">
          <b className="w-full">Novo operador</b>
          <label className="flex flex-col">Nome padrão<input value={nome} onChange={(e) => setNome(e.target.value)} className="w-64 rounded border px-2 py-1" /></label>
          <button disabled={!nome.trim() || novo.isPending} onClick={() => novo.mutate()} className="rounded px-3 py-2" style={{ background: "#3E5923", color: "#F1F0E7", opacity: nome.trim() ? 1 : 0.5 }}>Adicionar operador</button>
          <button disabled={imp.isPending} onClick={() => imp.mutate()} className="rounded border px-3 py-2" title="Lê os nomes que vieram do Operations Center, junta as variações de maiúscula/acento/espaço e cadastra os nomes completos novos">
            {imp.isPending ? "Importando…" : "Importar do Operations Center"}
          </button>
          {imp.data && <span className="text-muted-foreground">{imp.data.cadastrados} cadastrado(s), {imp.data.associados} nome(s) associado(s).</span>}
        </div>
      )}
      {erro && <p className="text-sm text-red-600">Erro: {erro.message}</p>}
      {ops.error && <p className="text-sm text-red-600">Operadores indisponíveis: {(ops.error as Error).message}. Rode o SQL <b>operadores_v1</b> no Supabase.</p>}

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <input placeholder="Buscar operador" value={busca} onChange={(e) => setBusca(e.target.value)} className="rounded border px-2 py-1" />
        <button onClick={() => setPainel(!painel)} className="rounded border px-3 py-1" style={painel ? { background: "#3E5923", color: "#F1F0E7" } : {}}>
          Nomes do Operations Center (de-para){semOperador > 0 ? ` — ${semOperador} sem operador` : ""}
        </button>
      </div>

      {painel && (
        <div className="rounded-lg border p-3 text-sm">
          <p className="mb-2 text-muted-foreground">
            O monitor da máquina grava o operador como foi digitado (ex.: <i>CLEDER MORESCO</i>, <i>Cleder moresco</i>, <i>Cleder</i>). Associe cada nome ao operador padrão para que os relatórios somem tudo na mesma pessoa.
            Os dados da máquina nunca são alterados. Do maior para o menor em hectares.
          </p>
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <input placeholder="Buscar nome" value={buscaNome} onChange={(e) => setBuscaNome(e.target.value)} className="rounded border px-2 py-1" />
            <label className="flex items-center gap-1"><input type="checkbox" checked={soSem} onChange={(e) => setSoSem(e.target.checked)} /> Só sem operador</label>
          </div>
          {nomes.isLoading && <p>Carregando…</p>}
          {nomes.error && <p className="text-red-600">Erro: {(nomes.error as Error).message}</p>}
          <div className="max-h-96 overflow-auto">
            <table className="w-full">
              <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Nome no Operations Center", "ha", "Dias", "Último dia", "Operador padrão"].map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
              <tbody>
                {nomesVis.map((n) => {
                  const sug = n.operadorId == null ? sugerirOperador(n.nomeJd, lista) : null;
                  return (
                    <tr key={n.nomeJd} className="border-t">
                      <td className="whitespace-pre px-2 py-1 font-medium">{n.nomeJd.trim() || "—"}</td>
                      <td className="px-2 py-1">{nf(n.ha)}</td>
                      <td className="px-2 py-1">{n.dias}</td>
                      <td className="px-2 py-1">{dmy(n.ultimoDia)}</td>
                      <td className="px-2 py-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <select value={n.operadorId ?? ""} disabled={!podeEditar || dep.isPending} onChange={(e) => dep.mutate({ nomeJd: n.nomeJd, id: e.target.value ? Number(e.target.value) : null })} className="max-w-56 rounded border px-2 py-0.5">
                            <option value="">— sem operador —</option>
                            {lista.filter((o) => o.ativo || o.id === n.operadorId).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
                          </select>
                          {podeEditar && sug && <button disabled={dep.isPending} onClick={() => dep.mutate({ nomeJd: n.nomeJd, id: sug.id })} className="rounded border px-2 py-0.5 text-xs" style={{ borderColor: "#A0C64B" }} title="Mesmo primeiro nome, único candidato">Sugestão: {sug.nome}</button>}
                          {podeEditar && n.operadorId == null && <button disabled={cad.isPending} onClick={() => cad.mutate(n.nomeJd)} className="rounded border px-2 py-0.5 text-xs">Cadastrar como novo</button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {nomesVis.length === 0 && !nomes.isLoading && <tr><td colSpan={5} className="px-2 py-3 text-muted-foreground">Nenhum nome para mostrar.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Operador", "Nomes no Operations Center", "ha", "Último dia", "Situação", ""].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {vis.map((o) => (
              <tr key={o.id} className="border-t">
                <td className="px-2 py-1">
                  {edit?.id === o.id ? (
                    <span className="flex items-center gap-1">
                      <input value={edit.nome} onChange={(e) => setEdit({ id: o.id, nome: e.target.value })} className="rounded border px-2 py-0.5" />
                      <button disabled={salva.isPending || !edit.nome.trim()} onClick={() => salva.mutate({ id: o.id, nome: edit.nome, ativo: o.ativo })} className="rounded px-2 py-0.5 text-xs" style={{ background: "#3E5923", color: "#F1F0E7" }}>Salvar</button>
                      <button onClick={() => setEdit(null)} className="rounded border px-2 py-0.5 text-xs">Cancelar</button>
                    </span>
                  ) : o.nome}
                </td>
                <td className="px-2 py-1 text-muted-foreground">{o.nomes} nome(s)</td>
                <td className="px-2 py-1">{nf(o.ha)}</td>
                <td className="px-2 py-1">{dmy(o.ultimoDia)}</td>
                <td className="px-2 py-1">{o.ativo ? "Ativo" : "Inativo"}</td>
                <td className="px-2 py-1">
                  {podeEditar && (
                    <span className="flex gap-1">
                      <button onClick={() => setEdit({ id: o.id, nome: o.nome })} className="rounded border px-2 py-0.5 text-xs">Renomear</button>
                      <button disabled={salva.isPending} onClick={() => salva.mutate({ id: o.id, nome: o.nome, ativo: !o.ativo })} className="rounded border px-2 py-0.5 text-xs">{o.ativo ? "Inativar" : "Ativar"}</button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {vis.length === 0 && !ops.isLoading && <tr><td colSpan={6} className="px-2 py-3 text-muted-foreground">Nenhum operador cadastrado ainda. Use “Importar do Operations Center”.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
