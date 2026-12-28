import { describe, expect, it } from "vitest";
import type { Andamento } from "./andamento";
import type { TrabalhoDia } from "./trabalho";
import type { UtilizacaoDia } from "./utilizacao";
import type { MaquinaRisco } from "./frota";
import type { AnalisePrazo } from "./prazos";
import { colheitaDaSemana, figuraDoTipo, figuraNaOperacao, montarDecisoes, montarFrentes, nomeMaquina, prazoVivo, usoPorMaquina } from "./painel-tv";

const H = "2026-12-27";
const t = (o: Partial<TrabalhoDia>) => ({ dia: H, fazenda: "VS", atividade: "COLHEITA", talhao: "VS 01", cultura: "SOYBEANS", maquina: "CL07 TC183 - STS9770", produto: "", ha: 10, horas: 2, ...o }) as TrabalhoDia;
const a = (o: Partial<Andamento>) => ({ id: 1, fazenda: "VS", talhao: "VS 01", tipo: "COLHEITA", cultura: "SOYBEANS", situacao: "EM_ANDAMENTO", meta: 100, realizado: 60, restante: 40, ultimoDia: H, janelaIni: "2026-12-26", ...o }) as Andamento;
const u = (o: Partial<UtilizacaoDia>) => ({ dia: H, principalId: "1", maquina: "CL07 TC183 - STS9770", fazenda: "VS", trabalhandoS: 14400, transporteS: 3600, ociosoS: 3600, ...o }) as UtilizacaoDia;
const risco = (o: Partial<MaquinaRisco>) => ({ principalId: "1", maquina: "CL07 TC183 - STS9770", fazenda: "VS", tipoJd: "Combine", falha: "Temperatura alta", graves: 1, ativo: true, persistente: false, ultimo: `${H}T18:00:00Z`, terceiro: true, ...o }) as MaquinaRisco;
const base = { hoje: H, dia: H, frentes: [], quadro: [], semana: [], prazos: [], andamento: [], utilizacao: [], quando: () => "há 2 horas" };

describe("frentes de trabalho", () => {
  it("junta as linhas do talhão, soma o rendimento das máquinas e diz quanto falta", () => {
    const [f] = montarFrentes({ dia: H, areas: [], utilizacao: [u({})], risco: [risco({})], andamento: [a({})], trabalho: [t({ ha: 6, horas: 1 }), t({ ha: 4, horas: 1 }), t({ maquina: "CL08 TC184 - STS9770", ha: 5, horas: 1 })] });
    expect(f).toMatchObject({ talhao: "VS 01", nome: "Colheita de soja", ha: 15, meta: 100, falta: 40, haHora: 10, horas: 4 });
    expect(f!.maquinas.map((m) => [m.nome.slice(0, 4), m.ha, m.usoPct == null ? null : Math.round(m.usoPct), !!m.risco])).toEqual([["CL07", 10, 67, true], ["CL08", 5, null, false]]);
  });
  it("aplicação usa a área do talhão e o mesmo produto da semana; sobra não vira frente", () => {
    const p = { atividade: "PULVERIZACAO", talhao: "SM 13", fazenda: "SM", cultura: "", produto: "3665", maquina: "PV 039 - 440R" };
    const l = montarFrentes({ dia: H, areas: [{ fazenda: "SM", talhao: "SM 13", areaHa: 400 }, { fazenda: "SM", talhao: "SM 14", areaHa: 250 }], utilizacao: [], risco: [], andamento: [], trabalho: [t({ ...p, ha: 100, horas: 2 }), t({ ...p, dia: "2026-12-26", ha: 200 }), t({ ...p, dia: "2026-12-24", ha: 300, produto: "outro" }), t({ ...p, talhao: "SM 05", ha: 0.4 }), t({ ...p, talhao: "SM 14", ha: 4.8 })] });
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ feito: 300, falta: 100, pct: 75, horas: 2 });
  });
  it("com 95% ou mais está concluída, sem tempo que falta", () => {
    expect(montarFrentes({ dia: H, areas: [], utilizacao: [], risco: [], andamento: [a({ realizado: 96, restante: 4 })], trabalho: [t({})] })[0]).toMatchObject({ pct: 100, falta: 0, horas: null });
  });
});

describe("decisões", () => {
  const frentes = montarFrentes({ dia: H, areas: [], utilizacao: [], risco: [risco({})], andamento: [a({})], trabalho: [t({})] });
  it("falha grave de hoje em máquina trabalhando vem primeiro; máquina fora de operação não entra", () => {
    const l = montarDecisoes({ ...base, frentes, utilizacao: [u({ trabalhandoS: 3600, ociosoS: 14400 })], prazos: [{ cultura: "COTTON", nome: "Algodão", status: "em-risco", prazo: "2027-01-20", restante: 500, diasRestantes: 24, haPorDiaNecessario: 21, ritmoAtual: 5 } as AnalisePrazo] });
    expect(l.map((d) => [d.chave.split("|")[0], d.peso])).toEqual([["falha", "acao"], ["uso", "atencao"], ["prazo", "atencao"]]);
    expect(l[0]!.titulo).toBe("CL07 TC183: Temperatura alta");
    expect(montarDecisoes({ ...base, frentes: [], utilizacao: [u({ trabalhandoS: 3600, ociosoS: 14400 })] })).toEqual([]);
  });
  it("talhão parado entra de 3 a 21 dias; plantio de soja de outubro não volta", () => {
    const l = montarDecisoes({ ...base, andamento: [a({ id: 1, ultimoDia: "2026-12-24" }), a({ id: 2, ultimoDia: "2026-12-26" }), a({ id: 3, tipo: "PLANTIO", ultimoDia: "2026-10-01" })] });
    expect(l.map((d) => d.chave)).toEqual(["parado|1"]);
    expect(prazoVivo({ status: "atrasado", diasRestantes: -68 })).toBe(false);
    expect(prazoVivo({ status: "aguardando", diasRestantes: 24 })).toBe(true);
  });
});

it("próximos 7 dias: o que está em colheita e o previsto até a data, contra a frota da fazenda", () => {
  const l = colheitaDaSemana([a({}), a({ talhao: "VS 07", situacao: "NAO_INICIADO", realizado: 0, restante: 95, janelaIni: "2027-01-03" }), a({ talhao: "VS 09", situacao: "NAO_INICIADO", realizado: 0, restante: 300, janelaIni: "2027-01-04" })], ["VS", "SM"], H);
  expect(l).toHaveLength(1);
  expect(l[0]!.talhoes.map((x) => x.talhao)).toEqual(["VS 01", "VS 07"]);
  expect(l[0]!.dias).toBeCloseTo(135 / (6 * 22.5));
});
it("figuras e nomes", () => {
  expect(figuraNaOperacao("TR 130 - 8400R", "PLANTIO")).toBe("plantadeira");
  expect(figuraNaOperacao("Harvester", "COLHEITA")).toBe("colheitadeira");
  expect(figuraNaOperacao("TR 056 - 4040DN", "FERTILIZANTE")).toBe("distribuidor");
  expect(["Pulverizadores", "Distribuidores", "Tratores", "Colheitadeiras de grãos", "Colheitadeiras de algodão"].map(figuraDoTipo)).toEqual(["pulverizador", "distribuidor", "trator", "colheitadeira", "algodao"]);
  expect([nomeMaquina("Harvester"), nomeMaquina("PV 039 - 440R")]).toEqual(["Sem identificação", "PV 039"]);
  expect(Math.round(usoPorMaquina([u({}), u({ dia: "2026-12-26", trabalhandoS: 0, transporteS: 0, ociosoS: 7200 })])[0]!.pct)).toBe(50);
});
