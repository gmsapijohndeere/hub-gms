import { beforeEach, expect, it } from "vitest";
import { lerGuardado } from "./guardado";

beforeEach(() => localStorage.clear());
it("traz o que estava na chave antiga uma vez só", () => {
  localStorage.setItem("hub-gms:notif:v1", "1");
  expect(lerGuardado("var-gms:notif:v1")).toBe("1");
  expect([localStorage.getItem("hub-gms:notif:v1"), localStorage.getItem("var-gms:notif:v1")]).toEqual([null, "1"]);
  expect(lerGuardado("var-gms:filtros:v1")).toBeNull();
});
