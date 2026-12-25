import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Terceira } from "@/lib/terceiras";

const definirNome = vi.fn<(serial: string, nome: string) => Promise<Record<string, unknown>>>();
vi.mock("@/lib/terceiras", async (orig) => ({ ...(await orig<typeof import("@/lib/terceiras")>()), definirNomeMaquina: (s: string, n: string) => definirNome(s, n) }));
const { NomeMaquina, ordenarTerceiras } = await import("./maquinas-tab");

const base: Terceira = {
  serial: "1CQS770AHN0145527", principalId: "", maquina: "TC JK 46 - S770", nomeOriginal: "S770 N46", modelo: "S770", parceiro: "jk", parceiroNome: "AGRO JK COLHEITAS", fazenda: "CR",
  emUso: true, emUsoManual: null, nomeManual: false, ultimaPresenca: "2026-07-18", ultimoSinal: "", primeiraColheita: "", ultimaColheita: "", haTotal: 1430.5, temUtilizacao: false, temAlertas: false,
};
const mostrar = (t: Terceira, podeEditar = true) => render(<QueryClientProvider client={new QueryClient()}><NomeMaquina t={t} podeEditar={podeEditar} /></QueryClientProvider>);
const abrir = () => { fireEvent.click(screen.getByRole("button", { name: /trocar o nome/i })); return screen.getByRole("textbox"); };

describe("nome da máquina de terceiro", () => {
  beforeEach(() => { definirNome.mockReset().mockResolvedValue({ ok: true }); });

  it("Enter salva o nome sem espaços sobrando e fecha a edição", async () => {
    mostrar(base);
    const campo = abrir();
    fireEvent.change(campo, { target: { value: "  JK   01 " } });
    fireEvent.submit(campo.closest("form")!);
    await waitFor(() => expect(definirNome).toHaveBeenCalledWith(base.serial, "JK 01"));
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
  });
  it("Esc cancela sem gravar", () => {
    mostrar(base);
    const campo = abrir();
    fireEvent.change(campo, { target: { value: "outro" } });
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(definirNome).not.toHaveBeenCalled();
  });
  it("erro do banco aparece na linha e o campo continua aberto", async () => {
    definirNome.mockRejectedValue(new Error("já existe outra máquina com o nome JK 01"));
    mostrar(base);
    const campo = abrir();
    fireEvent.change(campo, { target: { value: "JK 01" } });
    fireEvent.submit(campo.closest("form")!);
    expect((await screen.findByRole("alert")).textContent).toBe("Já existe outra máquina com o nome JK 01.");
    expect(screen.getByRole("textbox")).toBeTruthy();
  });
  it("nome dado à mão pode voltar ao automático; leitor não edita", async () => {
    const { unmount } = mostrar({ ...base, maquina: "JK 01", nomeManual: true });
    fireEvent.click(screen.getByRole("button", { name: /voltar ao automático/i }));
    await waitFor(() => expect(definirNome).toHaveBeenCalledWith(base.serial, ""));
    unmount();
    mostrar(base, false);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

it("em uso primeiro, depois quem trabalhou aqui há menos tempo, depois pelo nome", () => {
  const t = (maquina: string, emUso: boolean, ultimaPresenca: string) => ({ ...base, serial: maquina, maquina, emUso, ultimaPresenca });
  const l = [t("S770 N10", false, ""), t("S770 N9", false, ""), t("TC 03", false, "2026-01-13"), t("TC JK 47", true, "2026-12-26"), t("TC JK 46", false, "2026-07-18")];
  expect(ordenarTerceiras(l).map((x) => x.maquina)).toEqual(["TC JK 47", "TC JK 46", "TC 03", "S770 N9", "S770 N10"]);
});
