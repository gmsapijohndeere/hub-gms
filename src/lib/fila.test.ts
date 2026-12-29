import { describe, expect, it } from "vitest";
import { criarFila, esperaNaFila, esperaRepetir } from "./fila";
const dormir = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
describe("fila das consultas ao banco", () => {
  it("nunca passa do máximo, mantém a ordem e segue depois de um erro", async () => {
    const fila = criarFila(3), ordem: number[] = []; let agora = 0, pico = 0;
    const r = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => fila(async () => { ordem.push(i); pico = Math.max(pico, ++agora); await dormir(4); agora--; if (i === 2) throw new Error("x"); return i; })));
    expect(pico).toBe(3); expect(ordem).toEqual([...Array(12).keys()]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(11);
  });
  it("quem desiste sai da fila sem ocupar lugar", async () => {
    const fila = criarFila(1), c = new AbortController(); let rodou = false;
    const a = fila(() => dormir(10)), b = fila(async () => { rodou = true; }, c.signal);
    c.abort(); await expect(b).rejects.toBeTruthy(); await a;
    expect(rodou).toBe(false); expect(await fila(async () => 7)).toBe(7);
  });
  it("acesso e gravações passam direto", () => {
    const u = "https://x.supabase.co";
    expect(esperaNaFila(`${u}/rest/v1/rpc/app_andamento_rpc`)).toBe(true);
    for (const x of ["/auth/v1/token", "/rest/v1/rpc/app_meu_acesso", "/rest/v1/rpc/app_salvar_variedade"]) expect(esperaNaFila(u + x)).toBe(false);
  });
  it("cada repetição espera mais", () => { expect([0, 1, 2, 5].map((n) => esperaRepetir(n, 0))).toEqual([3000, 6000, 12000, 20000]); });
});
