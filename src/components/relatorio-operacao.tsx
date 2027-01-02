import { nomeArquivoPdf } from "@/lib/brand";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format, parseISO, subDays } from "date-fns";
import { listTrabalhoDia } from "@/lib/trabalho";
import { listGeoTalhoes, listProdutosJd } from "@/lib/adubacao";
import { ArquivoGrande, COR_SEM_DADO, ESPERA_JD, EsperaLonga, MAX_OPS, PROD_CORRIGIDA, carregarMapaTalhao, gravarCache, guardadoVale, lerCache, lerImagemGuardada, ordenarOps, renderizarCamada, renderizarLocalizacao, type Imagem, type MapaGuardado, type MapaOperacao } from "@/lib/mapa-operacao";
import { CSS, NOME_ATIV, dataHora, ehMovel, entregarPdf, fmt, fmtUnid, resumir } from "@/lib/relatorio-html";
import { CSS_OPERACAO, DOSE_SOMADA, NOTA_CORRIGIDO, SEM_DADO, faixaTexto, fmtTaxa, haTexto, htmlRelatorioOperacao, semRegistro, tituloCamada } from "@/lib/relatorio-operacao";
import { listUtilizacao, listUtilizacaoColheita } from "@/lib/utilizacao";
import { acharTrabalho, agruparTrabalhos, deparaDe, porMaquina } from "@/lib/trabalho-talhao";
import { baixarArquivo, compartilharArquivos, gerarPdf, type PdfPronto } from "@/lib/pdf-arquivo";
import { cancelarAvisoMapa, pedirAvisoMapa, type PedidoDeMapa } from "@/lib/mapa-pedido";

interface Props {
  /** A linha de onde o mapa foi aberto diz qual é o trabalho: talhão, operação, produto e o dia. */
  dia: string; fazenda: string; talhao: string; atividade: string; produto: string;
  onFechar: () => void;
}

/** Até aqui o mapa baixa sem perguntar; acima, a tela mostra o tamanho e pede a confirmação (poupa a cota do Supabase). */
const LIMITE_MB = 30;
const limiteMb = () => { try { const v = Number(localStorage.getItem("var-gms:mapa-limite-mb")); return v > 0 ? v : LIMITE_MB; } catch { return LIMITE_MB; } };
/** Dias para cada lado do dia aberto em que o trabalho do talhão é procurado. */
const JANELA = 45;

const espera = <T,>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);

/**
 * Mapa e PDF do trabalho de um talhão: junta todas as máquinas, dias e operações da John Deere da mesma operação
 * no talhão (o KCL do VS 01, a colheita do SM 04…). O que cada máquina fez aparece dentro do relatório.
 */
export function RelatorioOperacao({ dia, fazenda, talhao, atividade, produto, onFechar }: Props) {
  const qc = useQueryClient();
  const movel = useMemo(ehMovel, []);
  const [fase, setFase] = useState("Abrindo o mapa…");
  const [pct, setPct] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [mapa, setMapa] = useState<MapaOperacao | null>(null);
  const [imgs, setImgs] = useState<(Imagem | null)[]>([]);
  const [camada, setCamada] = useState(0);
  // o que vai no PDF: as camadas além da principal (null = as três primeiras), a folha das máquinas e os quadros
  const [escolhidas, setEscolhidas] = useState<number[] | null>(null);
  const [comMaquinas, setComMaquinas] = useState(true);
  const [comDetalhes, setComDetalhes] = useState(true);
  const [comCorrigido, setComCorrigido] = useState(true);
  const [pdf, setPdf] = useState<{ chave: string; pronto: PdfPronto } | null>(null);
  const [pdfFalhou, setPdfFalhou] = useState(false);
  const [aviso, setAviso] = useState("");
  const [grande, setGrande] = useState<number | null>(null);
  const [liberado, setLiberado] = useState(false);
  // a John Deere passou de 7 min preparando (a tela parou de perguntar) e o pedido de aviso "mapa pronto"
  const [demorou, setDemorou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [pedido, setPedido] = useState<PedidoDeMapa | "pedindo" | { erro: string } | null>(null);
  const guardado = useRef<MapaGuardado | null>(null);
  const pedidas = useRef(new Map<number, Promise<Imagem | null>>());

  // as linhas do talhão em volta do dia aberto (o filtro roda no banco) e o de-para de produto do cadastro
  const linhasQ = useQuery({
    queryKey: ["talhao-linhas", fazenda, talhao, dia],
    queryFn: () => listTrabalhoDia(format(subDays(parseISO(dia), JANELA), "yyyy-MM-dd"), format(addDays(parseISO(dia), JANELA), "yyyy-MM-dd"), { fazenda, talhao }),
  });
  const comDepara = atividade === "FERTILIZANTE";
  const deparaQ = useQuery({ queryKey: ["produtos-jd"], queryFn: listProdutosJd, staleTime: 3600_000, retry: false, enabled: comDepara });
  const depara = useMemo(() => deparaDe(deparaQ.data), [deparaQ.data]);
  const pronta = linhasQ.isSuccess && (!comDepara || !deparaQ.isLoading);
  const trabalho = useMemo(() => (pronta ? acharTrabalho(agruparTrabalhos(linhasQ.data ?? [], depara), { fazenda, talhao, atividade, produto, dia }, depara) : null), [pronta, linhasQ.data, depara, fazenda, talhao, atividade, produto, dia]);
  const opsChave = useMemo(() => ordenarOps((trabalho?.ops ?? []).slice(0, MAX_OPS)).join(","), [trabalho]);
  const ops = useMemo(() => (opsChave ? opsChave.split(",") : []), [opsChave]);
  const resumo = useMemo(() => { const r = trabalho ? resumir(trabalho.linhas) : null; return r && trabalho ? { ...r, produto: trabalho.produto } : null; }, [trabalho]);
  const maquinas = useMemo(() => (trabalho ? porMaquina(trabalho.linhas) : []), [trabalho]);
  const ativ = NOME_ATIV[atividade] ?? atividade;
  const titulo = [fazenda, talhao, ativ, trabalho?.produto].filter(Boolean).join(" · ");

  // o que só interessa na abertura: se a tela de trás atualizar, o mapa aberto não recomeça
  const naAbertura = useRef({ ultimos: {} as Record<string, string>, fazenda, talhao });
  naAbertura.current = { fazenda, talhao, ultimos: (() => { const u: Record<string, string> = {}; for (const r of linhasQ.data ?? []) if (r.ultimoPonto && r.ultimoPonto > (u[r.operationId] ?? "")) u[r.operationId] = r.ultimoPonto; return Object.fromEntries(ops.map((o) => [o, u[o] ?? ""])); })() };

  // 1) mapa guardado (abre na hora); 2) senão, baixa da John Deere, monta e guarda para as próximas aberturas
  useEffect(() => {
    if (!pronta) return;
    const lista = opsChave ? opsChave.split(",") : [];
    guardado.current = null; pedidas.current = new Map();
    setMapa(null); setImgs([]); setPdf(null); setCamada(0); setEscolhidas(null); setPct(0); setFase("Abrindo o mapa…"); setGrande(null); setDemorou(false);
    setErro(lista.length ? null : "este trabalho não tem dados de máquina (foi lançado à mão).");
    if (!lista.length) return;
    const ac = new AbortController();
    void (async () => {
      const g = await lerCache(lista);
      if (ac.signal.aborted) return;
      const a = naAbertura.current;
      if (g && guardadoVale(g, a.ultimos)) { guardado.current = g; setMapa(g.mapa); return; }
      try {
        const geo = await espera(qc.fetchQuery({ queryKey: ["geo-talhoes"], queryFn: listGeoTalhoes, staleTime: 3600_000 }).catch(() => null), 8000);
        const contorno = geo?.find((t) => t.fazenda === a.fazenda && t.talhao === a.talhao)?.aneis ?? null;
        const m = await carregarMapaTalhao(lista, (msg, p) => { setFase(msg); if (p != null) setPct(p); }, ac.signal, contorno, liberado ? Infinity : limiteMb() * 1048576);
        if (ac.signal.aborted) return;
        setMapa(m);
      } catch (e) {
        if (ac.signal.aborted) return;
        if (e instanceof ArquivoGrande) setGrande(e.bytes);
        else if (e instanceof EsperaLonga) setDemorou(true);
        else setErro((e as Error).message);
      }
    })();
    return () => ac.abort();
  }, [opsChave, pronta, qc, liberado, tentativa]);

  // "Avise-me": o banco confere na John Deere a cada 2 minutos e manda a notificação para quem pediu
  async function avisarQuandoPronto() {
    setPedido("pedindo");
    try { setPedido(await pedirAvisoMapa(ops, { dia, fazenda, talhao, atividade, produto }, [talhao, ativ, trabalho?.produto].filter(Boolean).join(" · "))); }
    catch (e) { setPedido({ erro: (e as Error).message }); }
  }
  // o mapa abriu aqui mesmo: o aviso não precisa mais chegar
  useEffect(() => {
    if (mapa && pedido && typeof pedido === "object" && "id" in pedido) { void cancelarAvisoMapa(pedido.id); setPedido(null); }
  }, [mapa, pedido]);

  /** Imagem de uma camada: desenhada aqui (mapa recém-montado) ou buscada do mapa guardado. Uma vez só por camada. */
  const obter = useCallback((i: number): Promise<Imagem | null> => {
    let p = pedidas.current.get(i);
    if (!p) {
      const m = mapa, g = guardado.current;
      p = !m ? Promise.resolve(null) : g ? lerImagemGuardada(ops, g, i) : new Promise<Imagem | null>((ok) => setTimeout(() => { try { ok(renderizarCamada(m, i)); } catch { ok(null); } }, 0));
      pedidas.current.set(i, p);
      const dono = pedidas.current;
      void p.then((im) => { if (pedidas.current === dono) setImgs((a) => { const b = a.slice(); b[i] = im; return b; }); });
    }
    return p;
  }, [mapa, ops]);

  useEffect(() => { if (mapa) void obter(camada); }, [mapa, camada, obter]);

  // mapa recém-montado: guarda (com todas as camadas) para a próxima abertura, de qualquer pessoa
  useEffect(() => {
    if (!mapa || guardado.current) return;
    let vivo = true;
    void (async () => {
      const prontas: Imagem[] = [];
      for (let i = 0; i < mapa.camadas.length; i++) { const im = await obter(i); if (!im || !vivo) return; prontas.push(im); }
      void gravarCache(ops, mapa, (i) => prontas[i]!);
    })();
    return () => { vivo = false; };
  }, [mapa, ops, obter]);

  const img = imgs[camada] ?? null;
  const localizacao = useMemo(() => { try { return mapa ? renderizarLocalizacao(mapa) : null; } catch { return null; } }, [mapa]);
  // o mapa corrigido da colheita tem lugar próprio no PDF (segunda folha): não entra na lista dos demais mapas
  const iCorr = useMemo(() => { const i = mapa ? mapa.camadas.findIndex((c) => c.chave === PROD_CORRIGIDA) : -1; return i >= 0 ? i : null; }, [mapa]);
  const corrigido = comCorrigido && iCorr != null && iCorr !== camada ? iCorr : null;
  const demais = useMemo(() => (mapa ? mapa.camadas.map((_, i) => i).filter((i) => i !== camada && i !== iCorr) : []), [mapa, camada, iCorr]);
  const outras = useMemo(() => (escolhidas ? demais.filter((i) => escolhidas.includes(i)) : demais.slice(0, 3)), [demais, escolhidas]);
  const alternar = (i: number) => setEscolhidas(outras.includes(i) ? outras.filter((x) => x !== i) : [...outras, i]);
  // o motor vem da mesma fonte da tela Analisar Máquina; se falhar, o PDF sai com "—" nessas colunas
  const utilQ = useQuery({ queryKey: ["utilizacao", resumo?.ini, resumo?.fim], queryFn: () => listUtilizacao(resumo!.ini, resumo!.fim), enabled: !!resumo && comMaquinas, retry: 1 });
  const comColheita = !!resumo && comMaquinas && resumo.atividade === "COLHEITA";
  const colhQ = useQuery({ queryKey: ["utilizacao-colheita", resumo?.ini, resumo?.fim], queryFn: () => listUtilizacaoColheita(resumo!.ini, resumo!.fim), enabled: comColheita, retry: 1 });
  const utilPronta = (!comMaquinas || utilQ.isSuccess || utilQ.isError) && (!comColheita || colhQ.isSuccess || colhQ.isError);
  const nome = resumo ? nomeArquivoPdf("Relatório de Operação", [talhao, ativ, trabalho?.produto].filter(Boolean).join(" · "), resumo.fim.split("-").reverse().join("-")) : "";
  const chave = `${opsChave}|${camada}|${outras.join(",")}|${comMaquinas}|${comDetalhes}|${corrigido}|${linhasQ.dataUpdatedAt}|${utilQ.dataUpdatedAt}|${colhQ.dataUpdatedAt}`;

  const montar = useCallback(async () => {
    if (!mapa || !resumo || !utilPronta) return null;
    const usadas = [camada, ...(corrigido != null ? [corrigido] : []), ...outras], todasImgs: (Imagem | null)[] = [];
    for (const i of usadas) { const im = await obter(i); if (!im) return null; todasImgs[i] = im; }
    return htmlRelatorioOperacao(resumo, mapa, todasImgs, { principal: camada, outras, corrigido, localizacao, maquinas: comMaquinas, detalhes: comDetalhes, utilizacao: utilQ.data, colheita: colhQ.data });
  }, [mapa, resumo, camada, outras, corrigido, obter, localizacao, comMaquinas, comDetalhes, utilPronta, utilQ.data, colhQ.data]);

  // o PDF fica pronto antes do toque: o botão já abre o compartilhar
  useEffect(() => {
    if (!mapa || !resumo || !utilPronta) return;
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
  }, [chave, mapa, resumo, utilPronta]);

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
  const pedirAviso = ops.length > 0 && (
    <div className="space-y-1.5 rounded border p-3" style={{ background: "#FFFFFF", borderColor: "#D9D7C8" }}>
      {pedido && typeof pedido === "object" && "id" in pedido ? (
        <div className="text-sm" style={{ color: "#3E5923" }}>
          <b>Pedido anotado.</b> {pedido.celular ? "Você recebe a notificação quando o mapa ficar pronto, e ele abre em segundos. Pode fechar esta tela." : "Quando o mapa ficar pronto, o aviso aparece no sino do VAR. Para receber no celular, ligue as notificações deste aparelho no menu Notificações. Pode fechar esta tela."}
        </div>
      ) : (
        <>
          <button onClick={() => void avisarQuandoPronto()} disabled={pedido === "pedindo"} className={botao} style={{ background: "#3E5923", color: "#F1F0E7" }}>{pedido === "pedindo" ? "Anotando o pedido…" : "Avise-me quando ficar pronto"}</button>
          <div className="text-xs text-muted-foreground">{pedido && typeof pedido === "object" ? `Não deu para anotar o pedido: ${pedido.erro}` : "Você fecha esta tela e recebe a notificação quando a John Deere terminar."}</div>
        </>
      )}
    </div>
  );
  const falha = erro ?? (linhasQ.isError ? (linhasQ.error as Error).message : pronta && !trabalho ? "não encontrei as linhas deste trabalho." : null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4" role="dialog" aria-modal="true" aria-label="Relatório da operação">
      <div className="flex max-h-[96vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg" style={{ background: "#F1F0E7" }}>
        <div className="flex items-center justify-between px-4 py-3" style={{ background: "#3E5923", color: "#F1F0E7" }}>
          <div className="min-w-0"><div className="font-semibold">Relatório da operação</div><div className="truncate text-xs opacity-80">{titulo}</div></div>
          <button onClick={onFechar} className="rounded px-3 py-2 text-sm hover:bg-white/10" aria-label="Fechar">✕</button>
        </div>
        <div className="space-y-3 overflow-auto p-3 text-sm sm:p-4">
          {falha && <div className="rounded border border-red-300 bg-red-50 p-3 text-red-700">Não foi possível montar o mapa: {falha}</div>}
          {grande != null && !mapa && !falha && (
            <div className="space-y-2 rounded border p-3" style={{ background: "#FFF8E6", borderColor: "#E1B75A" }}>
              <div><b>Trabalho grande:</b> os dados deste mapa têm {fmt(grande / 1048576, 0)} MB.</div>
              <div className="text-xs text-muted-foreground">Baixar um mapa desse tamanho gasta mais da cota mensal do VAR. Depois de montado ele fica guardado e não é baixado de novo.</div>
              <button onClick={() => { setGrande(null); setLiberado(true); }} className={botao} style={{ background: "#3E5923", color: "#F1F0E7" }}>Baixar mesmo assim</button>
            </div>
          )}
          {demorou && !mapa && !falha && (
            <div className="space-y-2">
              <div>A John Deere ainda está preparando os dados deste mapa. O preparo continua do lado dela.</div>
              {pedirAviso}
              <button onClick={() => setTentativa((n) => n + 1)} className="text-xs font-medium underline" style={{ color: "#3E5923" }}>Tentar abrir de novo</button>
            </div>
          )}
          {!falha && !mapa && grande == null && !demorou && (
            <div className="space-y-2">
              <div>{fase}</div>
              <div className="h-2 w-full overflow-hidden rounded" style={{ background: "#E3E2D6" }}><div className="h-2 transition-all" style={{ width: `${Math.round(pct * 100)}%`, background: "#A0C64B" }} /></div>
              <div className="text-xs text-muted-foreground">Na primeira vez a John Deere prepara os dados: segundos num trabalho pequeno, alguns minutos num grande. Não precisa esperar com esta tela aberta: pode fechar e voltar depois, que o preparo continua. Montado, o mapa fica guardado e abre na hora, para todos.</div>
              {fase.startsWith(ESPERA_JD) && pedirAviso}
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
                  <button disabled className={botao} style={{ background: "#3E5923", color: "#F1F0E7" }}>{resumo ? "Preparando o PDF…" : "Carregando totais…"}</button>
                )}
                {aviso && <span className="text-xs" style={{ color: "#3E5923" }}>{aviso}</span>}
              </div>
              {resumo && (
                <div className="text-xs text-muted-foreground">
                  <b className="text-foreground">{fmt(resumo.ha)} ha</b>
                  {resumo.taxa != null && <> · taxa <b className="text-foreground">{fmtTaxa(resumo.taxa)}</b>{resumo.alvo != null ? ` (alvo ${fmtTaxa(resumo.alvo)})` : ""} {fmtUnid(resumo.unid)}</>}
                  {maquinas.length > 0 && <> · {maquinas.length > 2 ? `${maquinas.length} máquinas` : maquinas.map((q) => q.maquina).join(", ")}</>}
                  {resumo.ini !== resumo.fim && <> · {new Set(resumo.linhas.map((l) => l.dia)).size} dias</>}
                  {mapa.stats.fimIso && <> · dados até {dataHora(mapa.stats.fimIso)}</>}
                </div>
              )}
              <fieldset className="flex flex-wrap items-center gap-1.5 rounded border bg-white p-2">
                <legend className="px-1 text-xs font-semibold" style={{ color: "#3E5923" }}>O que vai junto no PDF, além do mapa</legend>
                {[...(iCorr != null && iCorr !== camada ? [{ k: "corr", nome: "Mapa corrigido (2ª folha)", ligado: comCorrigido, trocar: () => setComCorrigido(!comCorrigido) }] : []),
                  { k: "maq", nome: "Máquinas e motor", ligado: comMaquinas, trocar: () => setComMaquinas(!comMaquinas) },
                  { k: "det", nome: "Totais, desempenho e clima", ligado: comDetalhes, trocar: () => setComDetalhes(!comDetalhes) },
                  ...demais.map((i) => ({ k: `c${i}`, nome: `Mapa: ${mapa.camadas[i]!.rotulo}`, ligado: outras.includes(i), trocar: () => alternar(i) }))].map((x) => (
                  <label key={x.k} className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium" style={x.ligado ? { background: "#E9EFD8", borderColor: "#A0C64B" } : undefined}>
                    <input type="checkbox" checked={x.ligado} onChange={x.trocar} className="size-4" />
                    {x.nome}
                  </label>
                ))}
              </fieldset>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-[minmax(0,1fr)_270px]">
                <div className="min-w-0 rounded border bg-white p-1">
                  {img ? <img src={img.dataUrl} alt={`Mapa: ${cam.rotulo}`} className="mx-auto max-h-[62vh] w-auto max-w-full object-contain" /> : <div className="grid h-48 place-items-center text-xs text-muted-foreground">Desenhando a camada…</div>}
                  {(mapa.contorno || mapa.doseSomada) && resumo && (
                    <div className="flex flex-wrap items-center gap-1.5 px-1 pb-1 pt-1 text-[11px] text-muted-foreground">
                      {mapa.contorno && <><i style={{ width: 12, height: 9, background: "#DDDACA", border: "1px solid #3A3A32", borderRadius: 2, display: "inline-block" }} />{semRegistro(resumo.atividade)}</>}
                      {mapa.doseSomada && <span className="block w-full first-letter:uppercase">{DOSE_SOMADA}.</span>}
                      {cam.chave === PROD_CORRIGIDA && <span className="block w-full first-letter:uppercase">{NOTA_CORRIGIDO}.</span>}
                    </div>
                  )}
                </div>
                <div className="min-w-0 self-start rounded border bg-white p-3">
                  <div className="mb-1 text-xs font-semibold" style={{ color: "#3E5923" }}>{tituloCamada(cam)}</div>
                  {img?.classes.map((c) => (
                    <div key={`${c.de}-${c.ate}`} className="flex items-center gap-2 border-b py-1 text-xs last:border-b-0">
                      <i style={{ background: c.cor, width: 14, height: 11, borderRadius: 2, display: "inline-block", flex: "none", border: "0.5px solid rgba(0,0,0,.18)" }} />
                      <span className="flex-1 whitespace-nowrap font-medium">{faixaTexto(c, img.casas)}</span>
                      <span className="whitespace-nowrap text-muted-foreground">{haTexto(c.ha)}</span>
                      <span className="w-9 text-right font-medium">{fmt(c.pct, 0)} %</span>
                    </div>
                  ))}
                  {img?.semDado != null && (
                    <div className="flex items-center gap-2 py-1 text-xs">
                      <i style={{ background: COR_SEM_DADO, width: 14, height: 11, borderRadius: 2, display: "inline-block", flex: "none", border: "0.5px solid rgba(0,0,0,.18)" }} />
                      <span className="flex-1 font-medium">{SEM_DADO}</span>
                      <span className="whitespace-nowrap text-muted-foreground">{haTexto(img.semDado)}</span>
                      <span className="w-9" />
                    </div>
                  )}
                  {maquinas.length > 1 && (
                    <div className="mt-3 border-t pt-2">
                      <div className="mb-1 text-xs font-semibold" style={{ color: "#3E5923" }}>O que cada máquina fez</div>
                      {maquinas.map((q) => (
                        <div key={q.maquina} className="flex items-baseline gap-2 border-b py-1 text-xs last:border-b-0">
                          <span className="min-w-0 flex-1 truncate font-medium">{q.maquina}</span>
                          <span className="whitespace-nowrap text-muted-foreground">{fmt(q.horas)} h</span>
                          <span className="w-16 whitespace-nowrap text-right font-medium">{haTexto(q.ha)}</span>
                        </div>
                      ))}
                    </div>
                  )}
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
