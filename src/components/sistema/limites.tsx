import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Painel, dm } from "@/components/gms/kit";
import { COR_NIVEL, useUso, useUsoDias, type Uso } from "@/lib/uso";
import { cn } from "@/lib/utils";
import { ChipNivel, fmtUso, haTempo, marcasEixo } from "./pecas";

const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: v < 10 ? 1 : 0 })}%`;

/** Tamanho (banco, mapas guardados): vale o valor de agora, não a soma do ciclo. */
const EH_TAMANHO = new Set(["banco_mb", "arquivos_mb"]);

function Medidor({ u, extra }: { u: Uso; extra?: string | undefined }) {
  const banco = EH_TAMANHO.has(u.metrica);
  const semMedida = !u.atualizadoEm;
  const valor = (v: number) => fmtUso(v, u.unidade === "MB" ? "MB" : ""); // "18,4 mil de 500 mil chamadas": a unidade aparece uma vez só
  return (
    <div className="rounded-xl border p-4">
      <div className="flex items-start justify-between gap-2"><h3 className="text-sm font-semibold text-secondary">{u.nome}</h3>{!semMedida && <ChipNivel nivel={u.nivel} />}</div>
      <div className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-secondary">
        {semMedida ? "—" : valor(banco ? u.atual : u.usado)}<span className="ml-1.5 text-sm font-medium text-muted-foreground">de {fmtUso(u.limite, u.unidade)}</span>
      </div>
      <div className="relative mt-3 h-3 overflow-hidden rounded-full bg-muted" role="meter" aria-label={u.nome} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, u.pct)}>
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(u.pct, semMedida ? 0 : 1))}%`, background: COR_NIVEL[u.nivel] }} />
        {[70, 85].map((m) => <i key={m} className="absolute inset-y-0 w-px bg-foreground/50" style={{ left: `${m}%` }} />)}
      </div>
      <div className="relative mt-1 h-4 text-[11px] text-muted-foreground"><span>{pct(u.pct)} usado</span><span className="absolute -translate-x-1/2" style={{ left: "70%" }}>70</span><span className="absolute -translate-x-1/2" style={{ left: "85%" }}>85</span></div>
      <p className="mt-2 text-xs text-muted-foreground">
        {semMedida ? "A medição começa quando as telas do VAR voltarem a ser usadas."
          : <>No ritmo atual chega a <b className={u.projecaoPct >= 85 ? "text-destructive" : "text-foreground"}>{valor(u.projecao)} ({pct(u.projecaoPct)})</b> até a virada.</>}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{u.descricao}.{extra ? ` ${extra}` : ""}{!semMedida && ` Medido ${haTempo(u.atualizadoEm)}.`}</p>
    </div>
  );
}

const ORDEM_GRAF = ["saida_mb", "funcoes", "banco_mb", "arquivos_mb"];
const NOME_GRAF: Record<string, string> = { saida_mb: "Saída", funcoes: "Funções", banco_mb: "Banco", arquivos_mb: "Mapas" };

export function Limites() {
  const uso = useUso();
  const dias = useUsoDias();
  const [metrica, setMetrica] = useState("saida_mb");
  const lista = uso.data ?? [];
  const u = lista.find((x) => x.metrica === metrica);
  const serie = useMemo(() => (dias.data ?? []).filter((d) => d.metrica === metrica).map((d) => ({ dia: dm(d.dia), valor: d.valor })), [dias.data, metrica]);
  const cabePorDia = u && !EH_TAMANHO.has(metrica) ? u.limite / 30 : null;
  // quanto da saída de dados do ciclo foi mapa de operação (arquivo da John Deere e mapa guardado)
  const saida = lista.find((x) => x.metrica === "saida_mb");
  const mapasMb = useMemo(() => (saida ? (dias.data ?? []).filter((d) => d.metrica === "saida_mapas_mb" && d.dia >= saida.cicloIni && d.dia < saida.cicloFim).reduce((t, d) => t + d.valor, 0) : 0), [dias.data, saida]);
  const maior = Math.max(0, ...serie.map((x) => x.valor));
  const comLinha = cabePorDia != null && maior > cabePorDia * 0.4; // longe do limite a linha só achataria as barras
  const marcas = marcasEixo(comLinha ? Math.max(maior, cabePorDia) : maior);

  return (
    <Painel titulo="Limites do Supabase" acoes={lista[0] && <span className="text-xs text-muted-foreground">ciclo de {dm(lista[0].cicloIni)} · vira em <b className="text-foreground">{dm(lista[0].cicloFim)}</b></span>}>
      {uso.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : uso.error ? <p className="text-sm text-destructive">Não foi possível ler os limites: {(uso.error as Error).message}.</p> : (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{lista.map((x) => <Medidor key={x.metrica} u={x} extra={x.metrica === "saida_mb" && mapasMb >= 0.05 ? `Mapas de operação: ${fmtUso(mapasMb, "MB")} deste total.` : undefined} />)}</div>
          <p className="text-sm text-muted-foreground">O VAR avisa quando um limite chega a 70% e de novo em 85%. Com a saída de dados em 85%, as telas entram sozinhas em modo econômico e passam a atualizar a cada 10 minutos.</p>
          <div className="rounded-xl border p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-secondary">Consumo por dia</h3>
              <div className="inline-flex rounded-lg border p-1">
                {ORDEM_GRAF.map((m) => { const x = lista.find((y) => y.metrica === m); return x ? (
                  <button key={m} aria-pressed={m === metrica} onClick={() => setMetrica(m)} className={cn("h-10 rounded-md px-3 text-xs font-medium md:h-7", m === metrica ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground")}>{NOME_GRAF[m]}</button>) : null; })}
              </div>
            </div>
            {serie.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">{dias.isLoading ? "Carregando…" : "Ainda sem medição desta quantidade."}</p> : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={serie} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#E4E2D6" vertical={false} />
                  <XAxis dataKey="dia" tick={{ fontSize: 11, fill: "#6B6B60" }} stroke="#CFCABB" minTickGap={16} />
                  <YAxis tick={{ fontSize: 11, fill: "#6B6B60" }} stroke="#CFCABB" width={60} ticks={marcas} domain={[0, marcas[marcas.length - 1]!]} tickFormatter={(v: number) => fmtUso(v, metrica === "funcoes" ? "" : "MB").replace(" ", "\u00a0")} />
                  <Tooltip cursor={{ fill: "rgba(62,89,35,0.06)" }} formatter={(v: number) => [fmtUso(v, u?.unidade ?? ""), u?.nome ?? ""]} labelFormatter={(d: string) => `Dia ${d}`} />
                  {comLinha && <ReferenceLine y={cabePorDia} stroke="#C23B22" strokeDasharray="5 4" />}
                  <Bar dataKey="valor" fill="#5DB534" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            )}
            {cabePorDia != null && serie.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Cabem em média <b className="text-foreground">{fmtUso(cabePorDia, u!.unidade)} por dia</b>{comLinha ? " (linha tracejada)" : ""} sem passar do limite do ciclo.</p>}
          </div>
        </div>
      )}
    </Painel>
  );
}
