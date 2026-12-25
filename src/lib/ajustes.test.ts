import { describe, expect, it } from "vitest";
import {
  alcanceRegra, erroPeriodo, lancamentoDaLinha, lancamentoVazio, numeroPt, ordenarMaquinas, paraLinha, passaBusca, passaSituacao, payloadLancamento, podeTirarMotor, refsDe, resumir, situacaoPt, textoPt,
  validarLancamento, type LinhaAjuste, type OpcaoMaquina,
} from "./ajustes";

/** Linha real de app_ajustes_linhas_rpc (18/12/2026), só com os campos que cada teste muda. */
const linha = (over: Record<string, unknown> = {}): LinhaAjuste => paraLinha({
  origem: "MAQUINA", lancamento_id: null, operation_id: "op-1", serial: "1BM7230JCMH005652", dia: "2026-12-18", fazenda: "MJ", talhao: "MJ 04", atividade: "FERTILIZANTE", cultura: null,
  maquina: "TR 122 - 4040DN", maquina_jd: "TR 122", tipo_maquina: "DISTRIBUIDOR", parceiro: null, operador: "JARDEL MALLMANN", item: "KCL", seletiva: false, ha: 100.5, ha_conta: 100.5, horas: 4.2, combustivel_l: 60.3,
  situacao: "OK", motivo: null, ajuste_id: null, ajuste_regra: false, ajuste_acao: null, ajuste_por: null, ajuste_em: null, observacao: null, variedade_id: null, produto_id: null, dose: null, produtividade_sc: null, ...over,
});
const manual = (over: Record<string, unknown> = {}) => linha({ origem: "MANUAL", lancamento_id: 7, operation_id: "MANUAL:7", serial: null, situacao: "MANUAL", ha: 40, ha_conta: 40, ...over });

describe("números em português", () => {
  it("lê vírgula, ponto de milhar e ponto decimal", () => {
    expect(numeroPt("12,5")).toBe(12.5);
    expect(numeroPt("1.234,5")).toBe(1234.5);
    expect(numeroPt("1.234")).toBe(1234);
    expect(numeroPt("12.5")).toBe(12.5);
    expect(numeroPt(" 80 ")).toBe(80);
  });
  it("vazio é nulo e texto é inválido", () => {
    expect(numeroPt("")).toBeNull();
    for (const t of ["abc", "12,5,3", "1,2.3", "-4", "12 ha"]) expect(numeroPt(t), t).toBeNaN();
  });
  it("mostra com vírgula e até 2 casas", () => {
    expect(textoPt(12.345)).toBe("12,35");
    expect(textoPt(null)).toBe("");
  });
});

describe("situação e resumo", () => {
  const linhas = [
    linha(), linha({ operation_id: "op-2", seletiva: true, ha: 30, ha_conta: 30 }),
    linha({ operation_id: "op-3", situacao: "DESCARTADO", motivo: "Teste ou manutenção", ajuste_regra: true, ajuste_acao: "DESCARTAR", ha: 20, ha_conta: 0 }),
    linha({ operation_id: "op-4", situacao: "AUTOMATICO", ha: 5, ha_conta: 0 }), manual(), manual({ operation_id: "MANUAL:8", situacao: "SUBSTITUIDO", ha_conta: 0 }),
  ];
  it("separa o que conta, a seletiva, o que está fora e o que foi lançado", () => {
    expect(resumir(linhas)).toEqual({ linhas: 6, contando: 140.5, seletiva: 30, fora: 25, nFora: 2, manual: 40, nManual: 2 });
  });
  it("filtra por situação", () => {
    expect(linhas.filter((l) => passaSituacao(l, "CONTANDO"))).toHaveLength(3);
    expect(linhas.filter((l) => passaSituacao(l, "FORA"))).toHaveLength(3);
    expect(linhas.filter((l) => passaSituacao(l, "MANUAL"))).toHaveLength(2);
    expect(linhas.filter((l) => passaSituacao(l, ""))).toHaveLength(6);
  });
  it("explica cada situação em português", () => {
    expect(situacaoPt(linhas[1]!).detalhe).toBe("conta na página Seletiva");
    expect(situacaoPt(linhas[2]!)).toMatchObject({ texto: "Fora da conta", detalhe: "Teste ou manutenção · regra do período", tom: "fora" });
    expect(situacaoPt(linha({ ajuste_acao: "CONTAR" })).texto).toBe("Voltou a contar");
    expect(situacaoPt(manual({ situacao: "MANUAL_PARCIAL", ha_conta: 12.34 })).detalhe).toContain("12,3 ha");
  });
  it("busca sem acento e em qualquer ordem", () => {
    expect(passaBusca(linha(), "mj 04")).toBe(true);
    expect(passaBusca(linha(), "jardel 4040")).toBe(true);
    expect(passaBusca(linha({ operador: "João Ávila" }), "joao avila")).toBe(true);
    expect(passaBusca(linha(), "sm 01")).toBe(false);
  });
});

describe("seleção", () => {
  it("manda cada operação + máquina + dia uma vez e deixa os lançamentos de fora", () => {
    expect(refsDe([linha(), linha(), manual()])).toEqual([{ operation_id: "op-1", serial: "1BM7230JCMH005652", dia: "2026-12-18" }]);
  });
});

describe("regra de período", () => {
  const c = { ini: "2026-12-01", fim: "2026-12-25", fazenda: "", talhao: "", atividade: "COLHEITA", cultura: "", serial: "" };
  it("valida como o banco", () => {
    expect(erroPeriodo(c)).toBe("");
    expect(erroPeriodo({ ...c, atividade: "" })).toMatch(/pelo menos/);
    expect(erroPeriodo({ ...c, fim: "2026-11-30" })).toMatch(/anterior/);
    expect(erroPeriodo({ ...c, ini: "2025-01-01" })).toMatch(/um ano/);
  });
  it("horas de motor só com colheita ou máquina, sem talhão", () => {
    expect(podeTirarMotor(c)).toBe(true);
    expect(podeTirarMotor({ ...c, atividade: "PLANTIO" })).toBe(false);
    expect(podeTirarMotor({ ...c, atividade: "PLANTIO", serial: "x" })).toBe(true);
    expect(podeTirarMotor({ ...c, talhao: "VS 01" })).toBe(false);
  });
  it("descreve o que a regra atinge", () => {
    const r = { fazenda: "", talhao: "", atividade: "COLHEITA", cultura: "", serial: "", maquina: "" };
    expect(alcanceRegra(r)).toBe("Colheita · todas as fazendas");
    expect(alcanceRegra({ ...r, cultura: "SOYBEANS", fazenda: "VS", talhao: "VS 01", serial: "x", maquina: "TC EA 01 - S770" })).toBe("Colheita de soja · VS 01 · TC EA 01 - S770");
  });
});

describe("lançamento à mão", () => {
  const ok = lancamentoVazio({ dia: "2026-12-26", fazenda: "VS", talhao: "VS 01", atividade: "COLHEITA", cultura: "SOYBEANS", ha: "42,5" });
  it("pede o mínimo de cada atividade", () => {
    expect(validarLancamento(ok, "2026-12-26")).toEqual({});
    expect(Object.keys(validarLancamento(lancamentoVazio(), "2026-12-26")).sort()).toEqual(["atividade", "dia", "fazenda", "ha", "talhao"]);
    expect(validarLancamento({ ...ok, cultura: "" }, "2026-12-26").cultura).toBeTruthy();
    expect(validarLancamento({ ...ok, atividade: "FERTILIZANTE" }, "2026-12-26").produtoId).toBeTruthy();
    expect(validarLancamento(ok, "2026-12-25").dia).toMatch(/futuro/);
    expect(validarLancamento({ ...ok, ha: "0", horas: "25", combustivel: "x" }, "2026-12-26")).toMatchObject({ ha: expect.any(String), horas: expect.any(String), combustivel: expect.any(String) });
  });
  it("manda números com ponto e só os campos da atividade", () => {
    expect(payloadLancamento({ ...ok, horas: "5", combustivel: "600", produtividadeSc: "62,5", dose: "10", produtoId: "3", variedadeId: "9", item: "x" })).toMatchObject({
      ha: 42.5, horas: 5, combustivel_l: 600, produtividade_sc: 62.5, dose: null, produto_id: null, variedade_id: "9", item: null, serial: null,
    });
    expect(payloadLancamento({ ...ok, atividade: "FERTILIZANTE", cultura: "", produtoId: "3", dose: "150", produtividadeSc: "60" })).toMatchObject({ produto_id: "3", dose: 150, produtividade_sc: null, variedade_id: null, cultura: null });
    expect(payloadLancamento(ok)).not.toHaveProperty("substitui");
  });
  it("corrigir leva a linha que sai da conta; editar não", () => {
    const l = linha();
    const c = lancamentoDaLinha(l, "corrigir");
    expect(c).toMatchObject({ id: null, serial: l.serial, ha: "100,5", horas: "4,2", item: "KCL", substitui: [{ operation_id: "op-1", serial: l.serial, dia: "2026-12-18" }] });
    expect(payloadLancamento({ ...c, produtoId: "3" })).toHaveProperty("substitui");
    const e = lancamentoDaLinha(manual({ observacao: "sem JDLink", maquina: "Terceiro" }), "editar");
    expect(e).toMatchObject({ id: 7, maquinaNome: "Terceiro", observacao: "sem JDLink", substitui: [] });
  });
  it("máquina sem série cadastrada vai pelo nome", () => {
    expect(lancamentoDaLinha(linha({ serial: "NOME:Caminhão Coletor", maquina: "Caminhão Coletor" }), "corrigir")).toMatchObject({ serial: "", maquinaNome: "Caminhão Coletor" });
    expect(lancamentoDaLinha(linha({ serial: "NOME:TC 420 - S670", maquina: "TC 420 - S670" }), "corrigir", () => true).serial).toBe("NOME:TC 420 - S670");
  });
});

describe("lista de máquinas", () => {
  const m = (serial: string, nome: string, tipo: string, fazenda: string, arquivada = false): OpcaoMaquina => ({ serial, nome, tipo, modelo: "", fazenda, arquivada });
  const lista = [m("1", "TR 010", "TRATOR", "VS"), m("2", "CL 090 - CP770", "COLHEDORA_ALGODAO", "VS"), m("3", "TC EA 02 - S770", "COLHEDORA", "VS"), m("4", "CL 040 - S690", "COLHEDORA", "UI"), m("5", "TC JK 09", "COLHEDORA", "CR"), m("6", "CL 001", "COLHEDORA", "VS", true)];
  it("põe primeiro o tipo certo e a fazenda escolhida, sem as arquivadas", () => {
    expect(ordenarMaquinas(lista, "COLHEITA", "VS", "SOYBEANS", "", (x) => x !== "5").map((x) => x.serial)).toEqual(["3", "4", "5", "2", "1"]);
  });
  it("busca por parte do nome", () => {
    expect(ordenarMaquinas(lista, "COLHEITA", "VS", "SOYBEANS", "ea 02").map((x) => x.serial)).toEqual(["3"]);
  });
});
