import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { ptBR } from "date-fns/locale";
import { getSupabase } from "./supabase";

/** Alertas de máquina da John Deere (Machine Alerts), coletados a cada 15 min pelo Hub. */
export type Cat = "GRAVE" | "MEDIO" | "INFO";

export const CAT: Record<Cat, { nome: string; plural: string; cor: string; fundo: string; ordem: number }> = {
  GRAVE: { nome: "Grave", plural: "Graves", cor: "#C23B22", fundo: "#FBE9E5", ordem: 0 },
  MEDIO: { nome: "Médio", plural: "Médios", cor: "#D9822B", fundo: "#FCEFDD", ordem: 1 },
  INFO: { nome: "Informação", plural: "Informações", cor: "#2E8E9E", fundo: "#E3F2F4", ordem: 2 },
};

export interface GrupoAlerta {
  principalId: string; maquina: string; serial: string; modelo: string; tipoJd: string; fazenda: string;
  chave: string; codigo: string; descricao: string; categoria: Cat;
  eventos: number; eventos24h: number; eventos7d: number; dias7d: number; diasTotal: number;
  primeiro: string; ultimo: string; horasMotor: number | null; lat: number | null; lon: number | null;
  reconhecido: boolean; serie: number[];
}
export interface EventoAlerta { alertaId: number; inicio: string; categoria: Cat; codigo: string; descricao: string; duracaoS: number | null; horasMotor: number | null; lat: number | null; lon: number | null }
export interface AlertaGrave {
  alertaId: number; inicio: string; principalId: string; maquina: string; serial: string; modelo: string; tipoJd: string; fazenda: string;
  codigo: string; descricao: string; horasMotor: number | null; lat: number | null; lon: number | null;
}

const num = (v: unknown): number | null => (v == null ? null : Number(v));
const cat = (v: unknown): Cat => (v === "GRAVE" || v === "MEDIO" ? v : "INFO");
function sb() {
  const c = getSupabase();
  if (!c) throw new Error("não conectado");
  return c;
}

export async function listAlertasGrupos(dias: number): Promise<GrupoAlerta[]> {
  const { data, error } = await sb().rpc("app_alertas_grupos_rpc", { p_dias: dias });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    principalId: String(r["principal_id"]), maquina: String(r["maquina"] ?? ""), serial: String(r["serial"] ?? ""), modelo: String(r["modelo"] ?? ""),
    tipoJd: String(r["tipo_jd"] ?? ""), fazenda: String(r["fazenda"] ?? ""), chave: String(r["chave"]), codigo: String(r["codigo"] ?? ""),
    descricao: String(r["descricao"] ?? ""), categoria: cat(r["categoria"]),
    eventos: Number(r["eventos"]), eventos24h: Number(r["eventos_24h"]), eventos7d: Number(r["eventos_7d"]), dias7d: Number(r["dias_7d"]), diasTotal: Number(r["dias_total"]),
    primeiro: String(r["primeiro"]), ultimo: String(r["ultimo"]), horasMotor: num(r["horas_motor"]), lat: num(r["lat"]), lon: num(r["lon"]),
    reconhecido: Boolean(r["reconhecido"]), serie: ((r["serie"] as unknown[]) ?? []).map(Number),
  }));
}

export async function listAlertasEventos(principalId: string, dias: number): Promise<EventoAlerta[]> {
  const { data, error } = await sb().rpc("app_alertas_eventos_rpc", { p_principal: principalId, p_dias: dias });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    alertaId: Number(r["alerta_id"]), inicio: String(r["inicio"]), categoria: cat(r["categoria"]), codigo: String(r["codigo"] ?? ""),
    descricao: String(r["descricao"] ?? ""), duracaoS: num(r["duracao_s"]), horasMotor: num(r["horas_motor"]), lat: num(r["lat"]), lon: num(r["lon"]),
  }));
}

export async function listAlertasGraves(limite: number, dias: number): Promise<AlertaGrave[]> {
  const { data, error } = await sb().rpc("app_alertas_graves_rpc", { p_limite: limite, p_dias: dias });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    alertaId: Number(r["alerta_id"]), inicio: String(r["inicio"]), principalId: String(r["principal_id"]), maquina: String(r["maquina"] ?? ""),
    serial: String(r["serial"] ?? ""), modelo: String(r["modelo"] ?? ""), tipoJd: String(r["tipo_jd"] ?? ""), fazenda: String(r["fazenda"] ?? ""),
    codigo: String(r["codigo"] ?? ""), descricao: String(r["descricao"] ?? ""), horasMotor: num(r["horas_motor"]), lat: num(r["lat"]), lon: num(r["lon"]),
  }));
}

/** Alertas do Hub chegam a cada 15 min; a tela atualiza a cada 3 min. */
export function useAlertasGrupos(dias = 60) {
  return useQuery({ queryKey: ["alertas-grupos", dias], queryFn: () => listAlertasGrupos(dias), refetchInterval: 180_000, staleTime: 90_000, retry: false });
}
export function useAlertasGraves(limite = 10, dias = 30) {
  return useQuery({ queryKey: ["alertas-graves", limite, dias], queryFn: () => listAlertasGraves(limite, dias), refetchInterval: 180_000, staleTime: 90_000, retry: false });
}
export function useAlertasEventos(principalId: string | null, dias = 60) {
  return useQuery({ queryKey: ["alertas-eventos", principalId, dias], queryFn: () => listAlertasEventos(principalId!, dias), enabled: !!principalId, staleTime: 60_000, retry: false });
}

/* ---------- situação: ativo, recorrente, persistente ---------- */
const H = 3600_000, D = 24 * H;
export interface Situacao { ativo: boolean; recorrente: boolean; persistente: boolean }
/**
 * Ativo: houve registro nas últimas 24 h.
 * Recorrente: apareceu em 3 ou mais dos últimos 7 dias.
 * Persistente: aparece há 14+ dias, em 10+ dias diferentes, e ainda ocorreu nos últimos 3 dias.
 */
export function situacaoDe(g: Pick<GrupoAlerta, "ultimo" | "primeiro" | "dias7d" | "diasTotal">, agora = Date.now()): Situacao {
  const ult = new Date(g.ultimo).getTime(), pri = new Date(g.primeiro).getTime();
  return {
    ativo: agora - ult <= D,
    recorrente: g.dias7d >= 3,
    persistente: g.diasTotal >= 10 && ult - pri >= 14 * D && agora - ult <= 3 * D,
  };
}
export const haQuanto = (iso: string) => formatDistanceToNowStrict(new Date(iso), { locale: ptBR, addSuffix: true });
export const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Cuiaba", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const urlMapa = (lat: number, lon: number) => `https://www.google.com/maps?q=${lat},${lon}`;

export const TIPO_MAQUINA: Record<string, string> = {
  Combine: "Colheitadeira", "Cotton Harvester": "Colhedora de algodão", Tractor: "Trator", Sprayer: "Pulverizador", Planter: "Plantadeira",
  "Dry Spreader": "Distribuidor", "Self-Propelled Forage Harvester": "Forrageira", Loader: "Carregadeira",
};
export const tipoMaquina = (t: string) => TIPO_MAQUINA[t] ?? (t || "Outro");

/* ---------- texto em português ---------- */
const TRAD: Record<string, string> = {
  "brake lights circuit fault.": "Falha no circuito das luzes de freio",
  "wireless internet connection fault": "Wi-Fi conectado, mas sem internet",
  "the display is unable to communicate with the machine.": "Monitor sem comunicação com a máquina",
  "high density material": "Material de alta densidade (risco de sobrecarga da caixa)",
  "water-in-fuel circuit fault.": "Falha no circuito de água no combustível",
  "solution pressure too low": "Pressão da solução muito baixa",
  "l1 boomtrac sensor communication fault": "Falha de comunicação do sensor BoomTrac L1",
  "l2 boomtrac sensor communication fault": "Falha de comunicação do sensor BoomTrac L2",
  "r1 boomtrac sensor communication fault": "Falha de comunicação do sensor BoomTrac R1",
  "r2 boomtrac sensor communication fault": "Falha de comunicação do sensor BoomTrac R2",
  "calibrate tcm": "Calibrar o módulo TCM",
  "tcm not calibrated.": "TCM não calibrado",
  "see & spray camera imu faulted": "Falha na IMU da câmera See & Spray",
  "engine derated.": "Motor com potência reduzida",
  "wheel speed sensor out of calibration range": "Sensor de velocidade da roda fora da calibração",
  "electrical system": "Sistema elétrico",
  "electrical system circuit fault.": "Falha em circuito do sistema elétrico",
  "jdlink communications antenna fault.": "Falha na antena de comunicação do JDLink",
  "jdlink gps antenna circuit fault.": "Falha no circuito da antena GPS do JDLink",
  "knife bank actuator": "Atuador do banco de facas",
  "knife bank faulted while harvesting corn": "Falha no banco de facas durante a colheita de milho",
  "low-pressure fuel pressure low.": "Pressão do combustível baixa (linha de baixa pressão)",
  "ethernet link 1 intermittent": "Link Ethernet 1 intermitente",
  "operator presence system.": "Sistema de presença do operador",
  "lighting system": "Sistema de iluminação",
  "steering valve startup test incomplete": "Teste de partida da válvula de direção incompleto",
  "control unit unswitched power circuit fault.": "Falha na alimentação direta da unidade de controle",
  "water in fuel sensor circuit fault.": "Falha no sensor de água no combustível",
  "engine controller communication fault": "Falha de comunicação com o controlador do motor",
  "wdt lost power processing": "Transferência sem fio (WDT) perdeu energia no processamento",
  "other hcc 001881.04 rear hitch system": "Sistema de engate traseiro (HCC 1881.04)",
  "extremity and tail light circuit fault.": "Falha no circuito das luzes de posição e traseiras",
  "center imu sensor communication fault": "Falha de comunicação do sensor IMU central",
  "electronic header height control problem": "Problema no controle eletrônico de altura da plataforma",
  "fuel level low.": "Nível de combustível baixo",
  "fuel level": "Nível de combustível",
  "wheel angle sensor voltage extremely low.": "Tensão do sensor de ângulo da roda extremamente baixa",
  "calibration procedures problem": "Problema nos procedimentos de calibração",
  "transmission system": "Sistema de transmissão",
  "gps position degradation": "Degradação da posição GPS",
  "global navigation satellite system (gnss) position degradation": "Degradação da posição GNSS",
  "internal processing fault": "Falha de processamento interno",
  "feeder house fore/aft tilt position problem": "Problema na posição de inclinação do alimentador (frente/trás)",
  "feeder house fore/aft adjust system problem": "Problema no ajuste do alimentador (frente/trás)",
  "tractor brake light circuit fault.": "Falha no circuito da luz de freio do trator",
  "implement can communication fault": "Falha de comunicação CAN do implemento",
  "steering system": "Sistema de direção",
  "communication system message missing.": "Mensagem do sistema de comunicação ausente",
  "radio system": "Sistema de rádio",
  "imu calibration performance issue": "Desempenho da calibração da IMU abaixo do esperado",
  "park brake applied while vehicle in motion": "Freio de estacionamento acionado com a máquina em movimento",
  "park brake engaged while machine is moving": "Freio de estacionamento acionado com a máquina em movimento",
  "temperature actuator stuck": "Atuador de temperatura travado",
  "fuel level sensor circuit fault.": "Falha no circuito do sensor de nível de combustível",
  "communication fault.": "Falha de comunicação",
  "the following rows have a downforce sensor or harness issue:": "Linhas com problema no sensor de pressão (downforce) ou no chicote",
  "charge air cooler temperature sensor circuit fault.": "Falha no sensor de temperatura do intercooler",
  "these rows are not planting near target rate:": "Linhas plantando longe da taxa-alvo",
  "fuel pressure very low.": "Pressão de combustível muito baixa",
  "rows not planting due to section control:": "Linhas sem plantar por controle de seções",
  "camera not transmitting images": "Câmera sem transmitir imagens",
  "camera not detected": "Câmera não detectada",
  "ladder position circuit fault": "Falha no circuito da posição da escada",
  "gps receiver fault": "Falha no receptor GPS",
  "engine system": "Sistema do motor",
  "reel extend/retract resume problem": "Problema ao retomar avanço/recuo do molinete",
  "park brake": "Freio de estacionamento",
  "rowsense™ sensor voltage low": "Tensão baixa no sensor RowSense",
  "nozzle valve open circuit": "Circuito aberto na válvula do bico",
  "the following row unit controllers are offline": "Controladores de linha desligados",
  "controller communication error": "Erro de comunicação do controlador",
  "the following rows have a seed sensor or harness issue:": "Linhas com problema no sensor de sementes ou no chicote",
  "suspended front axle sensor supply circuit fault.": "Falha na alimentação do sensor do eixo dianteiro suspenso",
  "can bus 2 communication system": "Comunicação do barramento CAN 2",
  "rotational alarm system": "Sistema de alarme de rotação",
  "communication system": "Sistema de comunicação",
  "communication system problem": "Problema no sistema de comunicação",
  "starfire ethernet message missing": "Mensagem Ethernet do StarFire ausente",
  "spinner system fault.": "Falha no sistema do distribuidor (spinner)",
  "display speaker fault.": "Falha no alto-falante do monitor",
  "dry sump lube filter pressure sensor has failed.": "Sensor de pressão do filtro de lubrificação (cárter seco) falhou",
  "charging system": "Sistema de carga",
  preventativemaintenancealert: "Manutenção preventiva",
  "warning system": "Sistema de aviso",
  "turbocharger inlet temperature sensor circuit fault.": "Falha no sensor de temperatura de entrada do turbo",
  "fuel temperature circuit fault.": "Falha no circuito da temperatura do combustível",
  "courtesy light circuit fault.": "Falha no circuito da luz de cortesia",
  "solution system": "Sistema de solução",
  "height sensor mismatch. downforce performance may be degraded.": "Divergência nos sensores de altura (o downforce pode perder desempenho)",
  "navigation bar fault.": "Falha na barra de navegação",
  "low-pressure fuel pressure circuit fault.": "Falha no circuito de pressão do combustível (baixa pressão)",
  "chas control unit communication fault.": "Falha de comunicação da unidade de controle do chassi",
  "moistener system problem": "Problema no sistema umedecedor",
  "system 1 upper level sensor feedback voltage low": "Tensão baixa no sensor de nível superior do sistema 1",
  "handler pressure sensors not calibrated": "Sensores de pressão do handler não calibrados",
  "dcm problem": "Problema no módulo DCM",
  "scm problem": "Problema no módulo SCM",
  "system 1 pump pressure too high": "Pressão da bomba do sistema 1 muito alta",
  "prodrive, fault": "Falha no ProDrive",
  "engine air filter restriction sensor circuit fault.": "Falha no sensor de restrição do filtro de ar do motor",
  "implement control unit communication fault.": "Falha de comunicação da unidade de controle do implemento",
  "air throttle valve position fault.": "Falha na posição da válvula de aceleração de ar",
  "soil manipulation unit (smu) electrical system fault": "Falha elétrica na unidade de manipulação de solo (SMU)",
  "turbocharger actuator internal fault.": "Falha interna no atuador do turbo",
  "mtg disconnected.": "MTG desconectado",
  "pto power generation": "Geração de energia pela TDP",
  "tailings monitor problem": "Problema no monitor de retorno",
  "mode change issue": "Problema na mudança de modo",
  "see & spray domain controller (ssdc) ethernet communication fault": "Falha de comunicação Ethernet do controlador See & Spray (SSDC)",
  "air supply system": "Sistema de suprimento de ar",
  "vehicle identification fault.": "Falha na identificação do veículo",
  "engine fan speed very low.": "Rotação do ventilador do motor muito baixa",
  "fuel rail pressure extremely low.": "Pressão do rail de combustível extremamente baixa",
  "fuel rail pressure low.": "Pressão do rail de combustível baixa",
  "fuel rail pressure sensor circuit fault.": "Falha no circuito do sensor de pressão do rail",
  "water in fuel detected.": "Água no combustível detectada",
  "exhaust manifold temperature extremely high.": "Temperatura do coletor de escape extremamente alta",
  "main gearcase pressure sensor problem": "Problema no sensor de pressão da caixa de engrenagens principal",
  "charge air cooler temperature extremely high.": "Temperatura do intercooler extremamente alta",
  "coolant level extremely low.": "Nível do líquido de arrefecimento extremamente baixo",
  "coolant pressure extremely low.": "Pressão do arrefecimento extremamente baixa",
  "front axle driveshaft damage detected.": "Dano detectado no cardã do eixo dianteiro",
  "hydrostatic charge pressure setpoint not reached": "Pressão de carga hidrostática não atingiu o valor-alvo",
  "hydrostatic charge pressure switch problem": "Problema no pressostato de carga hidrostática",
  "solution system pressure low critically severe": "Pressão do sistema de solução criticamente baixa",
  "control unit ptp problem": "Problema PTP na unidade de controle (transmissão foi para neutro)",
  "turbocharger inlet exhaust temperature high.": "Temperatura de escape na entrada do turbo alta",
  "high-pressure fuel pump control valve not responding.": "Válvula de controle da bomba de alta pressão sem resposta",
};

/** Título do alerta em português; se ainda não houver tradução, devolve o texto original da John Deere. */
export function tituloPt(descricao: string): { texto: string; traduzido: boolean } {
  const d = (descricao ?? "").trim();
  const t = d.split(" - ")[0]!.trim();
  if (/^transmission\b/i.test(d)) {
    if (/two range automatic/i.test(d)) return { texto: "Transmissão: problema no automático de duas faixas", traduzido: true };
    if (/power shift/i.test(d)) return { texto: "Transmissão: problema na troca de marcha (powershift)", traduzido: true };
    if (/post failure/i.test(d)) return { texto: "Transmissão: falha no teste de partida (POST)", traduzido: true };
  }
  const k = t.toLowerCase();
  const direto = TRAD[k];
  if (direto) return { texto: direto, traduzido: true };
  let m = /^seed bin (\d) is almost empty/i.exec(t);
  if (m) return { texto: `Caixa de sementes ${m[1]} quase vazia`, traduzido: true };
  if (/^unknown dtc/i.test(t)) return { texto: "Código de falha não catalogado pela John Deere", traduzido: true };
  m = /^other\s+\w+\s+([\d.]+)/i.exec(t);
  if (m) return { texto: `Outro código de falha (${m[1]})`, traduzido: true };
  if (/^[\d.]+$/.test(t)) return { texto: `Código de falha sem descrição (${t})`, traduzido: true };
  if (t === "-" || t === "") return { texto: "Alerta sem descrição", traduzido: true };
  return { texto: t, traduzido: false };
}
/** Parte do texto original depois do título (a orientação da John Deere), em inglês. */
export const detalheOriginal = (descricao: string) => { const i = descricao.indexOf(" - "); return i < 0 ? "" : descricao.slice(i + 3).trim(); };
