/**
 * Single data-access layer. Every screen reads and writes through here.
 * Leitura: views public.app_* (só respondem a usuários logados com papel no hub.usuario_papel).
 * Gravação: funções public.app_* (checam o papel no banco e gravam histórico).
 * Em modo demonstração (ou sem Supabase) serve dados MOCK.
 */
import { getSupabase } from "./supabase";
import { HubIndisponivelError, servicoIndisponivel } from "./disponibilidade";
import {
  mockCulturas,
  mockFazendas,
  mockProdutos,
  mockSafras,
  mockTalhoes,
  mockVariedades,
} from "./mock-data";
import { epocaDaCultura } from "./planejamento";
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
export async function savePlanejamento(input: PlanejamentoInput): Promise<{ ok: true; criados: number; atualizados: number }> {
  const sb = db();
  if (!sb) {
    console.info("[api] savePlanejamento (demo)", input);
    await new Promise((r) => setTimeout(r, 400));
    return { ok: true, criados: input.talhaoIds.length, atualizados: 0 };
  }
  const talhoes = await listTalhoes();
  const areaDe = new Map(talhoes.map((t) => [t.id, t.areaRealHa]));
  const tipo = input.operacao === "plantio" ? "PLANTIO" : input.operacao === "colheita" ? "COLHEITA" : "APLICACAO";
  const payload = {
    safra: input.safraId,
    epoca: epocaDaCultura(input.culturaId),
    tipo,
    cultura: input.culturaId,
    variedade_id: tipo === "PLANTIO" ? input.insumoId || null : null,
    produto_id: tipo === "APLICACAO" ? input.insumoId : null,
    populacao_alvo: tipo === "PLANTIO" && input.quantidade > 0 ? input.quantidade : null,
    forma_aplicacao: tipo === "APLICACAO" ? input.forma ?? null : null,
    janela_ini: input.dataInicio || null,
    janela_fim: input.dataFim || null,
    observacao: input.observacao || null,
    talhoes: input.talhaoIds.map((id) => ({ field_id: id, area_prevista_ha: areaDe.get(id) ?? null })),
    parcelas: tipo === "APLICACAO" ? [{ ordem: 1, dose_kg_ha: input.quantidade, referencia: "PRE_PLANTIO", dias: 0 }] : [],
  };
  const { data, error } = await sb.rpc("app_salvar_planejamento", { payload });
  if (error) {
    if (/planejamento_tipo_check/.test(error.message)) throw new Error("A colheita ainda não foi liberada no banco de dados (falta rodar o SQL do Planejamento v2).");
    throw new Error(error.message);
  }
  const r = (data ?? {}) as { criados?: number; atualizados?: number };
  return { ok: true, criados: Number(r.criados ?? input.talhaoIds.length), atualizados: Number(r.atualizados ?? 0) };
}

/**
 * Papel do usuário logado, ou null quando o e-mail não está cadastrado no VAR.
 * Se o banco não responder (cota, queda, sem rede), lança HubIndisponivelError: ninguém é deslogado por isso.
 */
export interface Acesso { papel: Role; fazendas: string[] | null }
/** Papel e fazendas de quem está logado; nulo quando o e-mail não tem acesso ao VAR. */
export async function getAcesso(): Promise<Acesso | null> {
  const sb = db();
  if (!sb) return { papel: "admin", fazendas: null };
  const { data, error, status } = await sb.rpc("app_meu_acesso");
  if (error) {
    if (servicoIndisponivel({ status, code: error.code, message: error.message })) throw new HubIndisponivelError(error.message);
    return null;
  }
  const r = (data ?? {}) as { papel?: unknown; fazendas?: unknown };
  if (r.papel !== "admin" && r.papel !== "editor" && r.papel !== "leitor") return null;
  return { papel: r.papel, fazendas: Array.isArray(r.fazendas) ? r.fazendas.map(String) : null };
}
