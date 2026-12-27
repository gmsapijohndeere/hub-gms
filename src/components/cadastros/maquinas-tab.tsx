import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Check, Info, Pencil, Search, Undo2, X } from "lucide-react";
import { FiltroSelect, Tabela, fmt, type Coluna } from "@/components/gms/kit";
import { useAuth } from "@/hooks/use-auth";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { arquivarMaquina, definirMaquinaFazenda, listMaquinas, type Maquina } from "@/lib/maquina";
import { listFazendas } from "@/lib/api";
import { QK_CLASSES, definirClasseMaquina, useClassesMaquina } from "@/lib/maquina-classe";
import { QK_PARCEIROS, definirNomeMaquina, definirParceiroMaquina, definirUsoMaquina, listParceiros, useTerceiras, type Terceira } from "@/lib/terceiras";
import { cn } from "@/lib/utils";

export type GrupoMaquinas = "gms" | "terceiros";

/** Tudo que mostra nome, fazenda ou presença de máquina e precisa ser lido de novo depois de uma mudança no cadastro. */
const CHAVES_MAQUINA = ["colheita-painel", "maquinas", "terceiras", "parceiros", "maquinas-status", "utilizacao", "utilizacao-colheita", "colheita-op", "op-maq", "trabalho-dia", "alertas-grupos", "alertas-graves", "alertas-painel", "conectividade", "pendencias"];
function useSalvarMaquina<V>(salvar: (v: V) => Promise<unknown>, aoSalvar?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: salvar,
    onSuccess: async () => {
      // a lista desta tela volta atualizada antes de o campo sair do modo de edição; o resto recarrega quando for usado
      await Promise.all(["terceiras", "maquinas"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      CHAVES_MAQUINA.slice(2).forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
      aoSalvar?.();
    },
  });
}

export function MaquinasTab({ grupo, onGrupo }: { grupo: GrupoMaquinas; onGrupo: (g: GrupoMaquinas) => void }) {
  const maq = useQuery({ queryKey: ["maquinas"], queryFn: listMaquinas });
  const ter = useTerceiras();
  const frota = useMemo(() => (maq.data ?? []).filter((m) => !m.parceiro), [maq.data]);
  const ativas = frota.filter((m) => !m.arquivada).length;

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="De quem é a máquina" className="inline-flex w-full rounded-lg border bg-card p-1 sm:w-auto">
        {([["gms", "Frota GMS", ativas], ["terceiros", "Terceiros", ter.lista.length]] as const).map(([id, titulo, n]) => (
          <button key={id} role="tab" aria-selected={grupo === id} onClick={() => onGrupo(id)}
            className={cn("inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors sm:flex-none md:h-8",
              grupo === id ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {titulo}<span className={cn("rounded-full px-1.5 py-0.5 text-[11px] tabular-nums", grupo === id ? "bg-white/20" : "bg-muted text-foreground")}>{n}</span>
          </button>
        ))}
      </div>
      {grupo === "terceiros"
        ? <Terceiros maquinas={maq.data ?? []} />
        : <FrotaGms frota={frota} carregando={maq.isLoading} erro={maq.error as Error | null} />}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Terceiros
// ------------------------------------------------------------------------------------------------

const campo = "h-10 rounded-md border bg-card px-2 text-base outline-none focus:ring-2 focus:ring-ring disabled:opacity-60 md:h-8 md:text-sm";
const dma = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : "—");
const semSerie = (serial: string) => serial.startsWith("NOME:");
const mensagem = (e: unknown) => { const m = (e as Error).message; return m.charAt(0).toUpperCase() + m.slice(1); };

/** Em uso primeiro; depois quem trabalhou na GMS mais recentemente; por fim em ordem de nome. */
export function ordenarTerceiras(l: Terceira[]): Terceira[] {
  return [...l].sort((a, b) => Number(b.emUso) - Number(a.emUso) || b.ultimaPresenca.localeCompare(a.ultimaPresenca) || a.maquina.localeCompare(b.maquina, "pt-BR", { numeric: true }));
}

/** Nome editável na própria linha: Enter ou ✓ salva, Esc ou ✕ cancela. */
export function NomeMaquina({ t, podeEditar }: { t: Terceira; podeEditar: boolean }) {
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState(t.maquina);
  const salvar = useSalvarMaquina((v: string) => definirNomeMaquina(t.serial, v), () => setEditando(false));
  const cancelar = () => { salvar.reset(); setEditando(false); };
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const v = nome.trim().replace(/\s+/g, " ");
    if (!v) return;
    if (v === t.maquina) return cancelar();
    salvar.mutate(v);
  };
  const original = t.nomeOriginal && t.nomeOriginal !== t.serial ? t.nomeOriginal : "sem nome";

  if (editando) return (
    <form onSubmit={enviar} className="min-w-0">
      <div className="flex items-center gap-1">
        <input autoFocus value={nome} maxLength={40} aria-label={`Nome de ${t.maquina} no VAR`} disabled={salvar.isPending} onFocus={(e) => e.target.select()}
          onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") cancelar(); }} className={cn(campo, "w-full min-w-0 md:w-36")} />
        <button type="submit" disabled={salvar.isPending || !nome.trim()} aria-label="Salvar nome" title="Salvar (Enter)" className="grid size-10 shrink-0 place-items-center rounded-md bg-secondary text-secondary-foreground disabled:opacity-50 md:size-8"><Check className="size-4" /></button>
        <button type="button" onClick={cancelar} disabled={salvar.isPending} aria-label="Cancelar" title="Cancelar (Esc)" className="grid size-10 shrink-0 place-items-center rounded-md border hover:bg-muted md:size-8"><X className="size-4" /></button>
      </div>
      {salvar.isPending && <p className="mt-1 text-xs font-normal text-muted-foreground">Salvando…</p>}
      {salvar.error && <p role="alert" className="mt-1 text-xs font-normal text-destructive">{mensagem(salvar.error)}.</p>}
    </form>
  );
  return (
    <div className="min-w-0">
      {podeEditar ? (
        <button onClick={() => { setNome(t.maquina); setEditando(true); }} aria-label={`Trocar o nome de ${t.maquina}`} title="Trocar o nome"
          className="group inline-flex min-h-10 max-w-full items-center gap-1.5 text-left font-semibold text-secondary hover:underline md:min-h-0">
          <span className="truncate">{t.maquina}</span><Pencil className="size-3.5 shrink-0 opacity-50 group-hover:opacity-100" />
        </button>
      ) : <span className="font-semibold text-secondary">{t.maquina}</span>}
      <div className="flex flex-wrap items-center gap-x-2 text-xs font-normal text-muted-foreground">
        <span>{t.maquina === t.nomeOriginal ? "Nome da John Deere" : <>John Deere: {original}</>}</span>
        {t.nomeManual && podeEditar && (
          <button onClick={() => salvar.mutate("")} disabled={salvar.isPending} className="inline-flex min-h-10 items-center gap-1 text-secondary underline md:min-h-0" title="Voltar ao nome genérico automático">
            <Undo2 className="size-3" />{salvar.isPending ? "Voltando…" : "voltar ao automático"}
          </button>
        )}
      </div>
      {salvar.error && <p role="alert" className="mt-1 text-xs font-normal text-destructive">{mensagem(salvar.error)}.</p>}
    </div>
  );
}

function SelectMaquina({ rotulo, valor, opcoes, salvar, podeEditar }: { rotulo: string; valor: string; opcoes: { value: string; label: string }[]; salvar: (v: string) => Promise<unknown>; podeEditar: boolean }) {
  const m = useSalvarMaquina(salvar);
  if (!podeEditar) return <span>{opcoes.find((o) => o.value === valor)?.label ?? "—"}</span>;
  return (
    <div>
      <select aria-label={rotulo} value={m.isPending ? m.variables : valor} disabled={m.isPending} onChange={(e) => m.mutate(e.target.value)} className={cn(campo, "w-full max-w-full px-1.5 md:text-[13px]")}>
        {opcoes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {m.error && <p role="alert" className="mt-1 text-xs text-destructive">{mensagem(m.error)}.</p>}
    </div>
  );
}

function Presenca({ t }: { t: Terceira }) {
  const [texto, cor] = t.emUsoManual === false ? ["Oculta", "#7F7F7F"] : t.emUso ? [t.emUsoManual ? "Sempre no VAR" : "Na GMS agora", "#5DB534"] : ["Fora da GMS", "#B9B6A8"];
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium"><i className="size-2 rounded-full" style={{ background: cor }} />{texto}</span>;
}

const LOTE_CELULAR = 15;

function Terceiros({ maquinas }: { maquinas: Maquina[] }) {
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const ter = useTerceiras();
  const par = useQuery({ queryKey: QK_PARCEIROS, queryFn: listParceiros, retry: false });
  const faz = useQuery({ queryKey: ["fazendas-codigo"], queryFn: listFazendas });
  const [busca, setBusca] = useState("");
  const [parceiro, setParceiro] = useState("");
  const [soEmUso, setSoEmUso] = useState(false);
  const [mostrar, setMostrar] = useState(LOTE_CELULAR);

  const manualDe = useMemo(() => new Map(maquinas.map((m) => [m.serial, m.fazendaManual])), [maquinas]);
  const nomeFaz = useMemo(() => new Map((faz.data ?? []).map((f) => [f.sigla, f.nome])), [faz.data]);
  const opcParceiro = (par.data ?? []).map((p) => ({ value: p.codigo, label: p.nome }));
  const emUso = ter.lista.filter((t) => t.emUso).length;
  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return ordenarTerceiras(ter.lista.filter((t) => (!parceiro || t.parceiro === parceiro) && (!soEmUso || t.emUso)
      && (!q || `${t.maquina} ${t.nomeOriginal} ${t.serial} ${t.modelo} ${t.parceiroNome}`.toLowerCase().includes(q))));
  }, [ter.lista, busca, parceiro, soEmUso]);

  const selParceiro = (t: Terceira) => (
    <SelectMaquina rotulo={`Parceiro de ${t.maquina}`} valor={t.parceiro} podeEditar={podeEditar} opcoes={opcParceiro.length ? opcParceiro : [{ value: t.parceiro, label: t.parceiroNome }]}
      salvar={async (v) => { await definirParceiroMaquina(t.serial, v); if (!t.nomeManual && t.maquina !== t.nomeOriginal) await definirNomeMaquina(t.serial, ""); /* o nome genérico leva a sigla do parceiro novo */ }} />
  );
  const selFazenda = (t: Terceira) => {
    const manual = manualDe.get(t.serial) ?? null;
    return (
      <SelectMaquina rotulo={`Fazenda de ${t.maquina}`} valor={manual === false ? "" : t.fazenda} podeEditar={podeEditar} salvar={(v) => definirMaquinaFazenda(t.serial, v)}
        opcoes={[{ value: "", label: manual === false && t.fazenda ? `${nomeFaz.get(t.fazenda) ?? t.fazenda} (auto)` : "Automática" }, ...(faz.data ?? []).map((f) => ({ value: f.sigla, label: f.nome }))]} />
    );
  };
  const selUso = (t: Terceira) => (
    <SelectMaquina rotulo={`Mostrar ${t.maquina} no VAR`} valor={t.emUsoManual == null ? "auto" : t.emUsoManual ? "sempre" : "nunca"} podeEditar={podeEditar}
      salvar={(v) => definirUsoMaquina(t.serial, v === "auto" ? null : v === "sempre")} opcoes={[{ value: "auto", label: "Automático" }, { value: "sempre", label: "Sempre" }, { value: "nunca", label: "Nunca" }]} />
  );

  const colunas: Coluna<Terceira>[] = [
    { id: "maquina", titulo: "Nome no VAR", valor: (t) => t.maquina, celula: (t) => <NomeMaquina t={t} podeEditar={podeEditar} /> },
    { id: "modelo", titulo: "Modelo e série", valor: (t) => `${t.modelo} ${t.serial}`, celula: (t) => <><div>{t.modelo || "—"}</div><div className="text-xs text-muted-foreground">{semSerie(t.serial) ? "sem número de série" : t.serial}</div></> },
    { id: "parceiro", titulo: "Parceiro", valor: (t) => t.parceiroNome, celula: (t) => <div className="w-43">{selParceiro(t)}</div> },
    { id: "fazenda", titulo: "Fazenda", valor: (t) => t.fazenda, celula: (t) => <div className="w-40">{selFazenda(t)}</div> },
    { id: "uso", titulo: "Mostrar no VAR", valor: (t) => (t.emUso ? 1 : 0), celula: (t) => <div className="w-28 space-y-1">{selUso(t)}<Presenca t={t} /></div> },
    { id: "presenca", titulo: "Última vez", valor: (t) => t.ultimaPresenca, celula: (t) => <span className="whitespace-nowrap" title={t.ultimaPresenca ? undefined : "Nunca trabalhou na GMS"}>{dma(t.ultimaPresenca)}</span> },
    { id: "ha", titulo: "Hectares", alinhar: "right", valor: (t) => t.haTotal, celula: (t) => (t.haTotal > 0 ? <span title={`de ${dma(t.primeiraColheita)} a ${dma(t.ultimaColheita)}`}>{fmt(t.haTotal, 0)}</span> : "—") },
  ];

  if (ter.erro) return <p className="text-sm text-destructive">Não foi possível ler as máquinas de terceiros: {ter.erro.message}.</p>;
  const visiveis = lista.slice(0, mostrar);
  return (
    <div className="space-y-4">
      <div className="flex gap-2 rounded-lg border bg-card p-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-secondary" />
        <div className="space-y-1">
          <p>O nome dado aqui vale em <b>todos os relatórios, no painel e nos alertas</b>. Os hectares dos terceiros entram nos totais da GMS.</p>
          <p><b>Automático</b> mostra a máquina no VAR só enquanto ela trabalha em área da GMS (colhendo ou com o GPS dentro da fazenda) e, na primeira vez, já dá um nome genérico. <b>Sempre</b> e <b>Nunca</b> ignoram a posição. A fazenda <b>(auto)</b> também acompanha a máquina.</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto">
          <Search className="pointer-events-none absolute left-2.5 top-3 size-4 text-muted-foreground md:top-2" />
          <input value={busca} onChange={(e) => { setBusca(e.target.value); setMostrar(LOTE_CELULAR); }} placeholder="Buscar nome, série ou modelo" aria-label="Buscar máquina de terceiro" className={cn(campo, "w-full pl-8 sm:w-60")} />
        </div>
        <FiltroSelect valor={parceiro} onChange={(v) => { setParceiro(v); setMostrar(LOTE_CELULAR); }} todos="Todos os parceiros" opcoes={opcParceiro} className="h-10 md:h-8" />
        <button aria-pressed={soEmUso} onClick={() => setSoEmUso((v) => !v)} className={cn("inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm md:h-8", soEmUso ? "border-secondary bg-primary/20 font-medium text-secondary" : "bg-card")}>
          <i className="size-2 rounded-full bg-[#5DB534]" />Trabalhando na GMS agora<span className="tabular-nums text-muted-foreground">{emUso}</span>
        </button>
        {(busca || parceiro || soEmUso) && <button className="h-10 px-1 text-xs text-muted-foreground underline md:h-8" onClick={() => { setBusca(""); setParceiro(""); setSoEmUso(false); }}>Limpar filtros</button>}
      </div>

      {ter.carregando ? <p className="text-sm text-muted-foreground">Carregando…</p> : (
        <>
          <div className="hidden md:block">
            <Tabela colunas={colunas} linhas={lista} chave={(t) => t.serial} exportar="maquinas-de-terceiros" altura={620} vazio={soEmUso ? "Nenhuma máquina de terceiro em área da GMS agora." : "Nenhuma máquina com esses filtros."} />
          </div>
          <div className="space-y-3 md:hidden">
            {visiveis.map((t) => (
              <article key={t.serial} className="rounded-xl border bg-card p-3 shadow-sm">
                <NomeMaquina t={t} podeEditar={podeEditar} />
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground"><Presenca t={t} /><span>{t.ultimaPresenca ? `última vez ${dma(t.ultimaPresenca)}` : "nunca trabalhou aqui"}</span></div>
                <dl className="mt-2 grid grid-cols-[4.5rem_minmax(0,1fr)_auto] gap-x-3 text-sm">
                  <div className="min-w-0"><dt className="text-[11px] text-muted-foreground">Modelo</dt><dd>{t.modelo || "—"}</dd></div>
                  <div className="min-w-0"><dt className="text-[11px] text-muted-foreground">Série</dt><dd className="break-all text-xs leading-5">{semSerie(t.serial) ? "sem número" : t.serial}</dd></div>
                  <div><dt className="text-[11px] text-muted-foreground">Hectares</dt><dd>{t.haTotal > 0 ? fmt(t.haTotal, 0) : "—"}</dd></div>
                </dl>
                <div className="mt-3 space-y-2 border-t pt-3 text-sm">
                  {([["Parceiro", selParceiro(t)], ["Fazenda", selFazenda(t)], ["Mostrar no VAR", selUso(t)]] as const).map(([r, c]) => (
                    <div key={r} className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-2"><span className="text-xs text-muted-foreground">{r}</span>{c}</div>
                  ))}
                </div>
              </article>
            ))}
            {lista.length === 0 && <div className="rounded-xl border bg-card px-3 py-8 text-center text-sm text-muted-foreground">{soEmUso ? "Nenhuma máquina de terceiro em área da GMS agora." : "Nenhuma máquina com esses filtros."}</div>}
            {lista.length > visiveis.length && <button onClick={() => setMostrar((n) => n + LOTE_CELULAR)} className="h-11 w-full rounded-lg border bg-card text-sm font-medium text-secondary">Mostrar mais ({lista.length - visiveis.length})</button>}
          </div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Frota GMS
// ------------------------------------------------------------------------------------------------

type Situacao = "ativas" | "var" | "jd";
type MaquinaTipo = Maquina & { tipoPt: string };

export function FrotaGms({ frota, carregando, erro }: { frota: Maquina[]; carregando: boolean; erro: Error | null }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState("");
  const [semFazenda, setSemFazenda] = useState(false);
  const [situacao, setSituacao] = useState<Situacao>("ativas");
  const [mostrar, setMostrar] = useState(LOTE_CELULAR);
  /** máquina esperando a confirmação para arquivar */
  const [confirmar, setConfirmar] = useState<Maquina | null>(null);
  const [ultima, setUltima] = useState<{ m: Maquina; arquivou: boolean } | null>(null);

  const faz = useQuery({ queryKey: ["fazendas-codigo"], queryFn: listFazendas });
  const salvar = useMutation({
    mutationFn: (v: { serial: string; fazenda: string }) => definirMaquinaFazenda(v.serial, v.fazenda),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["maquinas"] });
      void qc.invalidateQueries({ queryKey: ["maquina-dia"] });
    },
  });
  const arquivar = useSalvarMaquina(async (v: { m: Maquina; arquivar: boolean }) => { await arquivarMaquina(v.m.serial, v.arquivar); setUltima({ m: v.m, arquivou: v.arquivar }); });

  const { classes, manual, faltaSql, tipoDe, tipoAutoDe } = useClassesMaquina();
  const salvarTipo = useMutation({
    mutationFn: (v: { serial: string; classe: string }) => definirClasseMaquina(v.serial, v.classe),
    onSuccess: () => void qc.invalidateQueries({ queryKey: QK_CLASSES }),
  });
  const lista = useMemo<MaquinaTipo[]>(() => frota.map((m) => ({ ...m, tipoPt: tipoDe({ serial: m.serial, nome: m.nome, modelo: m.modelo }) })), [frota, tipoDe]);
  const tipos = useMemo(() => classes.filter((c) => lista.some((m) => m.tipoPt === c.nome)).map((c) => c.nome), [lista, classes]);
  const naSituacao = (m: Maquina) => (situacao === "ativas" ? !m.arquivada : situacao === "var" ? !!m.arquivadaEm : m.arquivadaJd && !m.arquivadaEm);
  const filtrada = lista
    .filter(naSituacao)
    .filter((m) => !tipo || m.tipoPt === tipo)
    .filter((m) => !semFazenda || !m.fazenda)
    .filter((m) => !busca || (m.nome + m.serial + m.modelo).toLowerCase().includes(busca.toLowerCase()))
    .sort((a, b) => a.tipoPt.localeCompare(b.tipoPt, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  const pendentes = lista.filter((m) => !m.arquivada && !m.fazenda).length;
  const nVar = lista.filter((m) => m.arquivadaEm).length;

  const selTipo = (m: MaquinaTipo) => (
    <select value={manual[m.serial] ?? ""} disabled={faltaSql || salvarTipo.isPending} onChange={(e) => salvarTipo.mutate({ serial: m.serial, classe: e.target.value })}
      className={cn(campo, "w-full md:max-w-[13rem]")} aria-label={`Tipo de ${m.nome}`} title={manual[m.serial] ? "Tipo definido manualmente" : "Tipo automático, pelas regras de Tipos de máquina"}>
      <option value="">{tipoAutoDe({ serial: m.serial, nome: m.nome, modelo: m.modelo })} · automático</option>
      {classes.map((c) => <option key={c.codigo} value={c.codigo}>{c.nome}</option>)}
    </select>
  );
  const selFazenda = (m: MaquinaTipo) => (
    <select value={m.fazenda} disabled={salvar.isPending} onChange={(e) => salvar.mutate({ serial: m.serial, fazenda: e.target.value })} className={cn(campo, "w-full md:w-auto")} aria-label={`Fazenda de ${m.nome}`}>
      <option value="">— sem fazenda —</option>
      {(faz.data ?? []).map((f) => <option key={f.id} value={f.sigla}>{f.sigla} · {f.nome}</option>)}
    </select>
  );
  const btn = "inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border bg-card px-3 text-sm hover:bg-muted disabled:opacity-60 md:h-8 md:text-[13px]";
  const acao = (m: Maquina) => {
    if (m.arquivadaEm) return podeEditar ? <button className={btn} disabled={arquivar.isPending} onClick={() => arquivar.mutate({ m, arquivar: false })} aria-label={`Trazer de volta ${m.nome}`}><Undo2 className="size-3.5" />Trazer de volta</button> : null;
    if (m.arquivadaJd) return <span className="text-xs text-muted-foreground">Arquivada na John Deere</span>;
    return podeEditar ? <button className={btn} disabled={arquivar.isPending} onClick={() => setConfirmar(m)} aria-label={`Arquivar ${m.nome}`}><Archive className="size-3.5" />Arquivar</button> : null;
  };
  const quando = (m: Maquina) => (m.arquivadaEm ? `arquivada em ${new Date(m.arquivadaEm).toLocaleDateString("pt-BR", { timeZone: "America/Cuiaba" })}` : "");
  const vazio = situacao === "var" ? "Nenhuma máquina arquivada no VAR." : "Nenhuma máquina com esses filtros.";

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        A fazenda definida aqui é usada nos relatórios (Analisar Máquina e demais). Máquinas sem fazenda
        usam a fazenda do talhão trabalhado. O nome vem do Operations Center. Pendentes: <b>{pendentes}</b>
      </p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <input placeholder="Buscar nome, série ou modelo" aria-label="Buscar máquina" value={busca} onChange={(e) => { setBusca(e.target.value); setMostrar(LOTE_CELULAR); }} className={cn(campo, "w-full sm:w-60")} />
        <select value={tipo} aria-label="Tipo" onChange={(e) => { setTipo(e.target.value); setMostrar(LOTE_CELULAR); }} className={campo}>
          <option value="">Todos os tipos</option>
          {tipos.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={situacao} aria-label="Situação" onChange={(e) => { setSituacao(e.target.value as Situacao); setMostrar(LOTE_CELULAR); }} className={campo}>
          <option value="ativas">Ativas</option>
          <option value="var">Arquivadas no VAR ({nVar})</option>
          <option value="jd">Arquivadas na John Deere</option>
        </select>
        <label className="flex min-h-10 items-center gap-1.5 md:min-h-0"><input type="checkbox" checked={semFazenda} onChange={(e) => setSemFazenda(e.target.checked)} /> Sem fazenda</label>
      </div>
      {carregando && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {erro && <p className="text-sm text-destructive">Erro: {erro.message}</p>}
      {(salvar.error ?? salvarTipo.error ?? arquivar.error) && <p role="alert" className="text-sm text-destructive">Erro ao salvar: {((salvar.error ?? salvarTipo.error ?? arquivar.error) as Error).message}</p>}
      {ultima && !arquivar.error && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-primary/10 px-3 py-2 text-sm">
          <span><b>{ultima.m.nome}</b> {ultima.arquivou ? "foi arquivada." : "voltou para o VAR."}</span>
          {ultima.arquivou && <button className="min-h-10 font-medium text-secondary underline md:min-h-0" disabled={arquivar.isPending} onClick={() => arquivar.mutate({ m: ultima.m, arquivar: false })}>Desfazer</button>}
        </div>
      )}
      <div className="hidden overflow-x-auto rounded-lg border md:block">
        <table className="w-full text-sm">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}>
            <tr>{["Máquina", "Tipo", "Modelo", "Série", "Fazenda", "Arquivar"].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr>
          </thead>
          <tbody>
            {filtrada.map((m) => (
              <tr key={m.serial} className="border-t bg-card">
                <td className="whitespace-nowrap px-2 py-1">{m.nome}{quando(m) && <span className="block text-xs text-muted-foreground">{quando(m)}</span>}</td>
                <td className="px-2 py-1">{selTipo(m)}</td>
                <td className="px-2 py-1">{m.modelo}</td>
                <td className="px-2 py-1 text-xs">{m.serial}</td>
                <td className="px-2 py-1">{selFazenda(m)}</td>
                <td className="px-2 py-1">{acao(m)}</td>
              </tr>
            ))}
            {!carregando && filtrada.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">{vazio}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="space-y-3 md:hidden">
        {filtrada.slice(0, mostrar).map((m) => (
          <article key={m.serial} className="rounded-xl border bg-card p-3 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><div className="font-semibold text-secondary">{m.nome}</div><div className="break-all text-xs text-muted-foreground">{[m.modelo, m.serial, quando(m)].filter(Boolean).join(" · ")}</div></div>
              <div className="shrink-0">{acao(m)}</div>
            </div>
            <div className="mt-3 space-y-2 border-t pt-3 text-sm">
              {([["Tipo", selTipo(m)], ["Fazenda", selFazenda(m)]] as const).map(([r, c]) => <div key={r} className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-2"><span className="text-xs text-muted-foreground">{r}</span>{c}</div>)}
            </div>
          </article>
        ))}
        {!carregando && filtrada.length === 0 && <div className="rounded-xl border bg-card px-3 py-8 text-center text-sm text-muted-foreground">{vazio}</div>}
        {filtrada.length > mostrar && <button onClick={() => setMostrar((n) => n + LOTE_CELULAR)} className="h-11 w-full rounded-lg border bg-card text-sm font-medium text-secondary">Mostrar mais ({filtrada.length - mostrar})</button>}
      </div>

      <AlertDialog open={confirmar != null} onOpenChange={(a) => { if (!a) setConfirmar(null); }}>
        <AlertDialogContent className="w-[calc(100%-2rem)] rounded-xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Arquivar {confirmar?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>Ela sai das listas de máquinas, da Conectividade, dos alertas e das notificações do VAR. O trabalho já feito continua nos relatórios e nos totais. Nada muda na John Deere, e dá para trazer de volta quando quiser.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 md:h-9">Cancelar</AlertDialogCancel>
            <AlertDialogAction className="h-11 md:h-9" onClick={() => { if (confirmar) arquivar.mutate({ m: confirmar, arquivar: true }); }}>Arquivar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
