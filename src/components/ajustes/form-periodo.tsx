import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { ATIVIDADES, CULTURAS_CADASTRO, descartarPeriodo, erroPeriodo, haPt, invalidarAjustes, podeTirarMotor, previaPeriodo, type CriterioPeriodo } from "@/lib/ajustes";
import { FAZENDAS } from "@/lib/filtros";
import { talhoesQuery } from "@/lib/queries";
import { CampoMaquina } from "./campo-maquina";
import { Campo, CampoMotivo, Pilulas, hojeCuiaba, somaDiasIso } from "./comum";
import { Lista } from "./form-lancamento";

const TODAS = "__todas__";
const vazio = (v: string) => (v === TODAS ? "" : v);

/** Regra de período: tudo que casar sai da conta, inclusive o que chegar depois. */
export function FormPeriodo({ aberto, fazendaInicial, onFechar }: { aberto: boolean; fazendaInicial: string; onFechar: () => void }) {
  return (
    <Sheet open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        {aberto && <Conteudo fazendaInicial={fazendaInicial} onFechar={onFechar} />}
      </SheetContent>
    </Sheet>
  );
}

function Conteudo({ fazendaInicial, onFechar }: { fazendaInicial: string; onFechar: () => void }) {
  const qc = useQueryClient();
  const hoje = hojeCuiaba();
  const [c, setC] = useState<CriterioPeriodo>({ ini: somaDiasIso(hoje, -6), fim: hoje, fazenda: fazendaInicial, talhao: "", atividade: "", cultura: "", serial: "" });
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");
  const [motor, setMotor] = useState(true);
  const [tentou, setTentou] = useState(false);
  const mudar = (p: Partial<CriterioPeriodo>) => setC((a) => ({ ...a, ...p }));

  const talhoes = useQuery(talhoesQuery);
  const daFazenda = useMemo(() => (talhoes.data ?? []).filter((t) => t.fazendaId === c.fazenda && t.ativo && !/estrada/i.test(t.codigo)).sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })), [talhoes.data, c.fazenda]);
  const erro = erroPeriodo(c);
  const comMotor = podeTirarMotor(c);

  // a prévia espera a pessoa parar de mexer
  const [calma, setCalma] = useState(c);
  useEffect(() => { const t = setTimeout(() => setCalma(c), 400); return () => clearTimeout(t); }, [c]);
  const previa = useQuery({ queryKey: ["ajuste-previa", calma], queryFn: () => previaPeriodo(calma), enabled: !erroPeriodo(calma), staleTime: 60_000, retry: false });

  const salvar = useMutation({
    mutationFn: () => descartarPeriodo({ ...c, incluiMotor: comMotor && motor, motivo, observacao: obs.trim() }),
    onSuccess: () => { toast.success("Período fora da conta. Para desfazer, abra Períodos fora da conta."); invalidarAjustes(qc); onFechar(); },
  });
  const enviar = () => { setTentou(true); if (!erro && motivo) salvar.mutate(); };

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); enviar(); }} noValidate>
      <SheetHeader className="border-b px-5 py-4 pr-12 text-left">
        <SheetTitle className="text-secondary">Não contar um período</SheetTitle>
        <SheetDescription>Para testes, manutenção e dados errados de vários dias. Vale também para o que a máquina enviar depois.</SheetDescription>
      </SheetHeader>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5">
        <div className="grid grid-cols-2 gap-4">
          <Campo rotulo="De" htmlFor="pp-de"><Input id="pp-de" type="date" value={c.ini} onChange={(e) => mudar({ ini: e.target.value })} className="h-10 bg-card" /></Campo>
          <Campo rotulo="Até" htmlFor="pp-ate"><Input id="pp-ate" type="date" value={c.fim} min={c.ini} onChange={(e) => mudar({ fim: e.target.value })} className="h-10 bg-card" /></Campo>
        </div>
        <Campo rotulo="Qual operação?">
          <Pilulas rotulo="Atividade" valor={c.atividade || TODAS} onChange={(v) => mudar({ atividade: vazio(v) })} opcoes={[{ id: TODAS, nome: "Todas" }, ...ATIVIDADES.map((a) => ({ id: a.id as string, nome: a.nome }))]} />
        </Campo>
        <div className="grid grid-cols-2 gap-4">
          <Lista id="pp-faz" rotulo="Fazenda" valor={c.fazenda || TODAS} onChange={(v) => mudar({ fazenda: vazio(v), talhao: "" })} placeholder="Todas" opcoes={[{ id: TODAS, nome: "Todas" }, ...FAZENDAS.map((x) => ({ id: x.codigo, nome: x.nome }))]} />
          <Lista id="pp-tal" rotulo="Talhão" valor={c.talhao || TODAS} onChange={(v) => mudar({ talhao: vazio(v) })} disabled={!c.fazenda} placeholder="Todos" opcoes={[{ id: TODAS, nome: "Todos" }, ...daFazenda.map((t) => ({ id: t.codigo, nome: t.codigo }))]} />
          {(c.atividade === "PLANTIO" || c.atividade === "COLHEITA") && (
            <Lista id="pp-cul" rotulo="Cultura" valor={c.cultura || TODAS} onChange={(v) => mudar({ cultura: vazio(v) })} placeholder="Todas" opcoes={[{ id: TODAS, nome: "Todas" }, ...CULTURAS_CADASTRO]} />
          )}
        </div>
        <Campo rotulo="Máquina" htmlFor="pp-maq">
          <CampoMaquina id="pp-maq" valor={c.serial} rotuloVazio="Todas as máquinas" atividade={c.atividade} fazenda={c.fazenda} cultura={c.cultura} onChange={(serial) => mudar({ serial })} />
        </Campo>
        <CampoMotivo onChange={setMotivo} erro={tentou && !motivo ? "Escolha o motivo." : undefined} />
        {comMotor && (
          <label className="flex min-h-10 cursor-pointer items-start gap-3 text-sm">
            <Switch checked={motor} onCheckedChange={setMotor} className="mt-0.5" />
            <span>Tirar também as horas de motor<span className="block text-xs text-muted-foreground">Esses dias não entram na utilização nem na eficiência {c.serial ? "da máquina" : "das colheitadeiras"}.</span></span>
          </label>
        )}
        <Campo rotulo="Observação (opcional)" htmlFor="pp-obs"><Input id="pp-obs" value={obs} maxLength={200} onChange={(e) => setObs(e.target.value)} className="h-10 bg-card" /></Campo>

        <div className="rounded-lg border bg-muted/60 p-4" aria-live="polite">
          {erro ? <p className="text-sm text-muted-foreground">{erro}</p>
            : previa.error ? <p className="text-sm text-destructive">Não foi possível calcular: {(previa.error as Error).message}</p>
            : !previa.data ? <p className="text-sm text-muted-foreground">Calculando o que sai da conta…</p>
            : (
              <>
                <p className="text-sm">{previa.data.linhas > 0 ? <>Saem agora <b className="text-lg text-secondary">{haPt(previa.data.ha)} ha</b> em {previa.data.linhas} {previa.data.linhas === 1 ? "linha" : "linhas"} e {previa.data.talhoes} {previa.data.talhoes === 1 ? "talhão" : "talhões"}.</> : <b>Nenhum dado conta nesse período hoje.</b>}</p>
                <p className="mt-1 text-xs text-muted-foreground">O que chegar depois com data nesse período também fica fora.</p>
              </>
            )}
        </div>
      </div>

      <div className="border-t bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {salvar.error && <p className="mb-2 text-sm font-medium text-destructive">Não foi possível salvar: {(salvar.error as Error).message}</p>}
        {tentou && (erro || !motivo) && <p className="mb-2 text-sm font-medium text-destructive">{erro || "Escolha o motivo."}</p>}
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={onFechar}>Cancelar</Button>
          <Button type="submit" variant="secondary" className="h-11 flex-1 sm:h-10" disabled={salvar.isPending}>{salvar.isPending ? "Salvando…" : "Não contar o período"}</Button>
        </div>
      </div>
    </form>
  );
}
