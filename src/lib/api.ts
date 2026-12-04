/**
 * Single data-access layer. Every screen reads and writes through here.
 * Leitura: views public.app_* (só respondem a usuários logados com papel no hub.usuario_papel).
 * Gravação: funções public.app_* (checam o papel no banco e gravam histórico).
 * Em modo demonstração (ou sem Supabase) serve dados MOCK.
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

async function rows<T>(view: string, map: (r: Record<string, unknown>) => T): Promise<T[]> {
  const sb = db();
  if (!sb) throw new Error("not connected");
  const { data, error } = await sb.from(view).select("*");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => map(r as Record<string, unknown>));
}

const str = (v: unknown) => (v == null ? "" : String(v));

export async function listFazendas(): Promise<Fazenda[]> {
  if (!db()) return mockFazendas;
  return rows("app_fazendas", (r) => ({ id: str(r["id"]), sigla: str(r["sigla"]), nome: str(r["nome"]) }));
}

export async function listTalhoes(): Promise<Talhao[]> {
  if (!db()) return mockTalhoes;
  return rows("app_talhoes", (r) => ({
    id: str(r["id"]),
    codigo: str(r["codigo"]),
    fazendaId: str(r["fazenda_id"]),
    areaRealHa: Number(r["area_real_ha"] ?? 0),
    fonteArea: str(r["area_fonte"]),
    ativo: Boolean(r["ativo"]),
  }));
}

export async function listCulturas(): Promise<Cultura[]> {
  if (!db()) return mockCulturas;
  return rows("app_culturas", (r) => ({ id: str(r["id"]), nome: str(r["nome"]) }));
}

export async function listVariedades(): Promise<Variedade[]> {
  if (!db()) return mockVariedades;
  return rows("app_variedades", (r) => ({
    id: str(r["id"]),
    nome: str(r["nome"]),
    culturaId: str(r["cultura_id"]),
  }));
}

export async function listProdutos(): Promise<Produto[]> {
  if (!db()) return mockProdutos;
  return rows("app_produtos", (r) => ({ id: str(r["id"]), nome: str(r["nome"]), unidade: str(r["tipo"]) }));
}

export async function listSafras(): Promise<Safra[]> {
  if (!db()) return mockSafras;
  return rows("app_safras", (r) => ({ id: str(r["id"]), nome: str(r["nome"]) }));
}

/** Grava o planejamento (um registro por talhão) pela função app_salvar_planejamento. */
export async function savePlanejamento(input: PlanejamentoInput): Promise<{ ok: true }> {
  const sb = db();
  if (!sb) {
    console.info("[api] savePlanejamento (demo)", input);
    await new Promise((r) => setTimeout(r, 400));
    return { ok: true };
  }
  const talhoes = await listTalhoes();
  const areaDe = new Map(talhoes.map((t) => [t.id, t.areaRealHa]));
  const plantio = input.operacao === "plantio";
  const payload = {
    safra: input.safraId,
    tipo: plantio ? "PLANTIO" : "APLICACAO",
    cultura: input.culturaId,
    variedade_id: plantio ? input.insumoId : null,
    produto_id: plantio ? null : input.insumoId,
    populacao_alvo: plantio ? input.quantidade : null,
    janela_ini: input.dataInicio,
    janela_fim: input.dataFim,
    talhoes: input.talhaoIds.map((id) => ({ field_id: id, area_prevista_ha: areaDe.get(id) ?? null })),
    parcelas: plantio ? [] : [{ ordem: 1, dose_kg_ha: input.quantidade, referencia: "PRE_PLANTIO", dias: 0 }],
  };
  const { error } = await sb.rpc("app_salvar_planejamento", { payload });
  if (error) throw new Error(error.message);
  return { ok: true };
}

/** Papel do usuário logado, ou null quando o e-mail não está cadastrado no HUB. */
export async function getUserRole(_userId: string): Promise<Role | null> {
  const sb = db();
  if (!sb) return "admin";
  const { data, error } = await sb.rpc("app_meu_papel");
  if (error) return null;
  return data === "admin" || data === "editor" || data === "leitor" ? data : null;
}
