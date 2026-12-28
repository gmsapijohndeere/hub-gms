import { orientacaoPt, tituloPt, type AlertaGrave } from "./alertas";

/** Alertas vermelhos do painel da TV: o que aconteceu por último e o histórico de 30 dias. Um registro = um aviso da John Deere, como na tela Alertas. */
export interface FalhaGrave { chave: string; maquina: string; tipoJd: string; fazenda: string; titulo: string; oque: string; ultimo: string; vezes: number }
export interface MaquinaGrave { maquina: string; tipoJd: string; fazenda: string; registros: number; dias: number; ultimo: string }
export interface DiaGrave { dia: string; registros: number }
export interface ResumoGraves { h24: number; h24Maquinas: number; d7: number; d7Maquinas: number; d30: number; d30Maquinas: number; falhas: FalhaGrave[]; maquinas: MaquinaGrave[]; dias: DiaGrave[] }

const D = 86400000;
export const diaCuiaba = (t: string | number) => new Date(new Date(t).getTime() - 4 * 3600_000).toISOString().slice(0, 10);

export function resumirGraves(todos: AlertaGrave[], agora = Date.now()): ResumoGraves {
  const l = todos.filter((a) => agora - new Date(a.inicio).getTime() <= 30 * D).sort((a, b) => b.inicio.localeCompare(a.inicio));
  const ate = (d: number) => l.filter((a) => agora - new Date(a.inicio).getTime() <= d * D), maqs = (x: AlertaGrave[]) => new Set(x.map((a) => a.principalId)).size;
  const falhas = new Map<string, FalhaGrave>(), maquinas = new Map<string, MaquinaGrave & { ds: Set<string> }>(), porDia = new Map<string, number>();
  for (const a of l) {
    const titulo = tituloPt(a.descricao).texto, chave = `${a.principalId}|${titulo}`, dia = diaCuiaba(a.inicio);
    const f = falhas.get(chave);
    if (f) f.vezes++;
    else {
      const fr = orientacaoPt(a.descricao).frases.filter((x) => !/diagnóstico/i.test(x));
      falhas.set(chave, { chave, maquina: a.maquina, tipoJd: a.tipoJd, fazenda: a.fazenda, titulo, oque: fr.find((x) => /^Não use a máquina/.test(x)) ?? fr[0] ?? "", ultimo: a.inicio, vezes: 1 });
    }
    const m = maquinas.get(a.principalId) ?? { maquina: a.maquina, tipoJd: a.tipoJd, fazenda: a.fazenda, registros: 0, dias: 0, ultimo: a.inicio, ds: new Set<string>() };
    m.registros++; m.ds.add(dia); m.dias = m.ds.size; maquinas.set(a.principalId, m);
    porDia.set(dia, (porDia.get(dia) ?? 0) + 1);
  }
  const h24 = ate(1), d7 = ate(7);
  return {
    h24: h24.length, h24Maquinas: maqs(h24), d7: d7.length, d7Maquinas: maqs(d7), d30: l.length, d30Maquinas: maquinas.size,
    falhas: [...falhas.values()],
    // quem falhou em mais dias diferentes vem antes: 20 avisos na mesma hora são um problema só
    maquinas: [...maquinas.values()].map(({ ds: _ds, ...m }) => m).sort((a, b) => b.dias - a.dias || b.registros - a.registros || b.ultimo.localeCompare(a.ultimo)),
    dias: Array.from({ length: 30 }, (_, i) => { const dia = diaCuiaba(agora - (29 - i) * D); return { dia, registros: porDia.get(dia) ?? 0 }; }),
  };
}
