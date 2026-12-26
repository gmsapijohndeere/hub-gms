import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { listProdutosJd } from "@/lib/adubacao";
import {
  ATIVIDADES, CULTURAS_CADASTRO, haPt, invalidarAjustes, numeroPt, pedeCultura, pedeProduto, salvarLancamento, temDose, temProdutividade, validarLancamento, type LancamentoForm,
} from "@/lib/ajustes";
import { listProdutosRows, listVariedadesRows } from "@/lib/cadastros";
import { FAZENDAS } from "@/lib/filtros";
import { listOperadores } from "@/lib/operadores";
import { talhoesQuery } from "@/lib/queries";
import { QK_PARCEIROS, listParceiros } from "@/lib/terceiras";
import { CampoMaquina } from "./campo-maquina";
import { Campo, Pilulas, hojeCuiaba, somaDiasIso } from "./comum";

const NENHUMA = "__nenhuma__", GMS = "__gms__";

/** Lançamento à mão em uma folha lateral (no celular ocupa a tela). `inicial` nulo = fechado. */
export function FormLancamento({ inicial, onFechar }: { inicial: LancamentoForm | null; onFechar: () => void }) {
  return (
    <Sheet open={!!inicial} onOpenChange={(o) => !o && onFechar()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        {inicial && <Conteudo key={`${inicial.id ?? "novo"}|${inicial.dia}|${inicial.talhao}|${inicial.serial}|${inicial.substitui[0]?.operation_id ?? ""}`} inicial={inicial} onFechar={onFechar} />}
      </SheetContent>
    </Sheet>
  );
}

function Conteudo({ inicial, onFechar }: { inicial: LancamentoForm; onFechar: () => void }) {
  const qc = useQueryClient();
  const hoje = hojeCuiaba();
  const [f, setF] = useState<LancamentoForm>({ ...inicial, dia: inicial.dia || hoje });
  const [tentou, setTentou] = useState(false);
  const mudar = (p: Partial<LancamentoForm>) => setF((a) => ({ ...a, ...p }));
  const corrigindo = inicial.substitui.length > 0, editando = inicial.id != null;

  const talhoes = useQuery(talhoesQuery);
  const variedades = useQuery({ queryKey: ["variedades-rows"], queryFn: listVariedadesRows, enabled: pedeCultura(f.atividade), staleTime: 5 * 60_000, retry: false });
  const produtos = useQuery({ queryKey: ["produtos-rows"], queryFn: listProdutosRows, enabled: pedeProduto(f.atividade), staleTime: 5 * 60_000, retry: false });
  const operadores = useQuery({ queryKey: ["operadores-rows"], queryFn: listOperadores, staleTime: 5 * 60_000, retry: false });
  const parceiros = useQuery({ queryKey: QK_PARCEIROS, queryFn: listParceiros, enabled: f.atividade === "COLHEITA", retry: false });
  // o nome do produto na máquina (ex.: "KCL~17") vira o produto do cadastro pelo de-para já feito na adubação
  const depara = useQuery({ queryKey: ["produtos-jd"], queryFn: listProdutosJd, enabled: pedeProduto(f.atividade) && !!f.item && !f.produtoId, staleTime: 5 * 60_000, retry: false });

  const daFazenda = useMemo(() => (talhoes.data ?? []).filter((t) => t.fazendaId === f.fazenda && t.ativo && !/estrada/i.test(t.codigo)).sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })), [talhoes.data, f.fazenda]);
  const talhao = daFazenda.find((t) => t.codigo === f.talhao);
  const listaVar = useMemo(() => (variedades.data ?? []).filter((v) => v.cultura === f.cultura && (v.ativo || v.id === f.variedadeId)), [variedades.data, f.cultura, f.variedadeId]);
  const listaProd = useMemo(() => (produtos.data ?? []).filter((p) => p.ativo || p.id === f.produtoId), [produtos.data, f.produtoId]);
  const produtoSugerido = f.item && !f.produtoId
    ? (listaProd.find((p) => p.nome.trim().toLowerCase() === f.item.trim().toLowerCase())?.id ?? String((depara.data ?? []).find((d) => d.nomeJd === f.item)?.produtoId ?? "")) : "";
  const form: LancamentoForm = pedeProduto(f.atividade) && !f.produtoId && produtoSugerido ? { ...f, produtoId: produtoSugerido } : f;

  const erros = validarLancamento(form, hoje);
  const e = tentou ? erros : {};
  const ha = numeroPt(form.ha), horas = numeroPt(form.horas), litros = numeroPt(form.combustivel);
  const passaArea = !!talhao && talhao.areaRealHa > 0 && ha != null && ha > talhao.areaRealHa * 1.02;
  const contas = [ha && horas ? `${haPt(ha / horas)} ha/h` : "", ha && litros ? `${haPt(litros / ha)} L/ha` : ""].filter(Boolean).join(" · ");

  const salvar = useMutation({
    mutationFn: () => salvarLancamento(form),
    onSuccess: () => {
      toast.success(editando ? "Lançamento alterado." : corrigindo ? "Correção salva: vale o que você informou." : "Lançamento salvo. Já conta nos relatórios.");
      invalidarAjustes(qc); onFechar();
    },
  });
  const enviar = () => { setTentou(true); if (Object.keys(erros).length === 0) salvar.mutate(); };

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(ev) => { ev.preventDefault(); enviar(); }} noValidate>
      <SheetHeader className="border-b px-5 py-4 pr-12 text-left">
        <SheetTitle className="text-secondary">{editando ? "Editar lançamento" : corrigindo ? "Corrigir dado da máquina" : "Lançar dados à mão"}</SheetTitle>
        <SheetDescription>
          {corrigindo ? "Ao salvar, o registro da máquina sai da conta e vale o que você informar aqui." : "Para o que foi feito e a máquina não enviou. Conta nos relatórios e no VAR na hora."}
        </SheetDescription>
      </SheetHeader>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5">
        <Campo rotulo="O que foi feito?" erro={e.atividade}>
          <Pilulas rotulo="Atividade" valor={f.atividade} onChange={(v) => mudar({ atividade: v })} opcoes={ATIVIDADES.map((a) => ({ id: a.id as string, nome: a.nome }))} />
        </Campo>
        {pedeCultura(f.atividade) && (
          <Campo rotulo="Cultura" erro={e.cultura}>
            <Pilulas rotulo="Cultura" valor={f.cultura} onChange={(v) => mudar({ cultura: v, variedadeId: "" })} opcoes={CULTURAS_CADASTRO} />
          </Campo>
        )}

        <div className="grid grid-cols-2 gap-4">
          <Campo rotulo="Dia" htmlFor="lm-dia" erro={e.dia} className="col-span-2 sm:col-span-1">
            <div className="flex gap-2">
              <Input id="lm-dia" type="date" value={f.dia} max={hoje} onChange={(ev) => mudar({ dia: ev.target.value })} className="h-10 bg-card" />
              <Button type="button" variant="outline" className="h-10 shrink-0 px-3" onClick={() => mudar({ dia: f.dia === hoje ? somaDiasIso(hoje, -1) : hoje })}>{f.dia === hoje ? "Ontem" : "Hoje"}</Button>
            </div>
          </Campo>
          <div className="hidden sm:block" />
          <Lista id="lm-faz" rotulo="Fazenda" erro={e.fazenda} valor={f.fazenda} onChange={(v) => mudar({ fazenda: v, talhao: "" })} placeholder="Escolha" opcoes={FAZENDAS.map((x) => ({ id: x.codigo, nome: x.nome }))} />
          <Lista id="lm-tal" rotulo="Talhão" erro={e.talhao} valor={f.talhao} onChange={(v) => mudar({ talhao: v })} disabled={!f.fazenda}
            placeholder={!f.fazenda ? "Escolha a fazenda" : talhoes.isLoading ? "Carregando…" : "Escolha"}
            opcoes={daFazenda.map((t) => ({ id: t.codigo, nome: t.areaRealHa > 0 ? `${t.codigo} · ${haPt(t.areaRealHa)} ha` : t.codigo }))} />
        </div>

        <Campo rotulo="Máquina" htmlFor="lm-maq"
          dica={f.serial ? (corrigindo ? undefined : "Quando a máquina enviar o dado desse dia e talhão, ele entra no lugar deste lançamento.")
            : "Sem máquina: quando chegar dado de uma máquina nova desse dia e talhão, ele entra no lugar deste lançamento."}>
          <CampoMaquina id="lm-maq" valor={f.serial} nomeLivre={f.maquinaNome} rotuloVazio="Sem máquina definida" atividade={f.atividade} fazenda={f.fazenda} cultura={f.cultura}
            onChange={(serial) => mudar({ serial, maquinaNome: "" })} />
        </Campo>
        {f.atividade === "COLHEITA" && !f.serial && (
          <Lista id="lm-frota" rotulo="Quem colheu" valor={f.parceiro || GMS} onChange={(v) => mudar({ parceiro: v === GMS ? "" : v })} placeholder="Escolha"
            opcoes={[{ id: GMS, nome: "Frota GMS" }, ...(parceiros.data ?? []).filter((x) => x.ativo || x.codigo === f.parceiro).map((x) => ({ id: x.codigo, nome: x.nome }))]} />
        )}

        <div className="grid grid-cols-2 gap-4">
          <Numero id="lm-ha" rotulo="Hectares feitos" valor={f.ha} onChange={(v) => mudar({ ha: v })} erro={e.ha} sufixo="ha" obrigatorio />
          <Numero id="lm-horas" rotulo="Horas" valor={f.horas} onChange={(v) => mudar({ horas: v })} erro={e.horas} sufixo="h" />
          {passaArea && <p className="col-span-2 -mt-2 rounded-md bg-accent/30 px-3 py-2 text-xs font-medium">Passa da área do talhão ({haPt(talhao!.areaRealHa)} ha). Confira antes de salvar.</p>}
          <Numero id="lm-comb" rotulo="Combustível" valor={f.combustivel} onChange={(v) => mudar({ combustivel: v })} erro={e.combustivel} sufixo="L" />
          {temDose(f.atividade) && <Numero id="lm-dose" rotulo="Dose" valor={f.dose} onChange={(v) => mudar({ dose: v })} erro={e.dose} sufixo={f.atividade === "FERTILIZANTE" ? "kg/ha" : "L/ha"} />}
          {temProdutividade(f.atividade, f.cultura) && <Numero id="lm-sc" rotulo="Produtividade" valor={f.produtividadeSc} onChange={(v) => mudar({ produtividadeSc: v })} erro={e.produtividadeSc} sufixo="sc/ha" />}
          {contas && <p className="col-span-2 -mt-2 text-xs text-muted-foreground">Dá {contas}.</p>}
        </div>

        {pedeProduto(f.atividade) && (
          <Lista id="lm-prod" rotulo="Produto" erro={e.produtoId} valor={form.produtoId} onChange={(v) => mudar({ produtoId: v })} placeholder={produtos.isLoading ? "Carregando…" : "Escolha o produto"} opcoes={listaProd.map((p) => ({ id: p.id, nome: p.nome }))} />
        )}
        {pedeCultura(f.atividade) && f.cultura && (
          <Lista id="lm-var" rotulo="Variedade (opcional)" valor={f.variedadeId || NENHUMA} onChange={(v) => mudar({ variedadeId: v === NENHUMA ? "" : v })} placeholder="Escolha"
            opcoes={[{ id: NENHUMA, nome: f.item ? `Como a máquina registrou: ${f.item}` : "Não informar" }, ...listaVar.map((v) => ({ id: v.id, nome: v.nome }))]} />
        )}
        {f.atividade === "PULVERIZACAO" && (
          <Campo rotulo="Nº da OS ou produto (opcional)" htmlFor="lm-item"><Input id="lm-item" value={f.item} maxLength={80} onChange={(ev) => mudar({ item: ev.target.value })} placeholder="Ex.: 3240" className="h-10 bg-card" /></Campo>
        )}

        <Campo rotulo="Operador (opcional)" htmlFor="lm-op">
          <Input id="lm-op" list="lm-ops" value={f.operador} maxLength={80} onChange={(ev) => mudar({ operador: ev.target.value })} placeholder="Nome de quem operou" className="h-10 bg-card" autoComplete="off" />
          <datalist id="lm-ops">{(operadores.data ?? []).filter((o) => o.ativo).map((o) => <option key={o.id} value={o.nome} />)}</datalist>
        </Campo>
        <Campo rotulo="Observação (opcional)" htmlFor="lm-obs"><Textarea id="lm-obs" value={f.observacao} maxLength={300} rows={2} onChange={(ev) => mudar({ observacao: ev.target.value })} placeholder="Ex.: máquina sem sinal o dia todo" className="bg-card text-base md:text-sm" /></Campo>
      </div>

      <div className="border-t bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {salvar.error && <p className="mb-2 text-sm font-medium text-destructive">Não foi possível salvar: {(salvar.error as Error).message}</p>}
        {tentou && Object.keys(erros).length > 0 && <p className="mb-2 text-sm font-medium text-destructive">{Object.values(erros)[0]}</p>}
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={onFechar}>Cancelar</Button>
          <Button type="submit" variant="secondary" className="h-11 flex-1 sm:h-10" disabled={salvar.isPending}>{salvar.isPending ? "Salvando…" : editando ? "Salvar alteração" : corrigindo ? "Salvar correção" : "Salvar lançamento"}</Button>
        </div>
      </div>
    </form>
  );
}

export function Lista({ id, rotulo, valor, onChange, opcoes, placeholder, erro, dica, disabled = false }: {
  id: string; rotulo: string; valor: string; onChange: (v: string) => void; opcoes: { id: string; nome: string }[]; placeholder: string; erro?: string | undefined; dica?: string | undefined; disabled?: boolean;
}) {
  return (
    <Campo rotulo={rotulo} htmlFor={id} erro={erro} dica={dica}>
      <Select value={valor} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className="h-10 bg-card text-base md:text-sm"><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent className="max-h-72">{opcoes.map((o) => <SelectItem key={o.id} value={o.id} className="min-h-10 md:min-h-8">{o.nome}</SelectItem>)}</SelectContent>
      </Select>
    </Campo>
  );
}

function Numero({ id, rotulo, valor, onChange, erro, sufixo, obrigatorio = false }: { id: string; rotulo: string; valor: string; onChange: (v: string) => void; erro?: string | undefined; sufixo: string; obrigatorio?: boolean }) {
  return (
    <Campo rotulo={rotulo} htmlFor={id} erro={erro}>
      <div className="relative">
        <Input id={id} value={valor} inputMode="decimal" autoComplete="off" placeholder={obrigatorio ? "0,0" : "opcional"} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))} className="h-10 bg-card pr-14 tabular-nums" aria-invalid={!!erro} />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{sufixo}</span>
      </div>
    </Campo>
  );
}
