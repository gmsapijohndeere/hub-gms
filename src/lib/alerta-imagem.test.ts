import { describe, expect, it } from "vitest";
import { JANELA_ALERTAS, orientacaoPt, situacaoDe, tituloPt, type GrupoAlerta } from "./alertas";
import { GLOSA, LARGURA, MARGEM, desenharAlerta, modeloAlerta, quebrar } from "./alerta-imagem";

const agora = new Date("2026-12-30T14:30:00-04:00").getTime();
const g = (o: Partial<GrupoAlerta> = {}): GrupoAlerta => ({
  principalId: "1", maquina: "CL 065 - S780", serial: "S1", modelo: "S780", tipoJd: "Combine", fazenda: "SM", chave: "k", codigo: "", categoria: "GRAVE",
  descricao: "Hydraulic Oil Temperature Problem - Hydraulic oil temperature very high",
  eventos: 1, eventos24h: 1, eventos7d: 1, dias7d: 1, diasTotal: 1, primeiro: "2026-12-30T18:14:00Z", ultimo: "2026-12-30T18:14:00Z",
  horasMotor: 1406.5, lat: null, lon: null, reconhecido: false, serie: [...Array<number>(13).fill(0), 1], ...o,
});

describe("o que a imagem do alerta escreve", () => {
  it("traz o tipo do alerta, a máquina e os mesmos números da gaveta", () => {
    const m = modeloAlerta(g(), agora);
    expect([m.tipo, m.glosa, m.figura, m.maquina, m.tipoMaquina, m.fazenda, m.fazendaNome]).toEqual(["Alerta grave", GLOSA.GRAVE, "colheitadeira", "CL 065 - S780", "Colheitadeira · S780", "SM", "Santa Maria"]);
    expect(m.titulo).toBe(tituloPt(g().descricao).texto);
    expect([m.ultimo, m.registros, m.dias, m.janela, m.horasMotor, m.codigo]).toEqual(["30/12 14:14", "1", "1", `em ${JANELA_ALERTAS} dias`, "1.407 h", ""]);
    expect([m.serieIni, m.serieFim, m.geradoEm]).toEqual(["17/12", "30/12", "30/12/2026 14:30"]);
    expect(m.selos).toEqual([{ tipo: "ativo", texto: "Ativo agora" }]);
    expect(m.arquivo).toBe("Alerta - CL 065 - S780 - Grave - 30-12-2026");
  });
  it("os selos seguem a mesma regra da tela: ativo, recorrente e persistente", () => {
    const x = g({ categoria: "MEDIO", eventos: 57, dias7d: 6, diasTotal: 19, primeiro: "2026-11-05T12:00:00Z", ultimo: "2026-12-30T17:59:00Z", codigo: "517486.8 RC1" });
    const m = modeloAlerta(x, agora), s = situacaoDe(x, agora);
    expect([s.ativo, s.recorrente, s.persistente]).toEqual([true, true, true]);
    expect(m.selos.map((z) => z.texto)).toEqual(["Ativo agora", "Recorrente · 6 dos últimos 7 dias", "Persistente · há 55 dias"]);
    expect([m.tipo, m.registros, m.dias, m.codigo]).toEqual(["Alerta médio", "57", "19", "517486.8 RC1"]);
    expect(modeloAlerta(g({ ultimo: "2026-12-27T20:39:00Z", primeiro: "2026-12-27T20:39:00Z" }), agora).selos).toEqual([]);
  });
  it("a figura e o nome do tipo seguem o nome da máquina; sem fazenda e sem horas não inventa nada", () => {
    expect(modeloAlerta(g({ maquina: "TR 171 - 400R DN", tipoJd: "Sprayer", modelo: "400R" }), agora)).toMatchObject({ figura: "distribuidor", tipoMaquina: "Distribuidor · 400R" });
    expect(modeloAlerta(g({ maquina: "PV 044 - 440R", tipoJd: "Sprayer", modelo: "440R" }), agora)).toMatchObject({ figura: "pulverizador", tipoMaquina: "Pulverizador · 440R" });
    const v = modeloAlerta(g({ maquina: " VC  117 ", tipoJd: "Truck", modelo: "", fazenda: "", horasMotor: null, categoria: "INFO" }), agora);
    expect([v.figura, v.maquina, v.tipoMaquina, v.fazenda, v.fazendaNome, v.horasMotor, v.tipo]).toEqual(["caminhao", "VC 117", "Caminhão", "", "Sem fazenda", "", "Informação"]);
  });
  it("orientação: a mesma da gaveta, inteira, com a ordem de parar em primeiro lugar", () => {
    const d = "Low-pressure fuel pressure low. - Engine power limited. Check fuel supply and fuel filters. Troubleshooting required.";
    const m = modeloAlerta(g({ categoria: "MEDIO", descricao: d }), agora);
    expect(m.orientacao).toEqual(["Potência do motor limitada", "Confira a alimentação e os filtros de combustível", "Precisa de diagnóstico"]);
    expect(m.orientacao).toEqual(orientacaoPt(d).frases);
    expect(modeloAlerta(g({ descricao: "Hydraulic Oil Temperature Problem" }), agora).orientacao).toEqual([]);
    const longa = "Subnet 3 nozzle addressing failure - The faulted nozzle(s) will be inoperable. Nozzle addressing depends on functional sync, power, ground and CAN. Check harness for damage.";
    expect(modeloAlerta(g({ descricao: longa }), agora).orientacao).toEqual(orientacaoPt(longa).frases);
  });
});

/** Contexto de mentira: mede o texto pela quantidade de letras e anota o que foi escrito e desenhado. */
function tela() {
  const escritos: { t: string; x: number; larg: number; alinhar: string }[] = [], imagens: unknown[] = [];
  const px = (f: string) => Number(/([\d.]+)px/.exec(f)?.[1] ?? 10);
  const base: Record<string, unknown> = {
    font: "10px x", textAlign: "left",
    measureText(t: string) { return { width: t.length * px(String(base["font"])) * 0.6 }; },
    fillText(t: string, x: number) { escritos.push({ t, x, larg: t.length * px(String(base["font"])) * 0.6, alinhar: String(base["textAlign"]) }); },
    drawImage(i: unknown) { imagens.push(i); },
  };
  const ctx = new Proxy(base, { get: (o, k: string) => (k in o ? o[k] : () => undefined), set: (o, k: string, v) => { o[k] = v; return true; } });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, escritos, imagens };
}
const figura = (width: number, height: number) => ({ width, height }) as unknown as HTMLImageElement;

describe("desenho do alerta", () => {
  it("quebra o texto na largura, corta com reticências e parte a palavra que não cabe", () => {
    const { ctx } = tela(); // 6 pontos por letra
    expect(quebrar(ctx, "um dois tres quatro", 60, 9)).toEqual(["um dois", "tres", "quatro"]);
    expect(quebrar(ctx, "um dois tres quatro cinco seis", 60, 2)).toEqual(["um dois", "tres…"]);
    expect(quebrar(ctx, "abcdefghijklmnopqrstuvwxyz", 60, 9)).toEqual(["abcdefghij", "klmnopqrst", "uvwxyz"]);
    expect(quebrar(ctx, "", 60, 3)).toEqual([]);
  });
  it("desenha a figura da máquina e o logo, e cresce com a orientação e os selos", () => {
    const simples = tela(), cheio = tela();
    const h1 = desenharAlerta(simples.ctx, modeloAlerta(g({ descricao: "Hydraulic Oil Temperature Problem" }), agora), { logo: figura(420, 230), maquina: figura(219, 112) });
    const h2 = desenharAlerta(cheio.ctx, modeloAlerta(g({ categoria: "MEDIO", dias7d: 6, diasTotal: 19, primeiro: "2026-11-05T12:00:00Z", codigo: "94.18 ECU", descricao: "Low-pressure fuel pressure low. - Engine power limited. Check fuel supply and fuel filters. Troubleshooting required." }), agora), { logo: null, maquina: null });
    const semSerie = tela();
    const h0 = desenharAlerta(semSerie.ctx, modeloAlerta(g({ descricao: "Hydraulic Oil Temperature Problem", serie: Array<number>(14).fill(0), ultimo: "2026-11-28T17:05:00Z", primeiro: "2026-11-28T17:05:00Z" }), agora), { logo: null, maquina: null });
    expect(h0).toBeLessThan(h1 - 80);
    expect(semSerie.escritos.some((e) => e.t.startsWith("Ocorrências por dia"))).toBe(false);
    expect(simples.escritos.map((e) => e.t)).toContain("Ocorrências por dia nos últimos 14 dias");
    expect(simples.imagens).toHaveLength(2);
    expect(cheio.imagens).toHaveLength(0);
    expect(h1).toBeGreaterThan(450);
    expect(h2).toBeGreaterThan(h1 + 100);
    const t = cheio.escritos.map((e) => e.t);
    for (const esperado of ["ALERTA DE MÁQUINA", "ALERTA MÉDIO", GLOSA.MEDIO, "CL 065 - S780", "O que a John Deere orienta", "Potência do motor limitada", "Código de falha", "94.18 ECU", "Mecanização Agrícola GMS"]) expect(t).toContain(esperado);
  });
  it("nenhum texto passa da margem, mesmo com nome, título e código compridos", () => {
    const { ctx, escritos } = tela();
    desenharAlerta(ctx, modeloAlerta(g({
      maquina: "CL09 TC185 - STS9770 COLHEITADEIRA DO PARCEIRO COM NOME MUITO COMPRIDO", modelo: "STS9770 MODELO COMPRIDO DEMAIS PARA CABER", codigo: "000110.00 ECU 1234567890123456789012345678901234567890",
      descricao: `${"Some Brand New Alert Text That Has No Translation Yet ".repeat(6)}- Do something.`, eventos: 123456, diasTotal: 60, dias7d: 7, primeiro: "2026-11-01T12:00:00Z", serie: Array<number>(14).fill(9999),
    }), agora), { logo: figura(420, 230), maquina: figura(219, 112) });
    for (const e of escritos) {
      const [ini, fim] = e.alinhar === "right" ? [e.x - e.larg, e.x] : e.alinhar === "center" ? [e.x - e.larg / 2, e.x + e.larg / 2] : [e.x, e.x + e.larg];
      expect(ini, e.t).toBeGreaterThanOrEqual(MARGEM - 0.5);
      expect(fim, e.t).toBeLessThanOrEqual(LARGURA - MARGEM + 0.5);
    }
  });
});
