import type { ResumoGraves } from "@/lib/alertas-tv";
import { figuraDe } from "@/lib/icones-relatorio";
import { nomeMaquina } from "@/lib/painel-tv";
import { Cartao, FiguraTv, Grande, LARANJA, LINHA, VERDE, VERMELHO, Vazio, dm, nomeFaz } from "./pecas-tv";

const vezes = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
/** Alertas vermelhos: os últimos, com o que fazer, e o histórico de 30 dias. */
export function SlideAlertas({ r, carregando, erro, quando }: { r: ResumoGraves; carregando: boolean; erro: boolean; quando: (iso: string) => string }) {
  const n = (v: number) => (carregando || erro ? "—" : v), cor = (v: number, c: string) => (carregando || erro ? undefined : v ? c : VERDE);
  const max = Math.max(1, ...r.dias.map((d) => d.registros)), pior = r.maquinas[0];
  const vazio = carregando ? "Carregando…" : erro ? "Sem conexão com os alertas. O painel tenta de novo sozinho." : "Nenhum alerta vermelho nos últimos 30 dias.";
  const maqs = (v: number) => (carregando || erro ? undefined : v ? `em ${vezes(v, "máquina", "máquinas")}` : "nenhuma máquina");
  return (
    <div className="grid h-full grid-rows-[auto_1fr] gap-6">
      <div className="grid grid-cols-4 gap-6">
        <Grande titulo="Últimas 24 horas" valor={n(r.h24)} sub={maqs(r.h24Maquinas)} cor={cor(r.h24, VERMELHO)} />
        <Grande titulo="Últimos 7 dias" valor={n(r.d7)} sub={maqs(r.d7Maquinas)} cor={cor(r.d7, LARANJA)} />
        <Grande titulo="Últimos 30 dias" valor={n(r.d30)} sub={maqs(r.d30Maquinas)} />
        <Grande titulo="Mais dias com alerta · 30 dias" valor={pior ? <span className="block truncate text-[60px] leading-[74px]">{nomeMaquina(pior.maquina)}</span> : "—"} sub={pior && `${nomeFaz(pior.fazenda)} · ${vezes(pior.dias, "dia", "dias")}`} />
      </div>
      <div className="grid min-h-0 grid-cols-[1.4fr_1fr] gap-6">
        <Cartao titulo="Últimos alertas vermelhos" className="min-h-0 overflow-hidden">
          {!r.falhas.length ? <Vazio>{vazio}</Vazio> : <ul>{r.falhas.slice(0, 5).map((f) => {
            const novo = Date.now() - new Date(f.ultimo).getTime() <= 86400000;
            return (
              <li key={f.chave} className="flex h-[100px] items-center gap-5 border-t first:border-0" style={LINHA}>
                <FiguraTv figura={figuraDe(f.maquina, f.tipoJd)} w={100} h={60} />
                <div className="w-[170px] shrink-0 leading-tight"><b className="block truncate text-[25px]">{nomeMaquina(f.maquina)}</b><div className="text-[19px] opacity-70">{nomeFaz(f.fazenda)}</div></div>
                <div className="min-w-0 flex-1 leading-tight"><div className={`text-[23px] font-semibold ${f.oque ? "truncate" : "line-clamp-2"}`}>{f.titulo}</div>{f.oque && <div className="mt-1 line-clamp-2 text-[18px] opacity-75">{f.oque}</div>}</div>
                <div className="w-[128px] shrink-0 whitespace-nowrap text-right leading-tight"><b className="text-[22px]" style={{ color: novo ? VERMELHO : undefined }}>{quando(f.ultimo)}</b><div className="mt-1 text-[18px] opacity-70">{f.vezes > 1 ? `${f.vezes} vezes` : "1 vez"}</div></div>
              </li>
            );
          })}</ul>}
        </Cartao>
        <div className="grid min-h-0 grid-rows-[auto_1fr] gap-6">
          <Cartao titulo="Histórico · alertas vermelhos por dia">
            <div className="flex h-[150px] items-end gap-1.5">
              {r.dias.map((d) => (
                <div key={d.dia} className="flex h-full flex-1 flex-col items-center justify-end">
                  {d.registros > 0 && <b className="mb-1 text-[17px] leading-none tabular-nums">{d.registros}</b>}
                  <div className="w-full rounded-t" style={{ height: d.registros ? Math.max(8, (118 * d.registros) / max) : 3, background: d.registros ? VERMELHO : "rgba(255,255,255,0.18)" }} />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-[17px] opacity-70">{[0, 7, 14, 22].map((i) => <span key={i}>{dm(r.dias[i]!.dia)}</span>)}<span>hoje</span></div>
          </Cartao>
          <Cartao titulo="Máquinas com mais dias de alerta · 30 dias" className="min-h-0 overflow-hidden">
            {!r.maquinas.length ? <Vazio>{vazio}</Vazio> : <ul>{r.maquinas.slice(0, 3).map((m) => (
              <li key={m.maquina} className="flex h-[72px] items-center gap-5 border-t first:border-0" style={LINHA}>
                <FiguraTv figura={figuraDe(m.maquina, m.tipoJd)} w={88} h={52} />
                <div className="min-w-0 flex-1 leading-tight"><b className="text-[25px]">{nomeMaquina(m.maquina)}</b><div className="text-[18px] opacity-70">{nomeFaz(m.fazenda)}</div></div>
                <b className="text-[25px] tabular-nums">{vezes(m.dias, "dia", "dias")}</b>
                <span className="w-[130px] text-right text-[20px] tabular-nums opacity-75">{vezes(m.registros, "alerta", "alertas")}</span>
              </li>
            ))}</ul>}
          </Cartao>
        </div>
      </div>
    </div>
  );
}
