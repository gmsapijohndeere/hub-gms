import { nomeArquivoPdf } from "@/lib/brand";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format, parseISO, subDays } from "date-fns";
import { listTrabalhoDia } from "@/lib/trabalho";
import { listGeoTalhoes } from "@/lib/adubacao";
import { ArquivoGrande, carregarMapa, gravarCache, guardadoVale, lerCache, lerImagemGuardada, renderizarCamada, renderizarLocalizacao, type Imagem, type MapaGuardado, type MapaOperacao } from "@/lib/mapa-operacao";
import { CSS, dataHora, ehMovel, entregarPdf, fmt, fmtUnid, resumir } from "@/lib/relatorio-html";
import { CSS_OPERACAO, faixaTexto, fmtTaxa, haTexto, htmlRelatorioOperacao, semRegistro, tituloCamada } from "@/lib/relatorio-operacao";
import { baixarArquivo, compartilharArquivos, gerarPdf, type PdfPronto } from "@/lib/pdf-arquivo";

interface Props {
  op: string; dia: string; titulo: string;
  fazenda: string; talhao: string;
  /** Último ponto que o VAR conhece desta operação: o mapa guardado só vale se for até ele. */
  ultimoPonto?: string | null;
  onFechar: () => void;
}

/** Até aqui o mapa baixa sem perguntar; acima, a tela mostra o tamanho e pede a confirmação (poupa a cota do Supabase). */
const LIMITE_MB = 30;
const limiteMb = () => { try { const v = Number(localStorage.getItem("var-gms:mapa-limite-mb")); return v > 0 ? v : LIMITE_MB; } catch { return LIMITE_MB; } };

const espera = <T,>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);

export function RelatorioOperacao({ op, dia, titulo, fazenda, talhao, ultimoPonto, onFechar }: Props) {
  const qc = useQueryClient();
  const movel = useMemo(ehMovel, []);
  const [fase, setFase] = useState("Abrindo o mapa…");
  const [pct, setPct] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [mapa, setMapa] = useState<MapaOperacao | null>(null);
  const [imgs, setImgs] = useState<(Imagem | null)[]>([]);
  const [camada, setCamada] = useState(0);
  const [todas, setTodas] = useState(true);
  const [pdf, setPdf] = useState<{ chave: string; pronto: PdfPronto } | null>(null);
  const [pdfFalhou, setPdfFalhou] = useState(false);
  const [aviso, setAviso] = useState("");
  const [grande, setGrande] = useState<number | null>(null);
  const [liberado, setLiberado] = useState(false);
  const guardado = useRef<MapaGuardado | null>(null);
  // o que só interessa na abertura: se a tela de trás atualizar, o mapa aberto não recomeça
  const naAbertura = useRef({ ultimoPonto, fazenda, talhao });
  naAbertura.current = { ultimoPonto, fazenda, talhao };
  const pedidas = useRef(new Map<number, Promise<Imagem | null>>());

  const rowsQ = useQuery({
    queryKey: ["operacao-linhas", op],
    queryFn: async () => (await listTrabalhoDia(format(subDays(parseISO(dia), 20), "yyyy-MM-dd"), format(addDays(parseISO(dia), 20), "yyyy-MM-dd"))).filter((r) => r.operationId === op),
  });
  const resumo = useMemo(() => resumir(rowsQ.data ?? []), [rowsQ.data]);

  // 1) mapa guardado (abre na hora); 2) senão, baixa da John Deere, monta e guarda para as próximas aberturas
  useEffect(() => {
    const ac = new AbortController();
    guardado.current = null; pedidas.current = new Map();
    setMapa(null); setImgs([]); setErro(null); setPdf(null); setCamada(0); setPct(0); setFase("Abrindo o mapa…"); setGrande(null);
    void (async () => {
      const g = await lerCache(op);
      if (ac.signal.aborted) return;
      const a = naAbertura.current;
      if (g && guardadoVale(g, a.ultimoPonto)) { guardado.current = g; setMapa(g.mapa); return; }
      try {
        const geo = await espera(qc.fetchQuery({ queryKey: ["geo-talhoes"], queryFn: listGeoTalhoes, staleTime: 3600_000 }).catch(() => null), 8000);
        const contorno = geo?.find((t) => t.fazenda === a.fazenda && t.talhao === a.talhao)?.aneis ?? null;
        const m = await carregarMapa(op, (msg, p) => { setFase(msg); if (p != null) setPct(p); }, ac.signal, contorno, liberado ? Infinity : limiteMb() * 1048576);
        if (ac.signal.aborted) return;
        setMapa(m);
      } catch (e) {
        if (ac.signal.aborted) return;
        if (e instanceof ArquivoGrande) setGrande(e.bytes);
        else setErro((e as Error).message);
      }
    })();
    return () => ac.abort();
  }, [op, qc, liberado]);

  /** Imagem de uma camada: desenhada aqui (mapa recém-montado) ou buscada do mapa guardado. Uma vez só por camada. */
  const obter = useCallback((i: number): Promise<Imagem | null> => {
    let p = pedidas.current.get(i);
    if (!p) {
      const m = mapa, g = guardado.current;
      p = !m ? Promise.resolve(null) : g ? lerImagemGuardada(op, g, i) : new Promise<Imagem | null>((ok) => setTimeout(() => { try { ok(renderizarCamada(m, i)); } catch { ok(null); } }, 0));
      pedidas.current.set(i, p);
      const dono = pedidas.current;
      void p.then((im) => { if (pedidas.current === dono) setImgs((a) => { const b = a.slice(); b[i] = im; return b; }); });
    }
    return p;
  }, [mapa, op]);

  useEffect(() => { if (mapa) void obter(camada); }, [mapa, camada, obter]);

  // mapa recém-montado: guarda (com todas as camadas) para a próxima abertura, de qualquer pessoa
  useEffect(() => {
    if (!mapa || guardado.current) return;
    let vivo = true;
    void (async () => {
      const prontas: Imagem[] = [];
      for (let i = 0; i < mapa.camadas.length; i++) { const im = await obter(i); if (!im || !vivo) return; prontas.push(im); }
      void gravarCache(op, mapa, (i) => prontas[i]!);
    })();
    return () => { vivo = false; };
  }, [mapa, op, obter]);

  const img = imgs[camada] ?? null;
  const localizacao = useMemo(() => { try { return mapa ? renderizarLocalizacao(mapa) : null; } catch { return null; } }, [mapa]);
  const outras = useMemo(() => (mapa && todas ? mapa.camadas.map((_, i) => i).filter((i) => i !== camada).slice(0, 3) : []), [mapa, todas, camada]);
  const nome = resumo ? nomeArquivoPdf("Relatório de Operação", titulo, resumo.fim.split("-").reverse().join("-")) : "";
  const chave = `${op}|${camada}|${outras.join(",")}|${rowsQ.dataUpdatedAt}`;

  const montar = useCallback(async () => {
    if (!mapa || !resumo) return null;
    const usadas = [camada, ...outras], todasImgs: (Imagem | null)[] = [];
    for (const i of usadas) { const im = await obter(i); if (!im) return null; todasImgs[i] = im; }
    return htmlRelatorioOperacao(resumo, mapa, todasImgs, { principal: camada, outras, localizacao });
  }, [mapa, resumo, camada, outras, obter, localizacao]);

  // o PDF fica pronto antes do toque: o botão já abre o compartilhar
  useEffect(() => {
    if (!mapa || !resumo) return;
    let vivo = true;
    setPdfFalhou(false);
    const t = setTimeout(() => {
      void (async () => {
        try {
          const html = await montar();
          if (!html || !vivo) return;
          const pronto = await gerarPdf(html, CSS + CSS_OPERACAO, nome, undefined, { escalas: movel ? [1.6, 1.2, 1] : [2.2, 1.6, 1.2, 1], imagens: true });
          if (vivo) setPdf({ chave, pronto });
        } catch { if (vivo) setPdfFalhou(true); }
      })();
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, mapa, resumo]);

  const pronto = pdf?.chave === chave ? pdf.pronto : null;
  const avisar = (t: string) => { setAviso(t); setTimeout(() => setAviso(""), 3500); };
  const foto = () => (pronto?.imagens[0] ? new File([pronto.imagens[0]], `${nome}.jpg`, { type: "image/jpeg" }) : null);

  async function enviarPdf() {
    if (!pronto) return;
    if (movel) { if ((await compartilharArquivos([pronto.arquivo], nome)) === "baixado") avisar("PDF baixado."); }
    else { baixarArquivo(pronto.arquivo); avisar(`${pronto.arquivo.name} foi para a pasta de downloads.`); }
  }
  async function enviarFoto() {
    const f = foto();
    if (!f) return;
    if (movel) { if ((await compartilharArquivos([f], nome)) === "baixado") avisar("Imagem baixada."); }
    else { baixarArquivo(f); avisar("Imagem baixada."); }
  }
  /** Computador: copia a primeira folha para colar direto no WhatsApp Web (Ctrl+V). */
  async function copiarFoto() {
    const jpg = pronto?.imagens[0];
    if (!jpg) return;
    try {
      const png = (async () => { const bmp = await createImageBitmap(jpg); const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d")!.drawImage(bmp, 0, 0); return new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("imagem"))), "image/png")); })();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      avisar("Imagem copiada: é só colar (Ctrl+V) na conversa.");
    } catch { avisar("Não deu para copiar aqui. Use Baixar imagem."); }
  }
  /** Reserva: quando o PDF não ficou pronto sozinho, gera com o painel de sempre (que oferece a pré-visualização). */
  async function gerarNaMao() {
    const html = await montar();
    if (html) entregarPdf(html, CSS + CSS_OPERACAO, nome);
  }
  const podeCopiar = !movel && typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;
  const cam = mapa?.camadas[camada];
  const botao = "rounded-md px-3 py-2 text-sm font-medium disabled:opacity-60";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4" role="dialog" aria-modal="true" aria-label="Relatório da operação">
      <div className="flex max-h-[96vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg" style={{ background: "#F1F0E7" }}>
        <div className="flex items-center justify-between px-4 py-3" style={{ background: "#3E5923", color: "#F1F0E7" }}>
          <div className="min-w-0"><div className="font-semibold">Relatório da operação</div><div className="truncate text-xs opacity-80">{titulo}</div></div>
          <button onClick={onFechar} className="rounded px-3 py-2 text-sm hover:bg-white/10" aria-label="Fechar">✕</button>
        </div>
        <div className="space-y-3 overflow-auto p-3 text-sm sm:p-4">
          {erro && <div className="rounded border border-red-300 bg-red-50 p-3 text-red-700">Não foi possível montar o mapa: {erro}</div>}
          {grande != null && !mapa && !erro && (
            <div className="space-y-2 rounded border p-3" style={{ background: "#FFF8E6", borderColor: "#E1B75A" }}>
              <div><b>Operação grande:</b> os dados deste mapa têm {fmt(grande / 1048576, 0)} MB.</div>
              <div className="text-xs text-muted-foreground">Baixar um mapa desse tamanho gasta mais da cota mensal do VAR. Depois de montado ele fica guardado e não é baixado de novo.</div>
              <button onClick={() => { setGrande(null); setLiberado(true); }} className={botao} style={{ background: "#3E5923", color: "#F1F0E7" }}>Baixar mesmo assim</button>
            </div>
          )}
          {!erro && !mapa && grande == null && (
            <div className="space-y-2">
              <div>{fase}</div>
              <div className="h-2 w-full overflow-hidden rounded" style={{ background: "#E3E2D6" }}><div className="h-2 transition-all" style={{ width: `${Math.round(pct * 100)}%`, background: "#A0C64B" }} /></div>
              <div className="text-xs text-muted-foreground">Na primeira vez a John Deere prepara os dados: segundos numa operação pequena, alguns minutos numa grande. Depois o mapa fica guardado e abre na hora, para todos.</div>
            </div>
          )}
          {mapa && cam && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex min-w-0 items-center gap-2">Camada
                  <select value={camada} onChange={(e) => setCamada(Number(e.target.value))} className="min-w-0 rounded border bg-white px-2 py-2">
                    {mapa.camadas.map((c, i) => <option key={c.chave} value={i}>{tituloCamada(c)}</option>)}
                  </select>
                </label>
                {pronto ? (
                  <>
                    <button onClick={() => void enviarPdf()} className={botao} style={{ background: "#3E5923", color: "#F1F0E7" }}>{movel ? "Compartilhar PDF" : "Baixar PDF"}</button>
                    <button onClick={() => void enviarFoto()} className={`${botao} border bg-white`}>{movel ? "Compartilhar imagem" : "Baixar imagem"}</button>
                    {podeCopiar && <button onClick={() => void copiarFoto()} className={`${botao} border bg-white`}>Copiar imagem</button>}
                  </>
                ) : pdfFalhou ? (
                  <button onClick={() => void gerarNaMao()} className={botao} style={{ background: "#3E5923", color: "#F1F0E7" }}>Gerar PDF</button>
                ) : (
                  <button disabled className={botao} style={{ background: "#3E5923", color: "#F1F0E7" }}>{resumo ? "Preparando o PDF…" : rowsQ.isError ? "Sem os totais da operação" : "Carregando totais…"}</button>
                )}
                {aviso && <span className="text-xs" style={{ color: "#3E5923" }}>{aviso}</span>}
              </div>
              {resumo && (
                <div className="text-xs text-muted-foreground">
                  <b className="text-foreground">{fmt(resumo.ha)} ha</b>
                  {resumo.taxa != null && <> · taxa <b className="text-foreground">{fmtTaxa(resumo.taxa)}</b>{resumo.alvo != null ? ` (alvo ${fmtTaxa(resumo.alvo)})` : ""} {fmtUnid(resumo.unid)}</>}
                  {resumo.maquinas.length > 0 && <> · {resumo.maquinas.length > 2 ? `${resumo.maquinas.length} máquinas` : resumo.maquinas.join(", ")}</>}
                  {mapa.stats.fimIso && <> · dados até {dataHora(mapa.stats.fimIso)}</>}
                </div>
              )}
              {mapa.camadas.length > 1 && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={todas} onChange={(e) => setTodas(e.target.checked)} className="size-4" />
                  PDF com as outras camadas ({mapa.camadas.filter((_, i) => i !== camada).slice(0, 3).map((c) => c.rotulo.toLowerCase()).join(", ")})
                </label>
              )}
              <div className="grid gap-3 md:grid-cols-[1fr_270px]">
                <div className="rounded border bg-white p-1">
                  {img ? <img src={img.dataUrl} alt={`Mapa: ${cam.rotulo}`} className="mx-auto max-h-[62vh] w-auto max-w-full object-contain" /> : <div className="grid h-48 place-items-center text-xs text-muted-foreground">Desenhando a camada…</div>}
                  {mapa.contorno && resumo && <div className="flex items-center gap-1.5 px-1 pb-1 pt-1 text-[11px] text-muted-foreground"><i style={{ width: 12, height: 9, background: "#DDDACA", border: "1px solid #3A3A32", borderRadius: 2, display: "inline-block" }} />{semRegistro(resumo.atividade)}</div>}
                </div>
                <div className="self-start rounded border bg-white p-3">
                  <div className="mb-1 text-xs font-semibold" style={{ color: "#3E5923" }}>{tituloCamada(cam)}</div>
                  {img?.classes.map((c) => (
                    <div key={`${c.de}-${c.ate}`} className="flex items-center gap-2 border-b py-1 text-xs last:border-b-0">
                      <i style={{ background: c.cor, width: 14, height: 11, borderRadius: 2, display: "inline-block", flex: "none", border: "0.5px solid rgba(0,0,0,.18)" }} />
                      <span className="flex-1 whitespace-nowrap font-medium">{faixaTexto(c, img.casas)}</span>
                      <span className="whitespace-nowrap text-muted-foreground">{haTexto(c.ha)}</span>
                      <span className="w-9 text-right font-medium">{fmt(c.pct, 0)} %</span>
                    </div>
                  ))}
                  {localizacao && (
                    <div className="mt-3 border-t pt-2">
                      <div className="mb-1 text-xs font-semibold" style={{ color: "#3E5923" }}>Onde fica no talhão {talhao}</div>
                      <img src={localizacao} alt="Localização no talhão" className="mx-auto max-h-44 w-auto max-w-full" />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
