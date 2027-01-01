import { useEffect, useMemo, useState } from "react";
import { Copy, Download, ExternalLink, Flame, Repeat, Share2, Siren, Hourglass } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { fmt } from "@/components/gms/kit";
import { nomeFazenda } from "@/lib/filtros";
import {
  CAT, dataHora, detalheOriginal, haQuanto, orientacaoPt, situacaoDe, tipoMaquina, tituloPt, urlMapa, useAlertasEventos,
  type Cat, type GrupoAlerta,
} from "@/lib/alertas";
import { gerarImagemAlerta } from "@/lib/alerta-imagem";
import { baixarArquivo, compartilharArquivos } from "@/lib/pdf-arquivo";
import { ehMovel } from "@/lib/relatorio-html";

export { nomeFazenda };

export function CatBadge({ cat, className }: { cat: Cat; className?: string }) {
  const c = CAT[cat];
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", className)} style={{ background: c.fundo, color: c.cor }}>
    <span className="size-1.5 rounded-full" style={{ background: c.cor }} />{c.nome}
  </span>;
}

export function FazendaChip({ codigo }: { codigo: string }) {
  return <span className="inline-flex items-center rounded-md bg-secondary/10 px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-secondary" title={nomeFazenda(codigo)}>{codigo || "S/F"}</span>;
}

/** Selos de situação: ativo (últimas 24 h), recorrente (3+ dos últimos 7 dias), persistente (semanas). */
export function Selos({ g }: { g: Pick<GrupoAlerta, "ultimo" | "primeiro" | "dias7d" | "diasTotal"> }) {
  const s = situacaoDe(g);
  const dias = Math.max(1, Math.round((new Date(g.ultimo).getTime() - new Date(g.primeiro).getTime()) / 86400000));
  return (
    <>
      {s.ativo && <span className="inline-flex items-center gap-1 rounded-full bg-[#C23B22] px-2 py-0.5 text-[11px] font-semibold text-white"><span className="relative flex size-1.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-75" /><span className="relative inline-flex size-1.5 rounded-full bg-white" /></span>Ativo agora</span>}
      {s.recorrente && <span className="inline-flex items-center gap-1 rounded-full border border-[#D9822B] bg-[#FCEFDD] px-2 py-0.5 text-[11px] font-semibold text-[#8A4F0F]"><Repeat className="size-3" />Recorrente · {g.dias7d} dos últimos 7 dias</span>}
      {s.persistente && <span className="inline-flex items-center gap-1 rounded-full border border-[#6D4B16] bg-[#F1E7D3] px-2 py-0.5 text-[11px] font-semibold text-[#6D4B16]"><Hourglass className="size-3" />Persistente · há {dias} dias</span>}
    </>
  );
}

/** 14 barrinhas: ocorrências por dia nos últimos 14 dias (a última é hoje). */
export function Serie({ serie, cat, className }: { serie: number[]; cat: Cat; className?: string }) {
  const max = Math.max(1, ...serie);
  return (
    <div className={cn("flex h-7 items-end gap-[2px]", className)} title="Ocorrências por dia nos últimos 14 dias">
      {serie.map((n, i) => (
        <div key={i} className="w-[5px] rounded-sm" style={{ height: n ? `${Math.max(18, (100 * n) / max)}%` : "10%", background: n ? CAT[cat].cor : "#D9D6C8", opacity: n ? (i === serie.length - 1 ? 1 : 0.8) : 0.7 }} />
      ))}
    </div>
  );
}

/** Cartão compacto de alerta grave, usado na Visão geral e na faixa do topo. */
export function CartaoGrave({ a, onClick }: { a: { maquina: string; fazenda: string; descricao: string; inicio: string; horasMotor: number | null; modelo: string }; onClick?: () => void }) {
  const t = tituloPt(a.descricao);
  const recente = Date.now() - new Date(a.inicio).getTime() <= 86400000;
  return (
    <button onClick={onClick} className="group flex w-full items-start gap-3 rounded-lg border border-[#C23B22]/25 bg-white p-3 text-left transition hover:border-[#C23B22] hover:shadow-md">
      <div className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full text-white" style={{ background: "#C23B22" }}><Flame className="size-4.5" /></div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-sm font-bold text-secondary">{a.maquina}</span><FazendaChip codigo={a.fazenda} />
          {recente && <span className="rounded-full bg-[#C23B22] px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-white">novo</span>}
        </div>
        <div className="mt-0.5 text-sm font-medium leading-snug text-foreground">{t.texto}</div>
        <div className="mt-1 text-xs text-muted-foreground">{haQuanto(a.inicio)} · {dataHora(a.inicio)}{a.horasMotor != null && ` · ${fmt(a.horasMotor, 0)} h de motor`}</div>
      </div>
    </button>
  );
}

/**
 * O alerta em imagem, para mandar no grupo: a figura da máquina, o tipo do alerta, o que ele é e o que fazer.
 * A imagem fica pronta assim que a gaveta abre: no celular, o toque já abre o compartilhar do aparelho.
 */
export function ExportarImagem({ g }: { g: GrupoAlerta }) {
  const movel = useMemo(ehMovel, []);
  const chave = `${g.principalId}|${g.chave}|${g.ultimo}|${g.eventos}`;
  const [img, setImg] = useState<{ chave: string; arq: File; url: string } | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [aviso, setAviso] = useState("");
  useEffect(() => {
    let vivo = true, url = "";
    setFalhou(false);
    gerarImagemAlerta(g).then((arq) => {
      if (!vivo) return;
      url = URL.createObjectURL(arq);
      setImg({ chave, arq, url });
    }).catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
    // a chave muda quando o alerta muda; `g` é o mesmo alerta enquanto ela não muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, tentativa]);
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(""), 4000); return () => clearTimeout(t); }, [aviso]);

  const pronta = img?.chave === chave ? img : null;
  const podeCopiar = !movel && typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;
  const botao = "inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-sm font-medium disabled:opacity-60";
  async function compartilhar() {
    if (!pronta) return;
    if ((await compartilharArquivos([pronta.arq], pronta.arq.name.replace(/\.png$/, ""))) === "baixado") setAviso("Imagem baixada.");
  }
  function baixar() {
    if (!pronta) return;
    baixarArquivo(pronta.arq); setAviso(`${pronta.arq.name} foi para a pasta de downloads.`);
  }
  async function copiar() {
    if (!pronta) return;
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": pronta.arq })]); setAviso("Imagem copiada: é só colar (Ctrl+V) na conversa."); }
    catch { setAviso("Não deu para copiar aqui. Use Baixar imagem."); }
  }
  return (
    <div className="rounded-lg border bg-muted/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        {falhou ? (
          <>
            <span className="text-xs text-muted-foreground">Não foi possível montar a imagem agora.</span>
            <button onClick={() => setTentativa((n) => n + 1)} className={cn(botao, "border bg-white")}>Tentar de novo</button>
          </>
        ) : !pronta ? (
          <button disabled className={botao} style={{ background: "#3E5923", color: "#F1F0E7" }}>Preparando a imagem…</button>
        ) : movel ? (
          <button onClick={() => void compartilhar()} className={botao} style={{ background: "#3E5923", color: "#F1F0E7" }}><Share2 className="size-4" />Compartilhar imagem</button>
        ) : (
          <>
            <button onClick={baixar} className={botao} style={{ background: "#3E5923", color: "#F1F0E7" }}><Download className="size-4" />Baixar imagem</button>
            {podeCopiar && <button onClick={() => void copiar()} className={cn(botao, "border bg-white")}><Copy className="size-4" />Copiar imagem</button>}
          </>
        )}
        {aviso && <span className="text-xs" style={{ color: "#3E5923" }} role="status">{aviso}</span>}
      </div>
      {pronta && (
        <details className="mt-1 text-xs">
          <summary className="cursor-pointer py-2.5 text-muted-foreground">Ver a imagem do alerta</summary>
          <img src={pronta.url} alt={`Imagem do alerta: ${tituloPt(g.descricao).texto}, ${g.maquina}`} className="mt-1 w-full rounded-lg border" />
          {movel && <p className="mt-1.5 text-muted-foreground">Segurando o dedo na imagem também dá para salvar ou copiar.</p>}
        </details>
      )}
    </div>
  );
}

/** Gaveta com tudo de um problema: texto, histórico, localização e orientação original da John Deere. */
export function GavetaAlerta({ g, onClose, outros = [], onTrocar }: { g: GrupoAlerta | null; onClose: () => void; /** os alertas do mesmo aviso, quando chegou mais de um */ outros?: GrupoAlerta[]; onTrocar?: (g: GrupoAlerta) => void }) {
  const ev = useAlertasEventos(g?.principalId ?? null);
  const t = g ? tituloPt(g.descricao) : null;
  const doGrupo = (ev.data ?? []).filter((e) => g && (e.descricao === g.descricao || e.codigo === g.codigo));
  const det = g ? detalheOriginal(g.descricao) : "";
  const ori = orientacaoPt(g?.descricao ?? "");
  return (
    <Sheet open={!!g} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {g && t && (
          <>
            <SheetHeader className="text-left">
              <div className="flex flex-wrap items-center gap-2"><CatBadge cat={g.categoria} /><FazendaChip codigo={g.fazenda} /><span className="text-xs text-muted-foreground">{nomeFazenda(g.fazenda)}</span></div>
              <SheetTitle className="text-lg leading-snug text-secondary">{t.texto}</SheetTitle>
              <SheetDescription>{g.maquina} · {tipoMaquina(g.tipoJd)} {g.modelo && `· ${g.modelo}`}</SheetDescription>
            </SheetHeader>
            <div className="space-y-4 px-4 pb-6">
              <div className="flex flex-wrap gap-1.5 pt-1"><Selos g={g} /></div>
              {outros.length > 1 && (
                <div className="rounded-lg border p-2">
                  <div className="mb-1 text-xs font-medium text-muted-foreground">Este aviso trouxe {outros.length} alertas. Toque para trocar:</div>
                  <div className="space-y-1">
                    {outros.map((o) => { const atual = o.principalId === g.principalId && o.chave === g.chave; return (
                      <button key={`${o.principalId}|${o.chave}`} aria-pressed={atual} onClick={() => onTrocar?.(o)} className={cn("block w-full rounded-md border px-2.5 py-2 text-left text-xs", atual ? "border-secondary bg-secondary text-secondary-foreground" : "bg-card")}><b>{o.maquina.split(" - ")[0]}</b> · {tituloPt(o.descricao).texto}</button>
                    ); })}
                  </div>
                </div>
              )}
              <ExportarImagem g={g} />
              <div className="grid grid-cols-3 gap-2 text-center">
                {[{ t: "Registros", v: String(g.eventos) }, { t: "Dias com alerta", v: String(g.diasTotal) }, { t: "Último", v: haQuanto(g.ultimo).replace("há ", "") }].map((x) => (
                  <div key={x.t} className="rounded-lg bg-muted/60 px-2 py-2"><div className="text-[11px] text-muted-foreground">{x.t}</div><div className="text-base font-bold text-secondary">{x.v}</div></div>
                ))}
              </div>
              <div><div className="mb-1 text-xs font-medium text-muted-foreground">Últimos 14 dias</div><Serie serie={g.serie} cat={g.categoria} className="h-10" /></div>
              {g.codigo && <div className="text-xs"><span className="text-muted-foreground">Código de falha: </span><b className="font-mono">{g.codigo}</b></div>}
              {g.horasMotor != null && <div className="text-xs"><span className="text-muted-foreground">Horas de motor no último registro: </span><b>{fmt(g.horasMotor, 0)} h</b></div>}
              {g.lat != null && g.lon != null && (
                <a href={urlMapa(g.lat, g.lon)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary underline"><ExternalLink className="size-3.5" />Ver onde a máquina estava no último registro</a>
              )}
              {(det || !t.traduzido) && (
                <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                  {ori.frases.length > 0 && (
                    <>
                      <div className="mb-1 font-semibold text-secondary">O que a John Deere orienta</div>
                      <ul className="list-disc space-y-1 pl-4 leading-relaxed">{ori.frases.map((f) => <li key={f}>{f}</li>)}</ul>
                    </>
                  )}
                  <details className={ori.frases.length ? "mt-2 text-xs" : "text-xs"} open={!ori.frases.length}>
                    <summary className="cursor-pointer text-muted-foreground">{ori.falta && ori.frases.length ? "Há mais orientação no texto original (inglês)" : "Texto original (inglês)"}</summary>
                    <p className="mt-1 leading-relaxed text-foreground/80">{g.descricao}</p>
                  </details>
                </div>
              )}
              <div>
                <div className="mb-1.5 text-sm font-semibold text-secondary">Histórico desta falha</div>
                {ev.isLoading && <p className="text-xs text-muted-foreground">Carregando…</p>}
                <ol className="relative space-y-2 border-l pl-4">
                  {doGrupo.slice(0, 40).map((e) => (
                    <li key={e.alertaId} className="relative text-xs">
                      <span className="absolute -left-[21px] top-1 size-2.5 rounded-full border-2 border-white" style={{ background: CAT[e.categoria].cor }} />
                      <b>{dataHora(e.inicio)}</b> <span className="text-muted-foreground">· {haQuanto(e.inicio)}{e.duracaoS ? ` · durou ${e.duracaoS < 120 ? `${e.duracaoS} s` : `${Math.round(e.duracaoS / 60)} min`}` : ""}{e.horasMotor != null ? ` · ${fmt(e.horasMotor, 0)} h` : ""}</span>
                    </li>
                  ))}
                </ol>
                {doGrupo.length > 40 && <p className="mt-1 text-xs text-muted-foreground">Mostrando os 40 mais recentes de {doGrupo.length}.</p>}
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

export { Siren };
