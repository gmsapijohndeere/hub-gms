import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { ptBR } from "date-fns/locale";
import { getSupabase, todasAsLinhas } from "./supabase";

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
  return (await todasAsLinhas((a, b) => sb().rpc("app_alertas_grupos_rpc", { p_dias: dias }).range(a, b))).map((r) => ({
    principalId: String(r["principal_id"]), maquina: String(r["maquina"] ?? ""), serial: String(r["serial"] ?? ""), modelo: String(r["modelo"] ?? ""),
    tipoJd: String(r["tipo_jd"] ?? ""), fazenda: String(r["fazenda"] ?? ""), chave: String(r["chave"]), codigo: String(r["codigo"] ?? ""),
    descricao: String(r["descricao"] ?? ""), categoria: cat(r["categoria"]),
    eventos: Number(r["eventos"]), eventos24h: Number(r["eventos_24h"]), eventos7d: Number(r["eventos_7d"]), dias7d: Number(r["dias_7d"]), diasTotal: Number(r["dias_total"]),
    primeiro: String(r["primeiro"]), ultimo: String(r["ultimo"]), horasMotor: num(r["horas_motor"]), lat: num(r["lat"]), lon: num(r["lon"]),
    reconhecido: Boolean(r["reconhecido"]), serie: ((r["serie"] as unknown[]) ?? []).map(Number),
  }));
}

/** O que o painel, a visão geral e a frota precisam de cada problema: 10 vezes menor que a lista completa da página de Alertas. */
export type AlertaPainel = Pick<GrupoAlerta, "principalId" | "maquina" | "serial" | "tipoJd" | "fazenda" | "chave" | "descricao" | "categoria" | "eventos7d" | "dias7d" | "diasTotal" | "primeiro" | "ultimo"> & { terceiro: boolean };
export async function listAlertasPainel(): Promise<AlertaPainel[]> {
  return (await todasAsLinhas((a, b) => sb().rpc("app_alertas_painel_rpc", { p_dias: 60, p_recentes: 14 }).range(a, b))).map((r) => ({
    principalId: String(r["principal_id"]), maquina: String(r["maquina"] ?? ""), serial: String(r["serial"] ?? ""), tipoJd: String(r["tipo_jd"] ?? ""), fazenda: String(r["fazenda"] ?? ""),
    chave: String(r["chave"]), descricao: String(r["descricao"] ?? ""), categoria: cat(r["categoria"]), eventos7d: Number(r["eventos_7d"]), dias7d: Number(r["dias_7d"]), diasTotal: Number(r["dias_total"]),
    primeiro: String(r["primeiro"]), ultimo: String(r["ultimo"]), terceiro: Boolean(r["terceiro"]),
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

/** Lista completa, só para a página de Alertas. */
export function useAlertasGrupos(dias = 60) {
  return useQuery({ queryKey: ["alertas-grupos", dias], queryFn: () => listAlertasGrupos(dias), retry: false });
}
export function useAlertasPainel() {
  return useQuery({ queryKey: ["alertas-painel"], queryFn: listAlertasPainel, retry: false });
}
export function useAlertasGraves(limite = 10, dias = 30) {
  return useQuery({ queryKey: ["alertas-graves", limite, dias], queryFn: () => listAlertasGraves(limite, dias), retry: false });
}
export function useAlertasEventos(principalId: string | null, dias = 60) {
  return useQuery({ queryKey: ["alertas-eventos", principalId, dias], queryFn: () => listAlertasEventos(principalId!, dias), enabled: !!principalId, retry: false });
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
  "battery voltage extremely low.": "Tensão da bateria extremamente baixa",
  "battery voltage low.": "Tensão da bateria baixa",
  "tailings system problem": "Problema no sistema de retorno (retrilha)",
  "draper speed adjust system problem": "Problema no ajuste de velocidade da esteira da plataforma",
  "draper belt speed sensor problem": "Problema no sensor de velocidade da esteira da plataforma",
  "reel raise/lower adjust system problem": "Problema no ajuste de altura do molinete",
  "reel raise/lower resume problem": "Problema ao retomar a altura do molinete",
  "reel/belt speed adjust system problem": "Problema no ajuste de velocidade do molinete e da esteira",
  "chopper speed system": "Rotação do picador de palha",
  "chopper speed problem": "Problema na rotação do picador de palha",
  "chopper position system problem": "Problema na posição do picador de palha",
  "heating ventilating and air conditioning system problem": "Problema no ar-condicionado da cabine",
  "heating and air conditioning": "Ar-condicionado da cabine",
  "refrigerant pressure sensor circuit fault.": "Falha no sensor de pressão do gás do ar-condicionado",
  "refrigerant pressure very low.": "Pressão do gás do ar-condicionado muito baixa",
  "coolant level very low.": "Nível do líquido de arrefecimento muito baixo",
  "engine coolant level low.": "Nível do líquido de arrefecimento baixo",
  "coolant temperature sensor circuit fault.": "Falha no sensor de temperatura do arrefecimento",
  "engine coolant temperature circuit fault.": "Falha no circuito da temperatura do arrefecimento",
  "threshing speed system": "Rotação do cilindro de trilha",
  "threshing clearance adjust problem": "Problema no ajuste da abertura do côncavo",
  "threshing pressure sensor problem": "Problema no sensor de pressão da trilha",
  "power distribution system": "Distribuição de energia elétrica",
  "power distribution system problem": "Problema na distribuição de energia elétrica",
  "park brake system problem": "Problema no freio de estacionamento",
  "park brake pressure low": "Pressão do freio de estacionamento baixa",
  "clean grain elevator speed system": "Rotação do elevador de grãos limpos",
  "chaffer adjust system problem": "Problema no ajuste da peneira superior",
  "remote chaffer adjust system problem": "Problema no ajuste remoto da peneira superior",
  "sieve adjust system problem": "Problema no ajuste da peneira inferior",
  "feed accelerator speed system": "Rotação do acelerador de alimentação",
  "conveyor auger speed system": "Rotação das roscas transportadoras",
  "cleaning fan speed adjust system problem": "Problema no ajuste da rotação do ventilador de limpeza",
  "left spreader speed system": "Rotação do espalhador de palha esquerdo",
  "fuel rail pressure very low.": "Pressão do rail de combustível muito baixa",
  "fuel pressure low.": "Pressão de combustível baixa",
  "steer left solenoid circuit fault.": "Falha no solenoide de direção para a esquerda",
  "lighting system problem": "Problema no sistema de iluminação",
  "armrest battery supply circuit fault.": "Falha na alimentação do apoio de braço",
  "diesel exhaust fluid level sensor fault.": "Falha no sensor de nível do Arla 32",
  "grain tank force sensor problem": "Problema no sensor de peso do tanque de grãos",
  "mass flow sensor problem": "Problema no sensor de fluxo de massa (produtividade)",
  "moisture sensor problem": "Problema no sensor de umidade do grão",
  "crankshaft position signal fault.": "Falha no sinal de posição do virabrequim",
  "cam position sensor signal fault.": "Falha no sinal do sensor de posição do comando",
  "multi-function lever position circuit fault": "Falha na posição da alavanca multifuncional",
  "active header height control": "Controle ativo de altura da plataforma",
  "active header height control problem": "Problema no controle ativo de altura da plataforma",
  "header raise/lower system problem": "Problema no sobe e desce da plataforma",
  "header disengaged": "Plataforma desligada",
  "separator disengaged": "Separador desligado",
  "separator engage system problem": "Problema no acionamento do separador",
  "unloading auger disengaged": "Tubo de descarga desligado",
  "cutterbar pressure adjust problem": "Problema no ajuste de pressão da barra de corte",
  "setpoint adjust system": "Ajuste dos valores de trabalho",
  "engine start problem": "Problema na partida do motor",
  "engine speed": "Rotação do motor",
  "starter system problem": "Problema no motor de partida",
  "starting system fault.": "Falha no sistema de partida",
  "mtg frequently disconnected.": "Módulo JDLink (MTG) desconecta com frequência",
  "wdt subscription expired": "Assinatura da transferência sem fio (WDT) vencida",
  "wdt dds versions": "Transferência sem fio (WDT): versões diferentes",
  "wdt dds disconnect": "Transferência sem fio (WDT) desconectada",
  "display processor error occurred after turning on the display from a completely powered-off state.": "Erro no processador do monitor ao ligar",
  "display processor unexpected shutdown.": "Monitor desligou de repente",
  "primary display unit fault": "Falha no monitor principal",
  "can bus system problem": "Problema no barramento CAN",
  "vehicle identification system": "Identificação do veículo",
  "communication system fault.": "Falha no sistema de comunicação",
  "communication system fault": "Falha no sistema de comunicação",
  "communication system.": "Sistema de comunicação",
  "ethernet disconnected": "Rede Ethernet desconectada",
  "ethernet frequent disconnects": "Rede Ethernet desconecta com frequência",
  "rear hitch control module communication fault.": "Falha de comunicação do engate traseiro",
  "comfort and light controls module fault.": "Falha no módulo de luzes e conforto",
  "field mode not activated": "Modo campo não ativado",
  "wiper system problem": "Problema no limpador de para-brisa",
  "windshield washer / wiper system problem": "Problema no limpador ou lavador de para-brisa",
  "jdlink boost terminal obstructed": "Antena JDLink Boost obstruída",
  "jd link modem unable to connect to jdlink boost wi-fi router access point": "Modem JDLink sem conexão com o JDLink Boost",
  "communication missing from starfire™ receiver": "Sem comunicação com o receptor StarFire",
  "communication missing from starfireâ„¢ receiver": "Sem comunicação com o receptor StarFire",
  "implement system.": "Sistema do implemento",
  "vehicle control unit communication fault.": "Falha de comunicação da unidade de controle do veículo",
  "the following row unit controllers are not responding to can bus commands": "Controladores de linha sem resposta",
  "seed metering system issue on the following rows": "Problema no dosador de sementes nas linhas",
  "alternator circuit fault.": "Falha no circuito do alternador",
  "tread spacing out of range": "Bitola fora da faixa",
  "system 1 level sensor feedback voltage low": "Tensão baixa no sensor de nível do sistema 1",
  "system 1 pump speed is too low": "Rotação da bomba do sistema 1 muito baixa",
  "signal interference (from jammer) -": "Interferência no sinal de GPS",
  "signal interference (from jammer)": "Interferência no sinal de GPS",
  "high pressure fuel pump pressure control valve circuit fault.": "Falha na válvula de controle da bomba de alta pressão",
  "low pressure fuel pump circuit fault.": "Falha na bomba de combustível de baixa pressão",
  "egr valve circuit fault.": "Falha no circuito da válvula EGR",
  "egr sensor circuit fault.": "Falha no sensor da EGR",
  "center boomtrac sensor communication fault": "Falha de comunicação do sensor BoomTrac central",
  "hydraulic oil temperature high.": "Temperatura do óleo hidráulico alta",
  "hydraulic oil temperature very high": "Temperatura do óleo hidráulico muito alta",
  "hydraulic oil level very low.": "Nível do óleo hidráulico muito baixo",
  "primary hydraulic pump pressure extremely low.": "Pressão da bomba hidráulica principal extremamente baixa",
  "transmission clutch slipping.": "Embreagem da transmissão patinando",
  "transmission oil pressure low.": "Pressão do óleo da transmissão baixa",
  "transmission speed sensor fault.": "Falha no sensor de rotação da transmissão",
  "autotrac™ communication fault": "Falha de comunicação do AutoTrac",
  "autotrac system inoperable": "AutoTrac fora de operação",
  "cellular network registration failed.": "Sem registro na rede celular",
  "engine cooling fan setpoint not reached.": "Ventilador do motor não atingiu a rotação pedida",
  "intake manifold air pressure sensor circuit fault.": "Falha no sensor de pressão do ar de admissão",
  "intake manifold air temperature sensor circuit fault.": "Falha no sensor de temperatura do ar de admissão",
  "lube pressure sensor out of range low": "Sensor de pressão do óleo fora da faixa",
  "suspended front axle restricted motion.": "Eixo dianteiro suspenso com movimento restrito",
  "tail light circuit fault.": "Falha no circuito da lanterna traseira",
  "left turn light current low": "Corrente baixa na seta esquerda",
  "camera not calibrated": "Câmera não calibrada",
  "n/a -": "Alerta sem descrição",
  "n/a": "Alerta sem descrição",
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
  m = /^(?:fuel )?injector #(\d) circuit fault/i.exec(t);
  if (m) return { texto: `Falha no circuito do bico injetor ${m[1]}`, traduzido: true };
  m = /^control unit (\w+) (?:overall )?problem/i.exec(t);
  if (m) return { texto: `Problema na unidade de controle ${m[1]!.toUpperCase()}`, traduzido: true };
  m = /^subnet (\d) (nozzle addressing|communication) failure/i.exec(t);
  if (m) return { texto: `${/^nozzle/i.test(m[2]!) ? "Falha no endereçamento dos bicos" : "Falha de comunicação"} da rede ${m[1]}`, traduzido: true };
  m = /^(?:vision processing )?control unit (\d) not detected/i.exec(t);
  if (m) return { texto: `Unidade de controle ${m[1]} não detectada`, traduzido: true };
  m = /^other\s+\w+\s+([\d.]+)/i.exec(t);
  if (m) return { texto: `Outro código de falha (${m[1]})`, traduzido: true };
  if (/^[\d.]+$/.test(t)) return { texto: `Código de falha sem descrição (${t})`, traduzido: true };
  if (t === "-" || t === "") return { texto: "Alerta sem descrição", traduzido: true };
  return { texto: t, traduzido: false };
}
/** Parte do texto original depois do título (a orientação da John Deere), em inglês. */
export const detalheOriginal = (descricao: string) => { const i = descricao.indexOf(" - "); return i < 0 ? "" : descricao.slice(i + 3).trim(); };
