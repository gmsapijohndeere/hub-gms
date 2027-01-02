/**
 * Guia de cada tela: a fala do agrônomo do VAR, o que a pessoa encontra e como navegar. Aparece no primeiro acesso à tela.
 * Bom humor de futebol na fala; a explicação é direta. Mudou a tela, muda o guia.
 */
export type Tela = "/visao-geral" | "/lancar" | "/resumo-diario" | "/mapa" | "/notificacoes" | "/analisar-maquina" | "/conectividade" | "/analisar-trabalho" | "/terceiros" | "/alertas" | "/seletiva" | "/planejamento" | "/andamento" | "/cadastros" | "/usuarios" | "/sistema" | "/novidades";
/** Para quem o item serve: "equipe" some para quem entra pela fazenda; "fazenda" só aparece para ela; "editor" some para quem só consulta. */
type Publico = "equipe" | "fazenda" | "editor";
export interface ItemGuia { nome: string; texto: string; para?: Publico }
export interface Guia { tela: Tela; nome: string; lance: string; fala: string; itens: ItemGuia[]; dica: string; para?: Publico }

export const GUIAS: Guia[] = [
  { tela: "/visao-geral", nome: "Visão geral", lance: "Bola rolando: este é o placar do dia",
    fala: "Bem-vindo à cabine do VAR! Eu fico de olho em tudo para você não precisar correr o campo inteiro. Aqui está o resumo da partida de hoje.",
    itens: [
      { nome: "Plantio e colheita em andamento", texto: "Quanto já foi feito. Toque para abrir por fazenda e por talhão." },
      { nome: "Operações de hoje", texto: "Hectares de cada operação, com a média por dia." },
      { nome: "Máquinas", texto: "Quantas estão online e quantas trabalharam hoje." },
      { nome: "Eficiência", texto: "Tempo de motor ligado trabalhando. A meta é 70%." },
      { nome: "Menu e filtros", texto: "O menu abre no canto superior esquerdo. A safra e a fazenda ficam na faixa verde.", para: "equipe" },
      { nome: "Menu", texto: "Abre no canto superior esquerdo. Você vê só o que é da sua fazenda.", para: "fazenda" },
      { nome: "Painel TV", texto: "Abre o telão, bom para deixar ligado no escritório.", para: "equipe" },
    ], dica: "“Dados até”, no topo, é a hora do último lance recebido da John Deere. Hora em amarelo quer dizer que o dado atrasou." },
  { tela: "/lancar", nome: "Lançar hectares", lance: "Gol que a câmera não pegou",
    fala: "Terceiro sem sinal ou máquina que não mandou o dado? Anota aqui que eu valido o lance e coloco no placar.",
    itens: [
      { nome: "1. O que foi feito", texto: "Plantio, colheita, pulverização, fertilizante ou preparo de solo." },
      { nome: "2. Onde", texto: "Escolha o talhão. Dá para buscar pelo número." },
      { nome: "3. Quantos hectares", texto: "Digite a área do dia ou toque em Talhão todo." },
      { nome: "4. Quem fez", texto: "Frota GMS ou o parceiro. Se a máquina enviar o dado depois, ele entra no lugar do lançamento." },
      { nome: "Lançamentos feitos", texto: "Confira, altere ou apague o que foi lançado." },
    ], dica: "Antes de salvar, olhe o aviso do que já consta no talhão, para não contar duas vezes." },
  { tela: "/resumo-diario", nome: "Relatório diário", lance: "Fim de jogo? Hora da súmula",
    fala: "Tudo o que aconteceu no dia, sem precisar de prorrogação: áreas, máquinas e cartões recebidos.",
    itens: [
      { nome: "Escolha o dia", texto: "Hoje, Ontem ou as setas para voltar no calendário." },
      { nome: "Talhões trabalhados", texto: "O que foi feito em cada um e por qual máquina." },
      { nome: "Pulverização seletiva", texto: "Quando há aplicação no dia, mostra cada máquina, os talhões, a calda usada e a economia." },
      { nome: "Utilização das máquinas", texto: "Quem jogou o tempo todo e quem ficou parado com o motor ligado." },
      { nome: "Gerar relatório", texto: "Botão verde: monta o PDF para salvar ou mandar no WhatsApp." },
    ], dica: "Com as notificações ativadas, o relatório chega sozinho 1 hora depois que as máquinas param." },
  { tela: "/mapa", nome: "Mapa", lance: "Visão de cima, igual câmera do estádio",
    fala: "Daqui dá para ver o campo inteiro. Cada talhão pinta conforme o andamento, e aqui ninguém fica impedido.",
    itens: [
      { nome: "Escolha a atividade", texto: "Plantio, colheita ou adubação, no seletor acima do mapa." },
      { nome: "Cores", texto: "Verde é concluído, laranja está em andamento e cinza ainda não começou." },
      { nome: "Toque no talhão", texto: "Mostra o andamento de cada atividade dele." },
      { nome: "Variedade", texto: "No plantio, troca as cores pela variedade plantada." },
      { nome: "Minha posição", texto: "No campo, mostra em que talhão e variedade você está." },
    ], dica: "Aproxime o mapa para os nomes dos talhões aparecerem." },
  { tela: "/notificacoes", nome: "Notificações", lance: "O apito do VAR no seu bolso",
    fala: "Se acontecer lance importante, eu chamo. Prometo não apitar à toa.",
    itens: [
      { nome: "Ativar", texto: "Toque em Ativar e escolha Permitir para receber neste aparelho." },
      { nome: "Enviar teste", texto: "Confere na hora se o aviso está chegando." },
      { nome: "O que chega", texto: "Alertas vermelhos, andamento da atividade e o relatório diário." },
      { nome: "Toque no aviso", texto: "Abre a tela do assunto. Os botões redondos filtram por tipo." },
    ], dica: "No iPhone, primeiro coloque o VAR na tela de início (Compartilhar > Adicionar à Tela de Início) e abra por lá." },
  { tela: "/analisar-maquina", nome: "Máquinas", lance: "O desempenho de cada jogador",
    fala: "Quem suou a camisa e quem ficou no banco com o motor ligado? A resposta está aqui, máquina por máquina.",
    itens: [
      { nome: "Período", texto: "Escolha as datas na faixa verde do topo." },
      { nome: "Utilização", texto: "Verde é trabalhando, cinza é transporte e laranja é ocioso." },
      { nome: "Linha do tempo", texto: "Mostra a que horas cada estado aconteceu. Dá para aproximar e arrastar." },
      { nome: "Filtros", texto: "Por tipo de máquina ou por uma máquina só." },
      { nome: "Relatórios (PDF)", texto: "Aba com os relatórios de pulverização e adubação, plantio e colheita.", para: "equipe" },
    ], dica: "Cada ponto de ocioso a menos é diesel que sobra. Abaixo de 70% de trabalho, vale conversar com o time." },
  { tela: "/conectividade", nome: "Conectividade", lance: "Alô, som, tem alguém aí?",
    fala: "Máquina sem sinal é jogador que saiu de campo sem avisar. Esta tela conta quando cada uma falou com a gente pela última vez.",
    itens: [
      { nome: "Os quatro cartões", texto: "Agrupam as máquinas pelo tempo sem comunicar. Toque num deles para filtrar." },
      { nome: "Telemetria e trabalho", texto: "Telemetria é o sinal do modem. Trabalho é o dado do talhão." },
      { nome: "Ver no mapa", texto: "Abre a última posição conhecida da máquina." },
      { nome: "Parada longa", texto: "Desligada há mais de uma semana: o silêncio é normal, não é falha." },
    ], dica: "A máquina trabalhou e não aparece? Pode ser falta de internet no monitor. Confira antes de reclamar com o juiz." },
  { tela: "/analisar-trabalho", nome: "Trabalho", lance: "Replay em câmera lenta",
    fala: "Ficou na dúvida se a operação foi boa? Vamos rever o lance: talhão, máquina, operador e números, tudo aqui.",
    itens: [
      { nome: "Período e fazenda", texto: "Escolha na faixa verde do topo." },
      { nome: "Por talhão", texto: "Um cartão para cada operação no talhão, com todas as máquinas e dias juntos." },
      { nome: "Detalhe", texto: "Uma linha por dia e máquina, com área, horas, consumo e taxa aplicada." },
      { nome: "Mapa/PDF", texto: "Abre o mapa do talhão inteiro, com tudo o que as máquinas fizeram naquela operação (taxa aplicada, taxa alvo, velocidade), e deixa o PDF pronto para compartilhar." },
      { nome: "O que vai no PDF", texto: "Marque o que vai junto com o mapa: a folha das máquinas (operador, área e motor), o desempenho e o clima (saem na primeira folha, abaixo da legenda), o mapa corrigido da colheita (segunda folha) e os outros mapas." },
      { nome: "Avise-me", texto: "Se a John Deere demorar para preparar os dados, peça o aviso e feche a tela: a notificação chega quando o mapa estiver pronto, e o toque abre ele." },
    ], dica: "Toque no título de uma coluna para ordenar e achar o melhor rendimento.", para: "equipe" },
  { tela: "/terceiros", nome: "GMS × Terceiros", lance: "Amistoso: GMS × convidados",
    fala: "Aqui todo mundo joga do mesmo lado, mas o placar é separado: o que a nossa frota colheu e o que veio dos parceiros.",
    itens: [
      { nome: "Hectares por dia", texto: "Compara a frota GMS com a dos terceiros." },
      { nome: "Por fazenda e parceiro", texto: "Quem colheu onde." },
      { nome: "Colheitadeiras", texto: "Área, rendimento e consumo de cada uma." },
      { nome: "Parceiros", texto: "Situação da conexão de cada um com a John Deere." },
    ], dica: "Parceiro novo precisa ser conectado antes de entrar em campo. Fica em Cadastros > Parceiros.", para: "equipe" },
  { tela: "/alertas", nome: "Alertas", lance: "Cartão amarelo, cartão vermelho",
    fala: "A máquina reclamou? Eu mostro o cartão. Vermelho pede atenção na hora; amarelo é para marcar a revisão antes que vire expulsão.",
    itens: [
      { nome: "Graves", texto: "Cartão vermelho: parar ou atender logo." },
      { nome: "Médios", texto: "Cartão amarelo: tira desempenho e pede revisão." },
      { nome: "Toque no alerta", texto: "Mostra a orientação e quantas vezes ele se repetiu." },
      { nome: "Compartilhar imagem", texto: "Dentro do alerta: manda o cartão no grupo, com a figura da máquina, o tipo do alerta e o que fazer. No computador, baixe ou copie a imagem." },
      { nome: "Aviso no celular", texto: "Tocou no aviso de alerta grave? O VAR já abre aquele alerta, com o botão de compartilhar pronto." },
      { nome: "Persistente", texto: "Volta há mais de 2 semanas. É o reincidente: não deixe para o próximo jogo." },
      { nome: "Gerar relatório (PDF)", texto: "Leva a lista para a oficina." },
    ], dica: "Os alertas novos aparecem sozinhos, em poucos minutos." },
  { tela: "/seletiva", nome: "Seletiva", lance: "Chute certeiro, só no alvo",
    fala: "Pulverizar só onde tem mato é bater falta no ângulo: não desperdiça nada. Veja quanto a gente economizou de calda.",
    itens: [
      { nome: "Economia de calda", texto: "Em litros e em porcentagem." },
      { nome: "SaveFarm e See & Spray", texto: "Os dois sistemas lado a lado. No See & Spray, os números são os mesmos do Operations Center; no SaveFarm entram só as máquinas equipadas, e trabalho aplicado na taxa alvo (área total) fica de fora da conta." },
      { nome: "Por fazenda e por máquina", texto: "Onde a seletiva está rendendo mais." },
      { nome: "Período", texto: "A safra inteira ou os últimos dias, no filtro da tela." },
    ], dica: "Economia muito baixa pode ser talhão com muito mato, não defeito do sistema." },
  { tela: "/planejamento", nome: "Planejamento", lance: "Prancheta do treinador",
    fala: "Time sem esquema tático só corre atrás da bola. Diga o que será feito, onde e quando, e eu acompanho pelos dados das máquinas.",
    itens: [
      { nome: "1. O que será feito", texto: "Plantio, colheita ou aplicação, e a cultura." },
      { nome: "2. Onde", texto: "Vários talhões e fazendas de uma vez." },
      { nome: "3. Quando", texto: "O período previsto e, se for o caso, o produto e a dose." },
      { nome: "Planejados", texto: "Aba com tudo o que já foi criado. Toque numa linha para editar." },
    ], dica: "Tudo o que entra aqui aparece no Andamento, já comparado com o que a máquina fez.", para: "equipe" },
  { tela: "/andamento", nome: "Andamento", lance: "Quanto falta para o apito final?",
    fala: "Planejado de um lado, realizado do outro. Aqui eu confiro linha por linha se a bola entrou.",
    itens: [
      { nome: "Planejado × realizado", texto: "Cada talhão com a meta, o feito e o que falta. Toque na linha para ver o detalhe." },
      { nome: "Relatório de plantio e de colheita", texto: "Mapa, linha do tempo e previsão de término, prontos para PDF." },
      { nome: "Adubação sólida", texto: "Escolha a cultura e a aplicação, ou o resumo com todas." },
      { nome: "Páginas", texto: "Nos relatórios, marque só o que quer no PDF." },
      { nome: "Ajustes", texto: "Tirar um teste da conta, lançar o que faltou ou finalizar o talhão.", para: "editor" },
      { nome: "Fora do planejamento", texto: "O que a máquina fez e ninguém planejou.", para: "equipe" },
    ], dica: "São várias abas: no celular, arraste a faixa de abas para o lado para ver todas." },
  { tela: "/cadastros", nome: "Cadastros", lance: "Inscrição dos atletas",
    fala: "Jogador sem registro não entra na súmula. É aqui que máquina, talhão, variedade e produto ganham o nome certo.",
    itens: [
      { nome: "Pendências", texto: "Comece por aqui: nomes novos que chegaram das máquinas e esperam cadastro." },
      { nome: "Máquinas", texto: "Fazenda, tipo e situação de cada uma. Dá para arquivar." },
      { nome: "Variedades e produtos", texto: "Junta os nomes digitados no monitor ao nome padrão." },
      { nome: "Diesel, turnos e operadores", texto: "Usados nos relatórios de custo e de máquinas." },
    ], dica: "Se um número parece baixo no relatório, olhe as Pendências: pode ter nome sem associar.", para: "equipe" },
  { tela: "/usuarios", nome: "Usuários", lance: "Lista de convocados",
    fala: "Quem entra em campo e em que posição joga, é você que decide.",
    itens: [
      { nome: "Convidar", texto: "Nome, e-mail, papel e fazendas. A pessoa cria a própria senha." },
      { nome: "Copiar link", texto: "Mande pelo WhatsApp se o e-mail não chegar." },
      { nome: "Papéis", texto: "Administrador gerencia tudo, Editor altera dados e Leitor só consulta." },
      { nome: "Fazendas", texto: "O Leitor pode ver só as fazendas escolhidas." },
    ], dica: "Alguém saiu do time? Desative o acesso. O histórico continua guardado.", para: "equipe" },
  { tela: "/sistema", nome: "Sistema", lance: "Departamento médico do VAR",
    fala: "Aqui eu cuido da minha própria saúde: limites, sinal da John Deere e conexão dos parceiros.",
    itens: [
      { nome: "Limites do Supabase", texto: "Quanto já usamos da cota do mês: banco, saída de dados, chamadas e mapas guardados." },
      { nome: "Dados da John Deere", texto: "Quando cada tipo de dado chegou pela última vez." },
      { nome: "Conexões dos parceiros", texto: "Quem está conectado e quem precisa liberar o acesso." },
      { nome: "Histórico de avisos", texto: "O que já saiu do normal e quando voltou." },
      { nome: "PDF neste aparelho", texto: "Escolhe o jeito de gerar os PDFs: rápido ou o antigo. No iPhone o rápido está em teste." },
    ], dica: "Tudo verde? Pode seguir o jogo.", para: "equipe" },
];

export interface Quem { daFazenda: boolean; edita: boolean }
const serve = (p: Publico | undefined, q: Quem) => !p || (p === "equipe" ? !q.daFazenda : p === "fazenda" ? q.daFazenda : q.edita);
/** Os guias que servem para a pessoa, já sem os itens que ela não tem na tela. */
export const guiasPara = (q: Quem): Guia[] => GUIAS.filter((g) => serve(g.para, q)).map((g) => ({ ...g, itens: g.itens.filter((i) => serve(i.para, q)) }));
export const guiaDaTela = (caminho: string, q: Quem): Guia | undefined => guiasPara(q).find((g) => caminho === g.tela || caminho.startsWith(`${g.tela}/`));
