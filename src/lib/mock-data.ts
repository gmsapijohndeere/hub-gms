// MOCK DATA — used only while the external Supabase database is not connected.
import type { Cultura, Fazenda, Produto, Safra, Talhao, Variedade } from "./types";

export const mockFazendas: Fazenda[] = [
  { id: "SM", sigla: "SM", nome: "Santa Maria" },
  { id: "VS", sigla: "VS", nome: "Vale do Sol" },
  { id: "UI", sigla: "UI", nome: "Uirapuru" },
  { id: "MJ", sigla: "MJ", nome: "Maria José" },
  { id: "AL", sigla: "AL", nome: "Aliança" },
  { id: "CR", sigla: "CR", nome: "Cristalina" },
];

const fontes = ["GPS", "Mapa CAR", "Contrato"];

export const mockTalhoes: Talhao[] = mockFazendas.flatMap((f, fi) =>
  [1, 2, 3, 4].map((n) => ({
    id: `${f.sigla}-${String(n).padStart(2, "0")}`,
    codigo: `${f.sigla}-${String(n).padStart(2, "0")}`,
    fazendaId: f.id,
    areaRealHa: Math.round((180 + ((fi * 37 + n * 53) % 260)) * 10) / 10,
    fonteArea: fontes[(fi + n) % fontes.length] ?? "GPS",
    ativo: (fi + n) % 7 !== 0,
  })),
);

export const mockCulturas: Cultura[] = [
  { id: "milho", nome: "Milho" },
  { id: "algodao", nome: "Algodão" },
  { id: "soja", nome: "Soja" },
  { id: "arroz", nome: "Arroz" },
];

export const mockVariedades: Variedade[] = [
  { id: "v1", nome: "DKB 255 PRO3", culturaId: "milho" },
  { id: "v2", nome: "P3707VYH", culturaId: "milho" },
  { id: "v3", nome: "TMG 47 B2RF", culturaId: "algodao" },
  { id: "v4", nome: "FM 985 GLTP", culturaId: "algodao" },
  { id: "v5", nome: "M 8372 IPRO", culturaId: "soja" },
  { id: "v6", nome: "BRS 1003 IPRO", culturaId: "soja" },
  { id: "v7", nome: "BRS A502", culturaId: "arroz" },
];

export const mockProdutos: Produto[] = [
  { id: "p1", nome: "Glifosato 480", unidade: "L/ha" },
  { id: "p2", nome: "Atrazina 500", unidade: "L/ha" },
  { id: "p3", nome: "Cloreto de Potássio", unidade: "kg/ha" },
  { id: "p4", nome: "Ureia 45%", unidade: "kg/ha" },
];

export const mockSafras: Safra[] = [
  { id: "2025-26", nome: "Safra 2025/26" },
  { id: "2026-27", nome: "Safra 2026/27" },
];
