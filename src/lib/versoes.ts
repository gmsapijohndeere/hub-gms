import type { Tela } from "./guias";

/**
 * Histórico de versões do VAR, da mais nova para a mais antiga. A primeira da lista é a versão no ar.
 * A cada publicação que o usuário percebe: some um item na versão do dia ou abra uma nova no topo.
 * Texto para quem usa no campo: o que mudou e para que serve, sem termo técnico.
 */
export type TipoMudanca = "novo" | "melhoria" | "correcao";
export interface Mudanca { tipo: TipoMudanca; texto: string; /** tela onde a mudança aparece */ tela?: Tela; /** só interessa à equipe: quem entra pela fazenda não vê */ equipe?: boolean }
export interface Versao { numero: string; data: string; nome: string; resumo: string; itens: Mudanca[] }

export const VERSOES: Versao[] = [
  { numero: "2.0", data: "2027-01-01", nome: "Súmula na mão", resumo: "Terceiro sem sinal? A fazenda lança os hectares e o placar não fica para trás.", itens: [
    { tipo: "novo", texto: "Mapa de colheita corrigido: o VAR limpa as leituras ruins, iguala as colheitadeiras e as passadas e mostra a produtividade do talhão sem as faixas de máquina. A cor diz quanto cada parte está acima ou abaixo da média: talhão uniforme aparece com poucas cores. Sai na segunda folha do PDF da operação e também como camada na tela.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "melhoria", texto: "PDF da operação: todas as máquinas em uma folha só, com a figura, o operador e o uso do motor (na colheita, separado em colhendo, manobra, descarregando parado, ocioso e deslocamento). Desempenho, consumo de combustível (por hora, por hectare e total) e clima ficam na primeira folha, abaixo da legenda de cores, a velocidade média ganhou cartão próprio e você escolhe o que vai junto com o mapa.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "correcao", texto: "Mapa do talhão: quando a John Deere apaga ou junta uma das operações do trabalho, o mapa sai com as demais em vez de dar erro 404.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "melhoria", texto: "Toque no aviso de alerta grave e o VAR já abre aquele alerta, com o botão Compartilhar imagem pronto.", tela: "/alertas" },
    { tipo: "melhoria", texto: "Plantio e colheita em andamento de cara nova: porcentagem, hectares feitos e o que falta em destaque, no geral, por fazenda e por talhão.", tela: "/visao-geral" },
    { tipo: "novo", texto: "Lançar hectares: registre o que foi feito quando o terceiro está sem sinal ou a máquina não enviou. Entra nos relatórios na hora e, se o dado da máquina chegar, ele vale no lugar.", tela: "/lancar" },
  ] },
  { numero: "1.9", data: "2026-12-30", nome: "Cartão na mão", resumo: "O juiz mostra o cartão; agora você mostra para o time inteiro.", itens: [
    { tipo: "novo", texto: "O VAR se atualiza sozinho quando sai versão nova: ao voltar para o app, na troca de tela ou, no painel TV, na hora." },
    { tipo: "melhoria", texto: "Visão geral, painel de colheita e andamento abrem mais rápido quando os dados não mudaram." },
    { tipo: "correcao", texto: "See & Spray na tela Trabalho e no PDF da operação: área aplicada e taxa agora iguais às do Operations Center.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "novo", texto: "Relatório diário com a pulverização seletiva: quando houver aplicação no dia, saem as máquinas, os talhões, a calda usada e a economia, na tela e no PDF.", tela: "/resumo-diario" },
    { tipo: "novo", texto: "A tela Pulverização seletiva agora aparece para quem acessa a fazenda, com os dados das suas fazendas.", tela: "/seletiva" },
    { tipo: "novo", texto: "Alerta em imagem: abra o alerta e toque em Compartilhar imagem para mandar no grupo. Vai a figura da máquina, o tipo do alerta, o que a John Deere orienta e os números dele. No computador, dá para baixar ou copiar.", tela: "/alertas" },
    { tipo: "melhoria", texto: "Alertas mais rápidos: o VAR busca a cada 5 minutos nas máquinas que estão trabalhando, dia e noite, e de hora em hora nas demais.", tela: "/alertas" },
    { tipo: "melhoria", texto: "Alertas todos em português: o título e a orientação da John Deere saem traduzidos na tela, na imagem e no aviso do celular.", tela: "/alertas" },
    { tipo: "correcao", texto: "Pulverização seletiva: no See & Spray, área, calda e economia agora seguem o Operations Center. No SaveFarm entram só as máquinas equipadas.", tela: "/seletiva", equipe: true },
    { tipo: "correcao", texto: "Pulverização seletiva: trabalho do SaveFarm aplicado na taxa alvo, ou acima dela, é área total e saiu da conta, mesmo com SF no nome do produto.", tela: "/seletiva", equipe: true },
    { tipo: "melhoria", texto: "Pulverização seletiva com a marca de cada sistema: azul para o SaveFarm e verde para o See & Spray, nos cartões e nos gráficos.", tela: "/seletiva", equipe: true },
  ] },
  { numero: "1.8", data: "2026-12-30", nome: "O VAR chama", resumo: "Pediu o mapa? Pode sair de campo: o VAR chama quando o lance estiver pronto.", itens: [
    { tipo: "novo", texto: "Avise-me quando ficar pronto: se a John Deere demorar para preparar o mapa, peça o aviso, feche a tela e receba a notificação. O toque abre o mapa do talhão.", tela: "/analisar-trabalho", equipe: true },
  ] },
  { numero: "1.7", data: "2026-12-29", nome: "Jogo coletivo", resumo: "O lance agora é do talhão inteiro: todas as máquinas no mesmo replay.", itens: [
    { tipo: "novo", texto: "Trabalho por talhão: um cartão só para cada operação no talhão, com todas as máquinas e dias juntos.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "novo", texto: "Mapa do talhão completo: junta as máquinas e as operações do mesmo trabalho, e o talhão aparece inteiro, com o que falta em cinza.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "melhoria", texto: "O PDF da operação mostra o que cada máquina fez no talhão.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "melhoria", texto: "Onde duas operações de aplicação passaram no mesmo chão, o mapa mostra a soma das doses.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "melhoria", texto: "Colheita: onde a colhedora passou sem medir a produtividade, o mapa mostra a área colhida numa cor própria, em vez de parecer não colhida.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "novo", texto: "Limites do Supabase com os mapas guardados e quanto da saída de dados foi mapa de operação.", tela: "/sistema", equipe: true },
    { tipo: "melhoria", texto: "Mapa guardado há mais de 90 dias é apagado sozinho. Se alguém abrir de novo, ele é montado outra vez.", equipe: true },
  ] },
  { numero: "1.6", data: "2026-12-29", nome: "Replay em alta definição", resumo: "O mapa da operação mostra o lance inteiro, pronto para mandar no grupo.", itens: [
    { tipo: "melhoria", texto: "Mapa da operação pinta a faixa inteira que a máquina cobriu, com o contorno do talhão e a parte que ficou sem produto.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "melhoria", texto: "Legenda do mapa com a faixa de cada cor, os hectares e o percentual. O PDF traz também taxa alvo, velocidade e elevação.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "melhoria", texto: "O mapa abre em segundos e fica guardado: da segunda vez em diante abre na hora, para todos.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "novo", texto: "PDF da operação pronto assim que o mapa abre: um toque para compartilhar, em PDF ou em imagem.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "correcao", texto: "Área, total aplicado e consumo no PDF da operação iguais aos da tela Trabalho.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "melhoria", texto: "Os PDFs do VAR saem bem mais rápido no computador e no Android. No iPhone o jeito novo está em teste (Sistema › PDF neste aparelho).", equipe: true },
  ] },
  { numero: "1.5", data: "2026-12-29", nome: "Cabine aberta", resumo: "O VAR agora explica as próprias jogadas.", itens: [
    { tipo: "novo", texto: "Novidades: o histórico de versões, com o que mudou e onde encontrar.", tela: "/novidades" },
    { tipo: "novo", texto: "Guia em cada tela no primeiro acesso, com o que ela mostra e como navegar. Para rever, toque em Como usar, ao lado do título." },
  ] },
  { numero: "1.4", data: "2026-12-29", nome: "Adubo em campo", resumo: "Milho e algodão entram na escalação da adubação.", itens: [
    { tipo: "novo", texto: "Adubação por cultura e por aplicação, com o plano de milho e algodão da safra 26/27.", tela: "/andamento" },
    { tipo: "novo", texto: "Resumo da adubação da cultura: todas as aplicações por fazenda e por talhão, em PDF.", tela: "/andamento" },
    { tipo: "novo", texto: "Finalizar talhão: fecha o que já terminou no campo e ficou aberto por falta de dado da máquina.", tela: "/andamento", equipe: true },
    { tipo: "melhoria", texto: "Cada adubação virou uma camada própria no mapa.", tela: "/mapa" },
    { tipo: "correcao", texto: "Talhão encerrado à mão aparece como concluído também no relatório de colheita.", tela: "/andamento" },
    { tipo: "correcao", texto: "O VAR não sai mais do ar quando várias telas pesadas abrem juntas." },
  ] },
  { numero: "1.3", data: "2026-12-28", nome: "Uniforme novo", resumo: "Relatórios com a mesma camisa e as cores de cada fazenda.", itens: [
    { tipo: "novo", texto: "Plantio e colheita em andamento na Visão geral: geral, fazenda e talhão.", tela: "/visao-geral" },
    { tipo: "novo", texto: "Escolha das páginas antes de gerar os relatórios de plantio, colheita e adubação.", tela: "/andamento" },
    { tipo: "melhoria", texto: "Relatório de colheita com o mesmo desenho do plantio e linha do tempo da soja.", tela: "/andamento" },
    { tipo: "melhoria", texto: "Cada fazenda ganhou a sua cor e a sigla nas barras de andamento." },
    { tipo: "melhoria", texto: "Variedades: trocar cor, renomear e juntar direto no relatório.", tela: "/andamento", equipe: true },
    { tipo: "correcao", texto: "PDF gerado no computador sai na posição certa e com nome. No celular, sai mais rápido." },
    { tipo: "melhoria", texto: "Endereço novo: var-gms.lovable.app." },
  ] },
  { numero: "1.2", data: "2026-12-27", nome: "Sinal do campo", resumo: "Quem está em campo e quem sumiu do rádio.", itens: [
    { tipo: "novo", texto: "Conectividade: a última vez que cada máquina mandou dado.", tela: "/conectividade" },
    { tipo: "melhoria", texto: "O relatório diário chega 1 hora depois que as máquinas param, e o toque na notificação já abre o PDF.", tela: "/notificacoes" },
    { tipo: "melhoria", texto: "Relatório diário com o total da fazenda no plantio e na colheita.", tela: "/resumo-diario" },
    { tipo: "melhoria", texto: "Acesso das fazendas mais simples: menu curto, só com o que se usa no dia a dia." },
    { tipo: "melhoria", texto: "Painel da TV refeito, com quadros voltados à decisão e página de alertas.", tela: "/visao-geral", equipe: true },
    { tipo: "novo", texto: "Arquivar e trazer de volta máquina da frota.", tela: "/cadastros", equipe: true },
  ] },
  { numero: "1.1", data: "2026-12-26", nome: "Time entrosado", resumo: "O mesmo placar em todas as telas.", itens: [
    { tipo: "correcao", texto: "Área igual em todas as telas e relatórios, conferida com a John Deere." },
    { tipo: "melhoria", texto: "Alertas das máquinas em português, com a orientação do que fazer.", tela: "/alertas" },
    { tipo: "melhoria", texto: "Visão geral direta: operações de hoje, máquinas e eficiência.", tela: "/visao-geral" },
    { tipo: "melhoria", texto: "Relatório diário com o contorno do talhão e o desenho de cada máquina.", tela: "/resumo-diario" },
    { tipo: "novo", texto: "Botões para ativar e testar as notificações no aparelho.", tela: "/notificacoes" },
    { tipo: "melhoria", texto: "Painel da TV também no celular, com a tela deitada.", tela: "/visao-geral", equipe: true },
  ] },
  { numero: "1.0", data: "2026-12-25", nome: "Apito inicial", resumo: "O Hub GMS vira VAR, Verificação Agrícola Remota.", itens: [
    { tipo: "novo", texto: "Nome novo e o agrônomo do VAR na cabine." },
    { tipo: "novo", texto: "Central de notificações por fazenda.", tela: "/notificacoes" },
    { tipo: "novo", texto: "Relatório diário da fazenda, que o próprio gerente gera.", tela: "/resumo-diario" },
    { tipo: "novo", texto: "Acesso por fazenda: cada uma vê só o que é dela." },
    { tipo: "novo", texto: "Ajustes: tirar da conta um teste ou lançar o que a máquina não enviou.", tela: "/andamento", equipe: true },
    { tipo: "novo", texto: "GMS × Terceiros: a colheita da frota própria e dos parceiros.", tela: "/terceiros", equipe: true },
  ] },
  { numero: "0.6", data: "2026-12-23", nome: "Linha de passe", resumo: "Projeto de linhas para pulverização e plantio.", itens: [
    { tipo: "novo", texto: "Projeto de Linhas: avaliar e criar linhas por talhão, com drenos e bordadura.", equipe: true },
  ] },
  { numero: "0.5", data: "2026-12-20", nome: "Telão do estádio", resumo: "Indicadores e metas à vista.", itens: [
    { tipo: "novo", texto: "Eficiência das máquinas, com a meta de 70% de utilização.", tela: "/visao-geral" },
    { tipo: "novo", texto: "Painel para TV.", tela: "/visao-geral", equipe: true },
    { tipo: "novo", texto: "Previsão de colheita da soja por talhão.", tela: "/visao-geral", equipe: true },
    { tipo: "novo", texto: "Pulverização seletiva: uso e economia de calda.", tela: "/seletiva", equipe: true },
  ] },
  { numero: "0.4", data: "2026-12-19", nome: "Cartão na mão", resumo: "Alertas das máquinas e a primeira colheita no relatório.", itens: [
    { tipo: "novo", texto: "Painel de alertas das máquinas: graves, médios e informações.", tela: "/alertas" },
    { tipo: "novo", texto: "Relatório de colheita por fazenda e talhão.", tela: "/andamento" },
    { tipo: "novo", texto: "Escolha da safra, de 01/09 a 31/08.", equipe: true },
  ] },
  { numero: "0.3", data: "2026-12-18", nome: "Súmula da partida", resumo: "Relatórios padronizados e PDF no celular.", itens: [
    { tipo: "novo", texto: "Relatórios operacionais de máquinas: plantio, pulverização, adubação e colheita.", tela: "/analisar-maquina", equipe: true },
    { tipo: "melhoria", texto: "PDFs no padrão GMS, sempre em paisagem e com nome pronto." },
    { tipo: "novo", texto: "PDF gerado no celular, pronto para compartilhar." },
  ] },
  { numero: "0.2", data: "2026-12-17", nome: "Escalação", resumo: "Cara nova, mapa e planejamento.", itens: [
    { tipo: "novo", texto: "Menu, filtros, Visão geral e Mapa.", tela: "/mapa" },
    { tipo: "novo", texto: "Relatório de plantio com mapa por variedade e linha do tempo.", tela: "/andamento" },
    { tipo: "novo", texto: "Linha do tempo das horas de operação de cada máquina.", tela: "/analisar-maquina" },
    { tipo: "novo", texto: "Planejamento de plantio, colheita e aplicação com datas.", tela: "/planejamento", equipe: true },
    { tipo: "novo", texto: "Usuários com convite, cadastro de operadores e turnos.", tela: "/cadastros", equipe: true },
  ] },
  { numero: "0.1", data: "2026-12-08", nome: "Aquecimento", resumo: "Os primeiros toques na bola, ainda como Hub GMS.", itens: [
    { tipo: "novo", texto: "Mapa e PDF de cada operação, com os dados da máquina.", tela: "/analisar-trabalho", equipe: true },
    { tipo: "novo", texto: "Adubação sólida: planejado × realizado por talhão.", tela: "/andamento" },
  ] },
];

export const VERSAO_ATUAL = VERSOES[0]!.numero;
/** O histórico que a pessoa vê: quem entra pela fazenda não recebe itens de telas que ela não tem. */
export function versoesPara(daFazenda: boolean, lista: Versao[] = VERSOES): Versao[] {
  return daFazenda ? lista.map((v) => ({ ...v, itens: v.itens.filter((i) => !i.equipe) })).filter((v) => v.itens.length > 0) : lista;
}
