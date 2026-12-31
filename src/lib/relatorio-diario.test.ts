import { describe, expect, it } from "vitest";
import { htmlRelatorioDiario, maquinasDoDia, nomeRelatorioDiario } from "./relatorio-diario";
import type { ResumoFazenda } from "./resumo-dia";

const m = (maquina: string, ha: number | null) => ({ maquina, tipo: "Combine", trabS: 7000, transpS: 1000, ociosoS: 2000, motorS: 10000, litros: 100, litrosOcioso: 9, ha });
const base = (x: Partial<ResumoFazenda> = {}): ResumoFazenda => ({
  fazenda: "SM", nome: "Santa Maria", talhoes: [], alertas: [], maquinas: [m("CL 041 - S780", 40)], colheita: [],
  atividades: [{ atividade: "COLHEITA", cultura: "SOYBEANS", ha: 412.3, horas: 30, maquinas: 9, media7: 360, ini: null, fim: null }], ...x,
});
const o = { dia: "2026-12-29", ate: null, comparar: true, geradoEm: "30/12/2026 06:00", escopo: "Todas as fazendas" };
const folhas = (h: string) => h.split('class="pg"').length - 1;

describe("relatório diário", () => {
  it("colheitadeira de terceiro sem dado de motor entra na lista com início e área", () => {
    const l = maquinasDoDia(base({ colheita: [{ maquina: "CL 041 - S780", parceiro: "", ini: 8, fim: 19, ha: 40 }, { maquina: "TC EA 01", parceiro: "edenir", ini: 12, fim: 18, ha: 55 }] }));
    expect(l.map((x) => [x.nome, x.ini, x.terceiro, x.motorS])).toEqual([["CL 041 - S780", 8, false, 10000], ["TC EA 01", 12, true, null]]);
  });
  it("uma fazenda cabe numa folha; várias ganham a folha que compara", () => {
    expect(folhas(htmlRelatorioDiario([base()], o))).toBe(1);
    expect(folhas(htmlRelatorioDiario([base(), base({ fazenda: "VS", nome: "Vale do Sol" })], o))).toBe(3);
  });
  it("nenhum talhão nem máquina se perde quando passa de uma folha", () => {
    const talhoes = Array.from({ length: 60 }, (_, i) => ({ talhao: `SM ${i + 100}`, atividade: "PULVERIZACAO", cultura: "", ha: 10, falta: null, meta: null, concluido: false }));
    const h = htmlRelatorioDiario([base({ talhoes, maquinas: Array.from({ length: 33 }, (_, i) => m(`PV ${i + 100}`, 1)) })], o);
    expect(folhas(h)).toBeGreaterThan(1);
    expect(talhoes.every((t) => h.split(`<b>${t.talhao}</b>`).length === 2)).toBe(true);
    expect(h.match(/PV 1\d\d/g)).toHaveLength(33);
  });
  it("no próprio dia mostra até que hora há dado e não compara antes do fim do expediente", () => {
    const h = htmlRelatorioDiario([base()], { ...o, ate: "16:22", comparar: false });
    expect(h).toContain("até 16:22"); expect(h).not.toContain("média de 7 dias");
    expect(htmlRelatorioDiario([base()], o)).toContain("15% acima da média de 7 dias");
  });
  it("pulverização seletiva do dia sai só na fazenda dela, com a economia", () => {
    const l = { dia: o.dia, fazenda: "SM", talhoes: [{ talhao: "SM 18", ha: 100 }], maquina: "PV 043 - 440R", sistema: "SEA_SPRAY" as const, operacoes: 1, ha: 100, haAplicada: 10, horas: 4, litros: 1100, litrosPrevistos: 11000, litrosEconomizados: 9900, haMedida: 100, haSemAlvo: 0 };
    const h = htmlRelatorioDiario([base(), base({ fazenda: "VS", nome: "Vale do Sol" })], { ...o, seletiva: [l] });
    expect(h.split("Pulverização seletiva ·")).toHaveLength(2);
    expect(h).toContain("9.900 L de calda economizados (90,0%)"); expect(h).toContain("<td>110</td>");
    expect(htmlRelatorioDiario([base()], o)).not.toContain("Pulverização seletiva");
  });
  it("nome do arquivo", () => { expect(nomeRelatorioDiario("Fazenda Santa Maria", "2026-12-29")).toBe("Relatorio diario - Fazenda Santa Maria - 29-12-2026"); });
});
