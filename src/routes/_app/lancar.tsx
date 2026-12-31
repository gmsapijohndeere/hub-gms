import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, Droplets, Pencil, Shovel, Sprout, Wheat, FlaskConical } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CampoMaquina } from "@/components/ajustes/campo-maquina";
import { BotaoConfirma, Campo, Pilulas, brDia, hojeCuiaba, quemPt, somaDiasIso } from "@/components/ajustes/comum";
import { Lista } from "@/components/ajustes/form-lancamento";
import { useAuth } from "@/hooks/use-auth";
import {
  ATIVIDADES, CULTURAS_CADASTRO, excluirLancamento, haPt, invalidarAjustes, lancamentoVazio, listLinhasAjuste, nomeAtividade, nomeCultura, numeroPt, pedeCultura, pedeProduto, salvarLancamento, temDose, textoPt, validarLancamento,
  type Atividade, type LancamentoForm,
} from "@/lib/ajustes";
import { listProdutosRows, listVariedadesRows } from "@/lib/cadastros";
import { useFiltros } from "@/lib/filtros";
import {
  GMS, MOTIVOS_LANCAMENTO, OUTRO, formDoLancamento, jaConta, juntarObservacao, listLancamentos, passaDoTalhao, podeLancar, quemDoLancamento, separarObservacao, situacaoLancamento, type Lancamento,
} from "@/lib/lancar";
import { talhoesQuery } from "@/lib/queries";
import { QK_PARCEIROS, listParceiros } from "@/lib/terceiras";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/lancar")({
  head: () => ({ meta: [{ title: "Lançar hectares — VAR GMS" }, { name: "description", content: "Lançamento de hectares quando a máquina ou o terceiro não enviou o dado." }] }),
  component: Lancar,
});

const ICONES: Record<Atividade, typeof Wheat> = { PLANTIO: Sprout, COLHEITA: Wheat, PULVERIZACAO: Droplets, FERTILIZANTE: FlaskConical, PREPARO_SOLO: Shovel };

function Passo({ n, titulo, children }: { n: number; titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <h2 className="flex items-center gap-2.5 text-base font-bold text-secondary"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-sm text-secondary-foreground">{n}</span>{titulo}</h2>
      {children}
    </section>
  );
}

function Lancar() {
  const { user } = useAuth();
  const filtros = useFiltros();
  const qc = useQueryClient();
  const hoje = hojeCuiaba();
  const fazendas = filtros.fazendas;
  const vazio = (p: Partial<LancamentoForm> = {}) => lancamentoVazio({ dia: hoje, fazenda: fazendas.length === 1 ? fazendas[0]!.codigo : filtros.fazenda, ...p });

  const [f, setF] = useState<LancamentoForm>(() => vazio());
  const [quem, setQuem] = useState(GMS);
  const [motivo, setMotivo] = useState("");
  const [busca, setBusca] = useState("");
  const [tentou, setTentou] = useState(false);
  const [salvo, setSalvo] = useState("");
  const topo = useRef<HTMLDivElement>(null);
  const mudar = (p: Partial<LancamentoForm>) => { setSalvo(""); setF((a) => ({ ...a, ...p })); };
  const pode = podeLancar(user);
  const limitado = user?.fazendas != null;

  const talhoes = useQuery(talhoesQuery);
  const parceiros = useQuery({ queryKey: QK_PARCEIROS, queryFn: listParceiros, enabled: pode, retry: false });
  const variedades = useQuery({ queryKey: ["variedades-rows"], queryFn: listVariedadesRows, enabled: pedeCultura(f.atividade), staleTime: 5 * 60_000, retry: false });
  const produtos = useQuery({ queryKey: ["produtos-rows"], queryFn: listProdutosRows, enabled: pedeProduto(f.atividade), staleTime: 5 * 60_000, retry: false });
  const existente = useQuery({ queryKey: ["lancar-existente", f.dia, f.fazenda, f.talhao], queryFn: () => listLinhasAjuste(f.dia, f.dia, { fazenda: f.fazenda, talhao: f.talhao }), enabled: pode && !!(f.dia && f.fazenda && f.talhao && f.atividade), retry: false });
  const lista = useQuery({ queryKey: ["lancamentos"], queryFn: listLancamentos, enabled: pode, retry: false });

  const daFazenda = useMemo(() => (talhoes.data ?? []).filter((t) => t.fazendaId === f.fazenda && t.ativo && !/estrada/i.test(t.codigo)).sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })), [talhoes.data, f.fazenda]);
  const talhao = daFazenda.find((t) => t.codigo === f.talhao);
  const area = talhao?.areaRealHa ?? 0;
  const achados = daFazenda.filter((t) => t.codigo.toLowerCase().replace(/\s/g, "").includes(busca.toLowerCase().replace(/\s/g, "")));
  const listaParceiros = (parceiros.data ?? []).filter((p) => p.ativo || p.codigo === f.parceiro);

  // o que vai para o banco: "quem fez" define parceiro e nome; o motivo entra na observação
  const form: LancamentoForm = {
    ...f,
    parceiro: quem === GMS || quem === OUTRO || f.serial ? "" : quem,
    maquinaNome: f.serial ? "" : quem === OUTRO ? f.maquinaNome : "",
    observacao: juntarObservacao(motivo, f.observacao),
  };
  const erros: Record<string, string | undefined> = { ...validarLancamento(form, hoje) };
  if (limitado && passaDoTalhao(f.ha, area)) erros["ha"] = `Passa da área do talhão (${haPt(area)} ha).`;
  if (quem === OUTRO && !f.serial && !f.maquinaNome.trim()) erros["maquinaNome"] = "Escreva o nome do terceiro.";
  if (!motivo && f.id == null) erros["observacao"] = "Diga por que está lançando.";
  const primeiroErro = Object.values(erros).find(Boolean);
  const e = tentou ? erros : {};
  const consta = f.atividade ? jaConta(existente.data ?? [], f.atividade, f.id) : 0;
  const ha = numeroPt(f.ha);

  const limpar = (p: Partial<LancamentoForm> = {}) => { setF(vazio(p)); setBusca(""); setTentou(false); };
  const salvar = useMutation({
    mutationFn: () => salvarLancamento(form),
    onSuccess: () => {
      const texto = `${haPt(ha ?? 0)} ha de ${nomeAtividade(form.atividade).toLowerCase()} no ${form.talhao}, ${brDia(form.dia)}`;
      setSalvo(f.id != null ? `Alterado: ${texto}.` : `Lançado: ${texto}.`);
      toast.success(f.id != null ? "Lançamento alterado." : "Lançado. Já conta no VAR.");
      // fica pronto para o próximo talhão do mesmo serviço
      limpar({ atividade: f.atividade, cultura: f.cultura, fazenda: f.fazenda, dia: f.dia, produtoId: f.produtoId, variedadeId: f.variedadeId, serial: f.serial, maquinaNome: f.maquinaNome });
      invalidarAjustes(qc);
      topo.current?.scrollIntoView({ behavior: "smooth" });
    },
  });
  const apagar = useMutation({
    mutationFn: excluirLancamento,
    onSuccess: (_, id) => { toast.success("Lançamento apagado."); if (f.id === id) { limpar(); setMotivo(""); setQuem(GMS); } invalidarAjustes(qc); },
    onError: (err) => toast.error(`Não foi possível apagar: ${(err as Error).message}`),
  });
  const enviar = () => { setTentou(true); if (!primeiroErro) salvar.mutate(); };
  const alterar = (l: Lancamento) => {
    const { motivo: m, obs } = separarObservacao(l.observacao);
    setF({ ...formDoLancamento(l), observacao: obs }); setMotivo(m); setQuem(quemDoLancamento(l)); setTentou(false); setSalvo(""); setBusca("");
    topo.current?.scrollIntoView({ behavior: "smooth" });
  };

  if (!pode) return <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">Seu acesso é só de consulta.</p>;

  return (
    <div className="mx-auto max-w-2xl" ref={topo}>
      <PageHeader title="Lançar hectares" description="Para quando o terceiro está sem sinal ou a máquina não enviou o dado." />
      {salvo && (
        <div role="status" className="mb-4 flex items-start gap-3 rounded-xl border-2 border-primary bg-primary/10 p-4">
          <CheckCircle2 className="size-6 shrink-0 text-secondary" />
          <div><p className="font-semibold text-secondary">{salvo}</p><p className="text-sm text-muted-foreground">Já conta no VAR. Para lançar outro talhão, é só escolher abaixo.</p></div>
        </div>
      )}
      {f.id != null && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent bg-accent/30 px-4 py-3 text-sm font-medium">
          Alterando um lançamento.<Button type="button" variant="outline" size="sm" onClick={() => { limpar(); setMotivo(""); setQuem(GMS); }}>Cancelar alteração</Button>
        </div>
      )}

      <form className="space-y-4" noValidate onSubmit={(ev) => { ev.preventDefault(); enviar(); }}>
        <Passo n={1} titulo="O que foi feito?">
          <div role="radiogroup" aria-label="Operação" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {ATIVIDADES.map((a) => {
              const I = ICONES[a.id], on = f.atividade === a.id;
              return (
                <button key={a.id} type="button" role="radio" aria-checked={on} onClick={() => mudar({ atividade: a.id, cultura: "", variedadeId: "", produtoId: "", item: "" })}
                  className={cn("flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-lg border-2 px-1 text-center text-sm font-semibold", on ? "border-secondary bg-secondary text-secondary-foreground" : "bg-background hover:bg-muted")}>
                  <I className="size-6" />{a.nome}
                </button>
              );
            })}
          </div>
          {e["atividade"] && <p className="text-xs font-medium text-destructive">{e["atividade"]}</p>}
          {pedeCultura(f.atividade) && (
            <Campo rotulo="Cultura" erro={e["cultura"]}><Pilulas rotulo="Cultura" valor={f.cultura} onChange={(v) => mudar({ cultura: v, variedadeId: "" })} opcoes={CULTURAS_CADASTRO} /></Campo>
          )}
          {pedeProduto(f.atividade) && (
            <Lista id="lc-prod" rotulo="Produto" erro={e["produtoId"]} valor={f.produtoId} onChange={(v) => mudar({ produtoId: v })} placeholder={produtos.isLoading ? "Carregando…" : "Escolha o produto"}
              opcoes={(produtos.data ?? []).filter((p) => p.ativo || p.id === f.produtoId).map((p) => ({ id: p.id, nome: p.nome }))} />
          )}
        </Passo>

        <Passo n={2} titulo="Onde?">
          {fazendas.length > 1 && (
            <Campo rotulo="Fazenda" erro={e["fazenda"]}><Pilulas rotulo="Fazenda" valor={f.fazenda} onChange={(v) => { mudar({ fazenda: v, talhao: "" }); setBusca(""); }} opcoes={fazendas.map((x) => ({ id: x.codigo, nome: x.nome }))} /></Campo>
          )}
          {f.talhao ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border-2 border-secondary bg-primary/10 px-3 py-2">
              <div><p className="text-lg font-bold text-secondary">{f.talhao}</p><p className="text-xs text-muted-foreground">{area > 0 ? `${haPt(area)} ha no cadastro` : "sem área no cadastro"}</p></div>
              <Button type="button" variant="outline" className="h-10" onClick={() => mudar({ talhao: "" })}>Trocar talhão</Button>
            </div>
          ) : (
            <Campo rotulo="Talhão" erro={e["talhao"]}>
              {!f.fazenda ? <p className="text-sm text-muted-foreground">Escolha a fazenda para ver os talhões.</p> : (
                <>
                  <Input value={busca} onChange={(ev) => setBusca(ev.target.value)} placeholder="Buscar talhão, ex.: 12" aria-label="Buscar talhão" className="h-11 bg-background" />
                  <div className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto overscroll-contain pt-1 sm:grid-cols-4">
                    {achados.map((t) => (
                      <button key={t.id} type="button" onClick={() => mudar({ talhao: t.codigo })} className="min-h-14 rounded-lg border bg-background px-1 text-sm font-semibold hover:bg-muted">
                        {t.codigo}<span className="block text-xs font-normal text-muted-foreground">{t.areaRealHa > 0 ? `${haPt(t.areaRealHa, 0)} ha` : "—"}</span>
                      </button>
                    ))}
                  </div>
                  {!talhoes.isLoading && achados.length === 0 && <p className="text-sm text-muted-foreground">Nenhum talhão com esse nome.</p>}
                </>
              )}
            </Campo>
          )}
        </Passo>

        <Passo n={3} titulo="Quando e quantos hectares?">
          <Campo rotulo="Dia" htmlFor="lc-dia" erro={e["dia"]}>
            <div className="flex flex-wrap gap-2">
              <Pilulas rotulo="Dia" valor={f.dia === hoje ? "h" : f.dia === somaDiasIso(hoje, -1) ? "o" : ""} onChange={(v) => mudar({ dia: v === "h" ? hoje : somaDiasIso(hoje, -1) })} opcoes={[{ id: "h", nome: "Hoje" }, { id: "o", nome: "Ontem" }]} />
              <Input id="lc-dia" type="date" value={f.dia} max={hoje} onChange={(ev) => mudar({ dia: ev.target.value })} className="h-10 w-auto bg-background" />
            </div>
          </Campo>
          <Campo rotulo="Hectares feitos nesse dia" htmlFor="lc-ha" erro={e["ha"]}>
            <div className="flex items-stretch gap-2">
              <div className="relative flex-1">
                <Input id="lc-ha" value={f.ha} inputMode="decimal" autoComplete="off" placeholder="0,0" onChange={(ev) => mudar({ ha: ev.target.value.replace(/[^\d.,]/g, "") })} className="h-14 bg-background pr-10 text-2xl font-bold tabular-nums md:text-2xl" />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">ha</span>
              </div>
              {area > 0 && <Button type="button" variant="outline" className="h-14 whitespace-normal px-3 text-xs" onClick={() => mudar({ ha: textoPt(area) })}>Talhão todo<br />{haPt(area)} ha</Button>}
            </div>
          </Campo>
          {consta >= 0.1 && (
            <p className="rounded-md border border-accent bg-accent/30 px-3 py-2 text-sm font-medium">
              Atenção: já constam {haPt(consta)} ha de {nomeAtividade(f.atividade).toLowerCase()} no {f.talhao} em {brDia(f.dia)}. Lance só o que falta.
            </p>
          )}
        </Passo>

        <Passo n={4} titulo="Quem fez e por quê?">
          <Campo rotulo="Quem fez">
            <Pilulas rotulo="Quem fez" valor={quem} onChange={(v) => { setQuem(v); mudar({ serial: "", maquinaNome: "" }); }}
              opcoes={[{ id: GMS, nome: "Frota GMS" }, ...listaParceiros.map((p) => ({ id: p.codigo, nome: p.nome })), { id: OUTRO, nome: "Outro terceiro" }]} />
          </Campo>
          {quem === OUTRO && (
            <Campo rotulo="Nome do terceiro ou da máquina" htmlFor="lc-nome" erro={e["maquinaNome"]}><Input id="lc-nome" value={f.maquinaNome} maxLength={80} onChange={(ev) => mudar({ maquinaNome: ev.target.value })} className="h-10 bg-background" /></Campo>
          )}
          {quem !== OUTRO && (
            <Campo rotulo="Máquina (opcional)" htmlFor="lc-maq" dica={f.serial ? "Informe o total que essa máquina fez nesse talhão no dia." : undefined}>
              <CampoMaquina id="lc-maq" valor={f.serial} rotuloVazio="Não sei ou não importa" atividade={f.atividade} fazenda={f.fazenda} cultura={f.cultura} onChange={(serial) => mudar({ serial })} />
            </Campo>
          )}
          <Campo rotulo="Por que está lançando?" erro={e["observacao"]}>
            <Pilulas rotulo="Motivo" valor={motivo} onChange={(v) => { setSalvo(""); setMotivo(v); }} opcoes={MOTIVOS_LANCAMENTO.map((m) => ({ id: m as string, nome: m }))} />
          </Campo>
          <details className="rounded-lg border bg-background">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-secondary">Mais detalhes (opcional)</summary>
            <div className="space-y-4 border-t p-3">
              <Campo rotulo="Operador" htmlFor="lc-op"><Input id="lc-op" value={f.operador} maxLength={80} onChange={(ev) => mudar({ operador: ev.target.value })} className="h-10 bg-card" /></Campo>
              <Campo rotulo="Horas trabalhadas no dia" htmlFor="lc-h" erro={e["horas"]}><Input id="lc-h" inputMode="decimal" value={f.horas} onChange={(ev) => mudar({ horas: ev.target.value.replace(/[^\d.,]/g, "") })} className="h-10 bg-card" /></Campo>
              {temDose(f.atividade) && <Campo rotulo={f.atividade === "FERTILIZANTE" ? "Dose (kg/ha)" : "Dose (L/ha)"} htmlFor="lc-dose" erro={e["dose"]}><Input id="lc-dose" inputMode="decimal" value={f.dose} onChange={(ev) => mudar({ dose: ev.target.value.replace(/[^\d.,]/g, "") })} className="h-10 bg-card" /></Campo>}
              {pedeCultura(f.atividade) && f.cultura && (
                <Lista id="lc-var" rotulo="Variedade" valor={f.variedadeId} onChange={(v) => mudar({ variedadeId: v })} placeholder="Escolha" opcoes={(variedades.data ?? []).filter((v) => v.cultura === f.cultura && (v.ativo || v.id === f.variedadeId)).map((v) => ({ id: v.id, nome: v.nome }))} />
              )}
              <Campo rotulo="Observação" htmlFor="lc-obs"><Textarea id="lc-obs" value={f.observacao} maxLength={250} rows={2} onChange={(ev) => mudar({ observacao: ev.target.value })} className="bg-card text-base md:text-sm" /></Campo>
            </div>
          </details>
        </Passo>

        {salvar.error && <p className="text-sm font-medium text-destructive">Não foi possível salvar: {(salvar.error as Error).message}</p>}
        {tentou && primeiroErro && <p className="text-sm font-medium text-destructive">{primeiroErro}</p>}
        <Button type="submit" variant="secondary" className="h-14 w-full text-base font-bold" disabled={salvar.isPending}>
          {salvar.isPending ? "Salvando…" : f.id != null ? "Salvar alteração" : ha && !Number.isNaN(ha) && f.talhao ? `Lançar ${haPt(ha)} ha no ${f.talhao}` : "Lançar hectares"}
        </Button>
      </form>

      <section className="mt-8">
        <h2 className="mb-2 text-base font-bold text-secondary">Lançamentos feitos</h2>
        {lista.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        {lista.error && <p className="text-sm text-destructive">Erro: {(lista.error as Error).message}</p>}
        {lista.data?.length === 0 && <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">Nada lançado nos últimos 120 dias.</p>}
        <ul className="space-y-2">
          {(lista.data ?? []).map((l) => {
            const sit = situacaoLancamento(l);
            const quemFez = l.parceiro ? (parceiros.data ?? []).find((p) => p.codigo === l.parceiro)?.nome ?? l.parceiro : l.maquina || "Frota GMS";
            return (
              <li key={l.id} className="rounded-xl border bg-card p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-secondary">{l.talhao} · {nomeAtividade(l.atividade)}{l.cultura ? ` de ${nomeCultura(l.cultura).toLowerCase()}` : ""}</p>
                    <p className="text-xs text-muted-foreground">{brDia(l.dia)} · {quemFez} · lançado por {quemPt(l.criadoPor)}</p>
                    {l.observacao && <p className="text-xs text-muted-foreground">{l.observacao}</p>}
                  </div>
                  <p className="whitespace-nowrap text-lg font-bold tabular-nums">{haPt(l.ha)} ha</p>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium"><span className="size-2 rounded-full" style={{ background: sit.cor }} />{sit.texto}</span>
                  {l.podeAlterar && (
                    <span className="flex gap-2">
                      <Button type="button" variant="outline" className="h-10 text-xs md:h-8" onClick={() => alterar(l)}><Pencil className="mr-1 size-3.5" />Alterar</Button>
                      <BotaoConfirma confirmar="Toque de novo para apagar" disabled={apagar.isPending} onConfirmar={() => apagar.mutate(l.id)}>Apagar</BotaoConfirma>
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
