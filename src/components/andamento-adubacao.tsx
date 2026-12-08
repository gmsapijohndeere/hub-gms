import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CSS_ADUBACAO, htmlAdubacao, listAdubacao, listGeoTalhoes, listProdutosJd, salvarDepara } from "@/lib/adubacao";
import { listProdutosRows, salvarProduto } from "@/lib/cadastros";
import { imprimirHtml } from "@/lib/relatorio-html";

const fmt = (v: number, d = 1) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const dm = (d: string) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "—");

/** Aba "Adubação sólida": planejado × realizado de um produto (ex.: KCL no R1), por talhão, com mapa de status por fazenda. */
export function AndamentoAdubacao({ safra }: { safra: string }) {
  const qc = useQueryClient();
  const [produtoId, setProdutoId] = useState<number | null>(null);
  const [mostrarNomes, setMostrarNomes] = useState(false);
  const [novoNome, setNovoNome] = useState("");

  const prods = useQuery({ queryKey: ["produtos-cad"], queryFn: listProdutosRows });
  const solidos = useMemo(() => (prods.data ?? []).filter((p) => p.tipo === "SOLIDO" && p.ativo), [prods.data]);
  useEffect(() => { if (produtoId == null && solidos.length) setProdutoId(Number(solidos[0]!.id)); }, [solidos, produtoId]);
  const produto = solidos.find((p) => Number(p.id) === produtoId);

  const dados = useQuery({ queryKey: ["adubacao", safra, produtoId], queryFn: () => listAdubacao(safra, produtoId!), enabled: produtoId != null });
  const geo = useQuery({ queryKey: ["geo-talhoes"], queryFn: listGeoTalhoes, staleTime: 3600_000 });
  const nomes = useQuery({ queryKey: ["produtos-jd"], queryFn: listProdutosJd, enabled: mostrarNomes });

  const dep = useMutation({
    mutationFn: (v: { nomeJd: string; id: number | null }) => salvarDepara(v.nomeJd, v.id),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["produtos-jd"] }); void qc.invalidateQueries({ queryKey: ["adubacao"] }); },
  });
  const criar = useMutation({
    mutationFn: () => salvarProduto("", novoNome, "SOLIDO", true),
    onSuccess: () => { setNovoNome(""); void qc.invalidateQueries({ queryKey: ["produtos-cad"] }); },
  });

  const planejados = (dados.data ?? []).filter((r) => r.planejado).length;
  const html = useMemo(() => (produto && dados.data && geo.data ? htmlAdubacao(produto.nome, safra, dados.data, geo.data) : ""), [produto, dados.data, geo.data, safra]);

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-end gap-3 text-sm">
        <label>Produto (padrão){" "}
          <select value={produtoId ?? ""} onChange={(e) => setProdutoId(Number(e.target.value))} className="ml-1 rounded border px-2 py-1">
            {solidos.length === 0 && <option value="">Nenhum produto sólido cadastrado</option>}
            {solidos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
        <button onClick={() => setMostrarNomes((v) => !v)} className="rounded border px-3 py-1">{mostrarNomes ? "Ocultar" : "Associar nomes das máquinas"}</button>
        <button disabled={!html} onClick={() => imprimirHtml(`<div class="adb">${html}</div>`, `Relatório de Adubação — ${produto?.nome ?? ""}`, CSS_ADUBACAO)}
          className="rounded px-3 py-1.5" style={{ background: "#3E5923", color: "#F1F0E7", opacity: html ? 1 : 0.5 }}>Gerar PDF</button>
        <div className="ml-auto flex items-center gap-2">
          <input value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder="Novo produto sólido (ex.: KCL R1)" className="rounded border px-2 py-1" />
          <button disabled={!novoNome.trim() || criar.isPending} onClick={() => criar.mutate()} className="rounded border px-3 py-1">Criar</button>
        </div>
      </div>
      {criar.error && <p className="text-sm text-red-600">Erro: {(criar.error as Error).message}</p>}

      {mostrarNomes && (
        <div className="no-print rounded-lg border p-3">
          <p className="mb-2 text-sm text-muted-foreground">
            Cada nome abaixo foi digitado no monitor da máquina. Associe ao produto padrão para que a área trabalhada seja contada no relatório
            (a janela de datas do planejamento separa, por exemplo, o KCL do pré-plantio do KCL do R1). Dados da máquina nunca são alterados.
          </p>
          {nomes.isLoading && <p className="text-sm">Carregando…</p>}
          {dep.error && <p className="text-sm text-red-600">Erro ao salvar: {(dep.error as Error).message}</p>}
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-sm">
              <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Nome na máquina", "ha", "Talhões", "Período", "Produto padrão"].map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
              <tbody>
                {(nomes.data ?? []).map((n) => (
                  <tr key={n.nomeJd} className="border-t">
                    <td className="px-2 py-1 font-medium">{n.nomeJd}</td>
                    <td className="px-2 py-1">{fmt(n.ha, 0)}</td>
                    <td className="px-2 py-1">{n.talhoes}</td>
                    <td className="px-2 py-1">{dm(n.primeiroDia)}–{dm(n.ultimoDia)}</td>
                    <td className="px-2 py-1">
                      <select value={n.produtoId ?? ""} disabled={dep.isPending} onChange={(e) => dep.mutate({ nomeJd: n.nomeJd, id: e.target.value ? Number(e.target.value) : null })} className="rounded border px-2 py-0.5">
                        <option value="">— não associado —</option>
                        {solidos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(dados.isLoading || geo.isLoading) && <p>Carregando…</p>}
      {(dados.error || geo.error) && <p className="text-red-600">Erro: {((dados.error ?? geo.error) as Error).message}</p>}
      {produto && dados.data && planejados === 0 && (
        <div className="rounded-lg border p-4 text-sm" style={{ background: "#F7F4E6" }}>
          Nenhum planejamento de <b>{produto.nome}</b> na safra {safra}. Cadastre em <b>Planejamento</b> (Aplicação · sólido, com produto, dose e janela de datas) e associe os nomes das máquinas ao produto.
        </div>
      )}
      {html && planejados > 0 && (
        <div className="overflow-auto rounded-lg border p-3" style={{ background: "#E7E5DA" }}>
          <style>{CSS_ADUBACAO.replace(/@page[^}]*}/, "")}</style>
          <div className="adb" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      )}
    </div>
  );
}
