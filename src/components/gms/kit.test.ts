import { expect, it } from "vitest";
import { fmtHa } from "./kit";

it("área com o mesmo formato em todas as telas", () => {
  expect([0, 0.04, 6.03, 15.93, 99.97, 386.6, 33523, null].map(fmtHa)).toEqual(["0", "0", "6,0", "15,9", "100", "387", "33.523", "—"]);
});
