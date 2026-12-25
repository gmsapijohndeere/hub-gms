import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { addDays, format, startOfWeek, subWeeks } from "date-fns";
import { listRelatorioMaquinas } from "@/lib/relatorio";
import { listUtilizacao } from "@/lib/utilizacao";
import { listDiesel, precoNaData } from "@/lib/diesel";
import { imprimirHtml } from "@/lib/relatorio-html";
import { CSS_SEMANAL, htmlSemanal, montarMaquinas, nomeArquivoSemanal } from "@/lib/relatorio-semanal";
import { RelatorioOperacional } from "./relatorio-operacional";

const f2 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Relatório semanal: mesma fonte da aba "Utilização por estado" (API Machine Measurements da John Deere), layout do modelo aprovado, impressão sempre em paisagem. */
function RelatorioAplicacao() {
  const seg = startOfWeek(subWeeks(new Date(), 1), { weekStartsOn: 1 });
  const [ini, setIni] = useState(format(seg, "yyyy-MM-dd"));
  const [fim, setFim] = useState(format(addDays(seg, 6), "yyyy-MM-dd"));
  const [manual, setManual] = useState<number | null>(null);
  const dz = useQuery({ queryKey: ["diesel"], queryFn: listDiesel });
  const precoCad = precoNaData(dz.data ?? [], fim);
  const diesel = manual ?? precoCad ?? 0;
  const roster = useQuery({ queryKey: ["rel-maquinas", ini, fim], queryFn: () => listRelatorioMaquinas(ini, fim) });
  const util = useQuery({ queryKey: ["util-semanal", ini, fim], queryFn: () => listUtilizacao(ini, fim) });

  const html = useMemo(() => (roster.data && util.data ? htmlSemanal(montarMaquinas(roster.data, util.data, diesel), ini, fim, diesel) : ""), [roster.data, util.data, diesel, ini, fim]);

  // pré-visualização reduzida para caber na tela (a página tem 297 mm de largura)
  const [escala, setEscala] = useState(1);
  useEffect(() => {
    const ajusta = () => setEscala(Math.min(1, (window.innerWidth - 48) / 1123));
    ajusta();
    window.addEventListener("resize", ajusta);
    return () => window.removeEventListener("resize", ajusta);
  }, []);

  const nome = nomeArquivoSemanal(ini, fim);
  const carregando = roster.isLoading || util.isLoading;
  const erro = (roster.error ?? util.error) as Error | null;

  return (
    <div>
      <style>{CSS_SEMANAL.replace(/@page[^}]*}/, "").replace(/html, body \{[^}]*\}/, "") + ".sem .sp{margin-bottom:12px}"}</style>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <label>De <input className="rounded border px-1.5 py-0.5" type="date" value={ini} onChange={(e) => setIni(e.target.value)} /></label>
        <label>Até <input className="rounded border px-1.5 py-0.5" type="date" value={fim} onChange={(e) => setFim(e.target.value)} /></label>
        <label>Diesel R$/l (cadastro: {f2(precoCad ?? 0)}) <input className="w-20 rounded border px-1.5 py-0.5" type="number" step="0.01" value={diesel} onChange={(e) => setManual(Number(e.target.value) || 0)} /></label>
        {manual != null && <button className="text-xs underline" onClick={() => setManual(null)}>Usar preço do cadastro</button>}
        <button disabled={!html} className="rounded-md bg-[#3E5923] px-3 py-1.5 text-[#F1F0E7] disabled:opacity-50"
          onClick={() => imprimirHtml(html, nome, CSS_SEMANAL)}>Imprimir / salvar PDF</button>
      </div>
      <p className="mb-2 text-xs text-muted-foreground">Dados John Deere (mesma fonte de “Utilização por estado”). Área estimada = horas trabalhando × velocidade × 30,6 m. O arquivo sai em paisagem como “{nome}”.</p>
      {carregando && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {erro && <p className="text-sm text-destructive">Erro: {erro.message}</p>}
      {html && (
        <div className="overflow-auto rounded-md bg-[#d9d8cf] p-3">
          <div style={{ zoom: escala }} dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      )}
    </div>
  );
}

const OPERACOES = [
  { id: "APLICACAO", nome: "Pulverização e adubação" },
  { id: "PLANTIO", nome: "Plantio" },
  { id: "COLHEITA", nome: "Colheita" },
] as const;

/** Relatórios operacionais de máquinas: aplicação (semanal), plantio e colheita (por operação). */
export function RelatorioMaquinas() {
  type Op = (typeof OPERACOES)[number]["id"];
  // abre na última operação usada neste navegador
  const [op, setOp] = useState<Op>(() => { try { const v = window.localStorage.getItem("hubgms:rel-op") as Op | null; return OPERACOES.some((o) => o.id === v) ? v! : "COLHEITA"; } catch { return "COLHEITA"; } });
  const trocar = (v: Op) => { setOp(v); try { window.localStorage.setItem("hubgms:rel-op", v); } catch { /* sem armazenamento */ } };
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {OPERACOES.map((o) => (
          <button key={o.id} onClick={() => trocar(o.id)}
            className={`rounded-full border px-3 py-1 text-sm ${op === o.id ? "border-[#3E5923] bg-[#3E5923] text-[#F1F0E7]" : "bg-card hover:bg-muted"}`}>{o.nome}</button>
        ))}
      </div>
      {op === "APLICACAO" ? <RelatorioAplicacao /> : <RelatorioOperacional key={op} atividade={op} />}
    </div>
  );
}
