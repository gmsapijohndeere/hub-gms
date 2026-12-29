import { dataHoje, nomeArquivoPdf } from "@/lib/brand";
import { EscolhaPaginas, usePaginas } from "@/components/escolha-paginas";
import { PreviaPaginas } from "@/components/previa-paginas";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CSS_ADUBACAO, paginasAdubacao, listAdubacao, listGeoTalhoes, listProdutosJd, salvarDepara } from "@/lib/adubacao";
import { listProdutosRows, salvarProduto } from "@/lib/cadastros";
import { imprimirHtml } from "@/lib/relatorio-html";
import { Link } from "@tanstack/react-router";
import { FormLancamento } from "@/components/ajustes/form-lancamento";
import { lancamentoVazio, type LancamentoForm } from "@/lib/ajustes";
import { useAuth } from "@/hooks/use-auth";

const fmt = (v: number, d = 1) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const dm = (d: string) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "—");

/** Aba "Adubação sólida": planejado × realizado de um produto (ex.: KCL no R1), por talhão, com mapa de status por fazenda. */
export function AndamentoAdubacao({ safra }: { safra: string }) {
  const qc = useQueryClient();
  const [produtoId, setProdutoId] = useState<number | null>(null);
  const [mostrarNomes, setMostrarNomes] = useState(false);
  const [novoNome, setNovoNome] = useState("");
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const [lanc, setLanc] = useState<LancamentoForm | null>(null);
  const [fazFiltro, setFazFiltro] = useState("");
  const [soPend, setSoPend] = useState(true);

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
  const linhas = useMemo(() => (dados.data ?? []).filter((r) => r.planejado && (!fazFiltro || r.fazenda === fazFiltro) && (!soPend || r.situacao !== "CONCLUIDO")), [dados.data, fazFiltro, soPend]);
  const fazendas = useMemo(() => [...new Set((dados.data ?? []).filter((r) => r.planejado).map((r) => r.fazenda))].sort(), [dados.data]);
  const COR: Record<string, string> = { CONCLUIDO: "#5DB534", EM_ANDAMENTO: "#EA7F31", PENDENTE: "#7F7F7F" };
  const NOME: Record<string, string> = { CONCLUIDO: "Concluído", EM_ANDAMENTO: "Em andamento", PENDENTE: "Pendente" };
  const paginas = useMemo(() => (produto && dados.data && geo.data ? paginasAdubacao(produto.nome, safra, dados.data, geo.data) : []), [produto, dados.data, geo.data, safra]);
  const escolha = usePaginas("adubacao", paginas), html = escolha.visiveis.map((p) => p.html).join("");
  const gerarPdf = () => imprimirHtml(`<div class="adb">${html}</div>`, nomeArquivoPdf("Relatório de Adubação", produto?.nome, `Safra ${safra}`, dataHoje()), CSS_ADUBACAO);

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
        <EscolhaPaginas escolha={escolha} gerarPdf={gerarPdf} />
        <button disabled={!html} onClick={gerarPdf}
          className="rounded px-3 py-1.5" style={{ background: "#3E5923", color: "#F1F0E7", opacity: html ? 1 : 0.5 }}>Exportar PDF</button>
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
        <PreviaPaginas css={CSS_ADUBACAO} html={html} />
      )}

      {podeEditar && planejados > 0 && (
        <div className="no-print space-y-2 rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <b style={{ color: "#3E5923" }}>Lançar aplicação manual</b>
            <select value={fazFiltro} onChange={(e) => setFazFiltro(e.target.value)} className="rounded border px-2 py-1">
              <option value="">Todas as fazendas</option>
              {fazendas.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <label className="flex items-center gap-1"><input type="checkbox" checked={soPend} onChange={(e) => setSoPend(e.target.checked)} /> Ocultar concluídos</label>
            <span className="text-xs text-muted-foreground">Para o que foi aplicado e a máquina não enviou. Quando o dado dela chegar, ele entra no lugar do lançamento.</span>
          </div>
          <div className="max-h-96 overflow-auto">
            <table className="w-full">
              <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Faz.", "Talhão", "Meta ha", "Realizado ha", "%", "Situação", ""].map((h) => <th key={h} className={`px-2 py-1 text-left ${h === "Faz." || h === "%" || h === "Situação" ? "hidden sm:table-cell" : ""}`}>{h}</th>)}</tr></thead>
              <tbody>
                {linhas.map((r) => (
                  <tr key={`${r.fazenda}-${r.talhao}`} className="border-t">
                    <td className="hidden px-2 py-1 sm:table-cell">{r.fazenda}</td>
                    <td className="px-2 py-1">{r.talhao}</td>
                    <td className="px-2 py-1">{fmt(r.meta)}</td>
                    <td className="px-2 py-1">{fmt(r.realizado)}{(r.manualHa ?? 0) > 0 && <span title={`${fmt(r.manualHa ?? 0)} ha lançados à mão`} className="ml-1 rounded px-1 text-[10px] font-semibold" style={{ background: "#E1B75A", color: "#251C10" }}>manual</span>}</td>
                    <td className="hidden px-2 py-1 sm:table-cell">{r.pct == null ? "—" : fmt(r.pct)}</td>
                    <td className="hidden px-2 py-1 font-medium sm:table-cell" style={{ color: COR[r.situacao] }}>{NOME[r.situacao] ?? r.situacao}</td>
                    <td className="px-2 py-1">
                      <div className="flex justify-end gap-2">
                        {podeEditar && (r.manualHa ?? 0) > 0 && <Link to="/andamento" search={{ aba: "ajustes", talhao: r.talhao }} className="inline-flex min-h-10 items-center rounded border px-2.5 text-xs hover:bg-muted md:min-h-7">Ver lançamento</Link>}
                        {podeEditar && <button onClick={() => setLanc(lancamentoVazio({ fazenda: r.fazenda, talhao: r.talhao, atividade: "FERTILIZANTE", produtoId: produtoId == null ? "" : String(produtoId) }))} className="min-h-10 rounded border px-2.5 text-xs hover:bg-muted md:min-h-7">Lançar</button>}
                      </div>
                    </td>
                  </tr>
                ))}
                {linhas.length === 0 && <tr><td colSpan={7} className="px-2 py-2 text-muted-foreground">Nenhum talhão neste filtro.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <FormLancamento inicial={lanc} onFechar={() => setLanc(null)} />
    </div>
  );
}
