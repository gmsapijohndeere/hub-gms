import base from "./alertas-pt.json";

/**
 * Alertas da John Deere em português. As frases ficam em alertas-pt.json, copiado em public/ porque o envio das notificações
 * (função hub-push) lê o mesmo arquivo: uma tradução nova vale nas telas e no celular.
 */
export interface Dicionario { titulos: Record<string, string>; frases: Record<string, string> }
const DIC = base as Dicionario;

/** Chave de busca: minúsculas, sem ponto final, asterisco nem espaço repetido. */
export const chaveTexto = (t: string) => t.replace(/[\u00a0\u00c2]/g, " ").replace(/\s+/g, " ").trim().replace(/[.*:\s]+$/, "").toLowerCase();

const PECA: [RegExp, string][] = [
  [/^engine oil pressure/, "pressão do óleo do motor"], [/^engine coolant temperature/, "temperatura do líquido de arrefecimento"], [/^coolant (?:temperature)/, "temperatura do líquido de arrefecimento"],
  [/^coolant pressure/, "pressão do líquido de arrefecimento"], [/^coolant level/, "nível do líquido de arrefecimento"], [/^engine oil temperature/, "temperatura do óleo do motor"], [/^engine speed/, "rotação do motor"],
  [/^hydraulic oil temperature/, "temperatura do óleo hidráulico"], [/^hydraulic oil level/, "nível do óleo hidráulico"], [/^hydraulic oil pressure/, "pressão do óleo hidráulico"], [/^transmission oil temperature/, "temperatura do óleo da transmissão"],
  [/^transmission oil pressure/, "pressão do óleo da transmissão"], [/^fuel temperature/, "temperatura do combustível"], [/^fuel level/, "nível de combustível"], [/^fuel pressure/, "pressão de combustível"], [/^fuel rail pressure/, "pressão do rail de combustível"],
  [/^exhaust (?:gas )?temperature/, "temperatura do escape"], [/^exhaust manifold temperature/, "temperatura do coletor de escape"], [/^exhaust filter/, "filtro de escape"], [/^intake (?:manifold )?air temperature/, "temperatura do ar de admissão"],
  [/^battery voltage/, "tensão da bateria"], [/^alternator/, "alternador"], [/^park brake/, "freio de estacionamento"], [/^turbocharger/, "turbo"], [/^charge air cooler temperature/, "temperatura do intercooler"], [/^def /, "sistema de ARLA"],
  [/^egr valve/, "válvula EGR"], [/^camshaft position/, "posição do comando de válvulas"], [/^crankshaft position/, "posição do virabrequim"], [/^wheel angle/, "ângulo da roda"], [/^steering/, "direção"], [/^boom/, "barra"], [/^header/, "plataforma"],
  [/^feeder house/, "alimentador"], [/^rotor/, "rotor"], [/^reel/, "molinete"], [/^cleaning fan/, "ventilador de limpeza"], [/^unloading auger/, "tubo de descarga"], [/^grain tank/, "tanque graneleiro"], [/^solution/, "sistema de solução"], [/^display/, "monitor"],
];
const TIPO: [RegExp, (p: string) => string][] = [
  [/extremely high$/, (p) => `${p} extremamente alta`], [/very high$/, (p) => `${p} muito alta`], [/extremely low$/, (p) => `${p} extremamente baixa`], [/very low$/, (p) => `${p} muito baixa`],
  [/sensor circuit fault$/, (p) => `falha no circuito do sensor: ${p}`], [/circuit fault$/, (p) => `falha no circuito: ${p}`], [/communication fault$/, (p) => `falha de comunicação: ${p}`], [/not calibrated$/, (p) => `sem calibração: ${p}`],
  [/not responding$/, (p) => `sem resposta: ${p}`], [/\bhigh$/, (p) => `${p}: valor alto`], [/\blow$/, (p) => `${p}: valor baixo`], [/(?:fault|problem|failure)$/, (p) => `problema: ${p}`],
];
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const LADO: Record<string, string> = { left: "esquerdo", right: "direito", lh: "esquerdo", rh: "direito" };

/** Título do alerta em português. Alerta que a John Deere acabou de criar sai com o texto dela, avisando que falta traduzir. */
export function tituloPt(descricao: string, dic: Dicionario = DIC): { texto: string; traduzido: boolean } {
  const d = (descricao ?? "").trim(), sim = (texto: string) => ({ texto, traduzido: true });
  const t = d.split(" - ")[0]!.trim(), k = chaveTexto(t);
  if (/^transmission\b/i.test(d)) {
    if (/two range automatic/i.test(d)) return sim("Transmissão: problema no automático de duas faixas");
    if (/power shift/i.test(d)) return sim("Transmissão: problema na troca de marcha (powershift)");
    if (/post failure/i.test(d)) return sim("Transmissão: falha no teste de partida (POST)");
  }
  const direto = dic.titulos[k];
  if (direto) return sim(direto);
  let m = /^seed bin (\d) is almost empty/.exec(k);
  if (m) return sim(`Caixa de sementes ${m[1]} quase vazia`);
  m = /^seed tank (\d) level low/.exec(k);
  if (m) return sim(`Tanque de sementes ${m[1]} com nível baixo`);
  m = /^unit (\d+) (left|right) height sensor voltage out of range (low|high)/.exec(k);
  if (m) return sim(`Sensor de altura ${LADO[m[2]!]} da unidade ${m[1]} com tensão ${m[3] === "low" ? "baixa" : "alta"}`);
  if (/^unknown dtc/.test(k)) return sim("Código de falha não catalogado pela John Deere");
  m = /^(?:fuel )?injector #(\d) circuit fault/.exec(k);
  if (m) return sim(`Falha no circuito do bico injetor ${m[1]}`);
  m = /^control unit (\w+) (?:overall )?problem/.exec(k);
  if (m) return sim(`Problema na unidade de controle ${m[1]!.toUpperCase()}`);
  m = /^subnet (\d) (nozzle addressing|communication) failure/.exec(k);
  if (m) return sim(`${/^nozzle/.test(m[2]!) ? "Falha no endereçamento dos bicos" : "Falha de comunicação"} da rede ${m[1]}`);
  m = /^(?:vision processing )?control unit (\d) not detected/.exec(k);
  if (m) return sim(`Unidade de controle ${m[1]} não detectada`);
  m = /^other\s+\w+\s+([\d.]+)/.exec(k);
  if (m) return sim(`Outro código de falha (${m[1]})`);
  if (/^[\d.]+$/.test(k)) return sim(`Código de falha sem descrição (${k})`);
  if (k === "-" || k === "") return sim("Alerta sem descrição");
  const peca = PECA.find(([r]) => r.test(k)), tipo = TIPO.find(([r]) => r.test(k));
  if (peca && tipo) return sim(maiuscula(tipo[1](peca[1])));
  return { texto: `Alerta novo, ainda sem tradução: ${t}`, traduzido: false };
}

/** Parte do texto original depois do título (a orientação da John Deere), em inglês. */
export const detalheOriginal = (descricao: string) => { const i = descricao.indexOf(" - "); return i < 0 ? "" : descricao.slice(i + 3).trim(); };

/** Orientação da John Deere em português, frase a frase; `falta` conta as que ainda não têm tradução. */
export function orientacaoPt(descricao: string, dic: Dicionario = DIC): { frases: string[]; falta: number } {
  const frases: string[] = []; let falta = 0;
  for (const f of detalheOriginal(descricao).split(/(?<=[.!])\s+(?=[A-Z0-9])/)) {
    const k = chaveTexto(f);
    if (!k) continue;
    const m = /^(?:sensor issue )?unit #(\d+) (lh|rh) position sensor problem$/.exec(k);
    const pt = dic.frases[k] ?? (m ? `Problema no sensor de posição ${LADO[m[2]!]} da unidade ${m[1]}` : undefined);
    if (!pt) falta++;
    else if (!frases.includes(pt)) frases.push(pt);
  }
  return { frases, falta };
}

/** Alerta em uma ou duas frases: o problema e o que ele causa ou pede. Usado nas notificações. */
export function resumoAlertaPt(descricao: string, max = 2, dic: Dicionario = DIC): string {
  const t = tituloPt(descricao, dic).texto;
  const uteis = orientacaoPt(descricao, dic).frases.filter((f) => !/precisa de diagnóstico|preciso (?:mais )?diagnóstico|precisar de mais/i.test(f));
  uteis.sort((a, b) => Number(/^Não use a máquina/.test(b)) - Number(/^Não use a máquina/.test(a))); // a ordem de parar vem primeiro
  return [t, ...uteis.slice(0, max)].map((f) => f.replace(/\.$/, "")).join(". ") + (uteis.length ? "." : "");
}
