/**
 * Single data-access layer. Every screen reads and writes through here.
 * While Supabase is not configured (or in demo mode) it serves MOCK data.
 * Column names in the `hub` schema are assumptions — adjust the mappers when connecting.
 */
import { getSupabase } from "./supabase";
import {
  mockCulturas,
  mockFazendas,
  mockProdutos,
  mockSafras,
  mockTalhoes,
  mockVariedades,
} from "./mock-data";
import type {
  Cultura,
  Fazenda,
  PlanejamentoInput,
  Produto,
  Role,
  Safra,
  Talhao,
  Variedade,
} from "./types";

const DEMO_KEY = "hubgms:demo";

export function isDemoMode(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(DEMO_KEY) === "1";
}
export function setDemoMode(on: boolean): void {
  if (on) window.localStorage.setItem(DEMO_KEY, "1");
  else window.localStorage.removeItem(DEMO_KEY);
}

/** True when reads come from mock data. */
export function usingMockData(): boolean {
  return isDemoMode() || getSupabase() === null;
}

function db() {
  return usingMockData() ? null : getSupabase();
}

async function rows<T>(table: string, map: (r: Record<string, unknown>) => T): Promise<T[]> {
  const sb = db();
  if (!sb) throw new Error("not connected");
  const { data, error } = await sb.from(table).select("*");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => map(r as Record<string, unknown>));
}

const str = (v: unknown) => (v == null ? "" : String(v));

export async function listFazendas(): Promise<Fazenda[]> {
  if (!db()) return mockFazendas;
  return rows("fazendas", (r) => ({ id: str(r["id"]), sigla: str(r["sigla"]), nome: str(r["nome"]) }));
}

export async function listTalhoes(): Promise<Talhao[]> {
  if (!db()) return mockTalhoes;
  return rows("talhoes", (r) => ({
    id: str(r["id"]),
    codigo: str(r["codigo"]),
    fazendaId: str(r["fazenda_id"]),
    areaRealHa: Number(r["area_real_ha"] ?? 0),
    fonteArea: str(r["fonte_area"]),
    ativo: Boolean(r["ativo"]),
  }));
}

export async function listCulturas(): Promise<Cultura[]> {
  if (!db()) return mockCulturas;
  return rows("culturas", (r) => ({ id: str(r["id"]), nome: str(r["nome"]) }));
}

export async function listVariedades(): Promise<Variedade[]> {
  if (!db()) return mockVariedades;
  return rows("variedades", (r) => ({
    id: str(r["id"]),
    nome: str(r["nome"]),
    culturaId: str(r["cultura_id"]),
  }));
}

export async function listProdutos(): Promise<Produto[]> {
  if (!db()) return mockProdutos;
  return rows("produtos", (r) => ({ id: str(r["id"]), nome: str(r["nome"]), unidade: str(r["unidade"]) }));
}

export async function listSafras(): Promise<Safra[]> {
  if (!db()) return mockSafras;
  return rows("safras", (r) => ({ id: str(r["id"]), nome: str(r["nome"]) }));
}

/** STUB: logs and resolves until the `hub` planning table is wired. */
export async function savePlanejamento(input: PlanejamentoInput): Promise<{ ok: true }> {
  console.info("[api] savePlanejamento (stub)", input);
  await new Promise((r) => setTimeout(r, 400));
  return { ok: true };
}

export async function getUserRole(userId: string): Promise<Role> {
  const sb = db();
  if (!sb) return "admin";
  const { data } = await sb.from("user_roles").select("role").eq("user_id", userId).maybeSingle();
  const role = (data as { role?: string } | null)?.role;
  return role === "admin" || role === "editor" ? role : "leitor";
}
