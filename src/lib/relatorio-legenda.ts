/**
 * Legendas discretas dos relatórios de máquinas (plantio, pulverização/adubação e colheita).
 * Faixa pequena no rodapé da página explicando cada índice; os estados seguem o critério da John Deere (JDLink).
 */

export type ItemLegenda = readonly [termo: string, texto: string];

const EF: ItemLegenda = ["Ef. operacional", "hectares por hora de operação (área ÷ horas)."];
const VEL: ItemLegenda = ["Velocidade", "média das velocidades ponderada pelas horas."];
const CONS: ItemLegenda = ["Consumo", "litros de diesel por hectare."];
const CUSTO: ItemLegenda = ["Custo", "consumo × preço do diesel, em R$ por hectare."];
const MOTOR: ItemLegenda = ["Utilização do motor", "parcela do tempo de motor ligado em cada estado."];

const ESTADOS_TRATOR: ItemLegenda[] = [
  ["Trabalhando", "motor ligado e máquina entre 0 e 20 km/h, ou parada com tomada de força acima de 200 rpm (inclui cabeceiras)."],
  ["Transporte", "deslocamento acima de 20 km/h."],
  ["Ocioso", "motor ligado, máquina e tomada de força paradas."],
];
const ESTADOS_PULVERIZADOR: ItemLegenda[] = [
  ["Trabalhando", "motor ligado com aplicação de produto ativa."],
  ["Transporte", "em deslocamento (acima de 0,5 km/h) sem aplicar."],
  ["Ocioso", "motor ligado, máquina parada e sem aplicar."],
];
const ESTADOS_COLHEITADEIRA: ItemLegenda[] = [
  ["Trabalhando", "colhendo, colhendo e descarregando, descarga parada e manobra (cabeceira com separador ligado)."],
  ["Transporte", "deslocamento com separador desligado, acima de 16 km/h ou com a chave de estrada ligada."],
  ["Ocioso", "motor ligado e máquina parada, com o tanque cheio ou não."],
];

const ESTADOS_COLHEITA_DETALHE: ItemLegenda[] = [
  ["Colhendo", "colhendo, com ou sem descarga em movimento."],
  ["Manobra", "cabeceira com separador ligado."],
  ["Descarregando parado", "descarga com a máquina parada, sem colher."],
  ["Ocioso", "motor ligado e máquina parada, com o tanque cheio ou não."],
  ["Deslocamento", "transporte com separador desligado, abaixo ou acima de 16 km/h."],
];

export const LEGENDA = {
  /** Plantio e colheita: tabelas por fazenda e máquina. */
  tabelaOperacao: [EF, VEL, CONS, CUSTO] as ItemLegenda[],
  /** Plantio: gráficos de desempenho. */
  desempenhoPlantio: [MOTOR, ...ESTADOS_TRATOR, ["Eficiência operacional", "ha por hora, com a média do período na linha tracejada."]] as ItemLegenda[],
  /** Colheita: gráficos de desempenho. */
  desempenhoColheita: [MOTOR, ...ESTADOS_COLHEITADEIRA, ["Eficiência operacional", "ha por hora, com a média do período na linha tracejada."]] as ItemLegenda[],
  /** Colheita com estados detalhados da colheitadeira de grãos. */
  desempenhoColheitaDetalhe: [MOTOR, ...ESTADOS_COLHEITA_DETALHE, ["Eficiência operacional", "ha por hora, com a média do período na linha tracejada."]] as ItemLegenda[],
  /** Estados da colheitadeira de grãos, para a folha das máquinas do relatório de operação. */
  estadosColheita: ESTADOS_COLHEITA_DETALHE,
  /** Pulverização e adubação: resumo da semana. */
  semanalResumo: [
    ["Ef. operacional", "hectares por hora trabalhada."],
    ["Custo por hectare", "consumo de diesel × preço do diesel."],
    ["Utilização", "parcela do tempo de motor ligado em que a máquina estava trabalhando; padrão GMS de 70%."],
    ["Área estimada", "horas trabalhando × velocidade média × largura de trabalho de 30,6 m."],
  ] as ItemLegenda[],
  semanalPulverizadores: [EF, VEL, CONS, CUSTO, ...ESTADOS_PULVERIZADOR] as ItemLegenda[],
  semanalDistribuidores: [EF, VEL, CONS, CUSTO, ...ESTADOS_TRATOR] as ItemLegenda[],
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Faixa de legenda para o rodapé da página (posicionada acima do rodapé institucional). */
export function legendaHtml(itens: ItemLegenda[]): string {
  return `<div class="slg">${itens.map(([t, x]) => `<span><b>${esc(t)}</b> ${esc(x)}</span>`).join("")}</div>`;
}

export const CSS_LEGENDA = `
.sem .slg { position:absolute; left:11mm; right:11mm; bottom:12mm; display:flex; flex-wrap:wrap; gap:1px 14px; padding-top:3px; border-top:.5px solid #D9D8C9; font-size:7.2px; line-height:1.4; color:#8C8B7C; }
.sem .slg b { font-weight:700; color:#7A796A; }
`;
