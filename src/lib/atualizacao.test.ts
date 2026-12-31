import { describe, expect, it } from "vitest";
import { podeAtualizar } from "./atualizacao";

describe("atualização sozinha", () => {
  it("só quando o servidor tem outra publicação, e uma vez por publicação", () => {
    expect(podeAtualizar("2", "1", null)).toBe(true);
    expect(podeAtualizar("1", "1", null)).toBe(false);
    expect(podeAtualizar("2", "1", "2")).toBe(false);
    expect(podeAtualizar(undefined, "1", null)).toBe(false);
    expect(podeAtualizar("2", "dev", null)).toBe(false);
  });
});
