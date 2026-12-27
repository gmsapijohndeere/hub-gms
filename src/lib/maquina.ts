import { getSupabase, todasAsLinhas } from "./supabase";

export type MaquinaDia = {
  dia: string;
  serial: string;
  maquina: string;
  tipo: string;
  fazenda: string;
  atividades: string;
  haDentro: number;
  litrosDentro: number;
  litrosTotal: number | null;
  horasDentro: number;
  horasTotal: number | null;
  horasFora: number | null;
  horasOciosas: number | null;
  lPorHa: number | null;
  lPorHora: number | null;
  parcial: boolean;
};

const n = (v: unknown): number | null => (v == null ? null : Number(v));

export async function listMaquinaDia(ini: string, fim: string): Promise<MaquinaDia[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  return (await todasAsLinhas((a, b) => sb.rpc("app_maquina_dia_rpc", { p_ini: ini, p_fim: fim }).range(a, b)))
    .sort((a, b) => String(b["dia"]).localeCompare(String(a["dia"])))
    .map((r) => ({
      dia: String(r["dia"]),
      serial: String(r["serial"] ?? ""),
      maquina: String(r["maquina"] ?? r["serial"] ?? ""),
      tipo: String(r["tipo_maquina"] ?? ""),
      fazenda: String(r["fazenda"] ?? ""),
      atividades: String(r["atividades"] ?? ""),
      haDentro: n(r["ha_dentro"]) ?? 0,
      litrosDentro: n(r["litros_dentro"]) ?? 0,
      litrosTotal: n(r["litros_total"]),
      horasDentro: n(r["horas_dentro"]) ?? 0,
      horasTotal: n(r["horas_total"]),
      horasFora: n(r["horas_fora"]),
      horasOciosas: n(r["horas_ociosas"]),
      lPorHa: n(r["l_por_ha_dentro"]),
      lPorHora: n(r["l_por_hora_dentro"]),
      parcial: Boolean(r["total_parcial"]),
    }));
}

export type Maquina = {
  serial: string;
  nome: string;
  tipo: string;
  modelo: string;
  /** Arquivada na John Deere ou no VAR: fora das listas, alertas e conectividade; o trabalho já feito continua contando. */
  arquivada: boolean;
  arquivadaJd: boolean;
  /** Quando foi arquivada no VAR; vazio = não foi. */
  arquivadaEm: string;
  fazenda: string;
  /** Código do parceiro quando a máquina é de terceiro; vazio = frota GMS. */
  parceiro: string;
  /** Nome que veio da John Deere (o `nome` pode ter sido trocado no VAR). */
  nomeOriginal: string;
  emUso: boolean;
  /** Fazenda escolhida à mão (terceiros); null = o banco ainda não informa. */
  fazendaManual: boolean | null;
};

export async function listMaquinas(): Promise<Maquina[]> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { data, error } = await sb.from("app_maquinas").select("*").limit(2000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    serial: String(r["serial"]),
    nome: String(r["nome"] ?? r["serial"]),
    tipo: String(r["tipo"] ?? ""),
    modelo: String(r["modelo"] ?? ""),
    arquivada: Boolean(r["arquivada"]),
    arquivadaJd: Boolean(r["arquivada_jd"]),
    arquivadaEm: String(r["arquivada_em"] ?? ""),
    fazenda: String(r["fazenda_codigo"] ?? ""),
    parceiro: String(r["parceiro"] ?? ""),
    nomeOriginal: String(r["nome_original"] ?? ""),
    emUso: r["em_uso"] == null ? true : Boolean(r["em_uso"]),
    fazendaManual: r["fazenda_manual"] == null ? null : Boolean(r["fazenda_manual"]),
  }));
}

/** Arquiva (true) ou traz de volta (false) uma máquina da frota GMS no VAR. */
export async function arquivarMaquina(serial: string, arquivar: boolean): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { error } = await sb.rpc("app_arquivar_maquina", { p_serial: serial, p_arquivar: arquivar });
  if (error) throw new Error(error.message);
}

export async function definirMaquinaFazenda(serial: string, fazenda: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { error } = await sb.rpc("app_definir_maquina_fazenda", { p_serial: serial, p_fazenda: fazenda });
  if (error) throw new Error(error.message);
}
