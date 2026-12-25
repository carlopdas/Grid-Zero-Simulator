# Histórico de alterações (versão de teste)

## Item 13f do plano: últimos achados baixos (24/12/2026)

Sexta e última parte do item 13. Nenhuma conta muda; nenhum dos 266 valores da regressão mudou.

- Consumo (achado de desempenho): cada mudança no consumo atualizava o estado duas vezes, porque um `useEffect` do
  painel refazia o perfil horário sintético que o próprio `onChange` já tinha refeito. Agora a função
  `withSyntheticProfile` de `lib/simulation-engine.ts` refaz o perfil uma vez, ao mudar o consumo e ao abrir um
  projeto, e o `useEffect` saiu. O perfil final é o mesmo de antes.
- Exportação para Excel (aba Simulação): um erro ao gerar a planilha só destravava o botão, sem aviso. Agora aparece
  "Não foi possível gerar a planilha do Excel. Tente de novo; se o erro continuar, recarregue a página." O endereço
  do arquivo é liberado um segundo depois do clique (liberar na hora pode cancelar o download em alguns navegadores).
  O nome do arquivo não perde mais as letras com acento: "Usina São José" vira `gridzero-usina-sao-jose-…xlsx`
  (antes, `gridzero-usina-s-o-jos--…xlsx`).
- Números que ainda saíam com ponto, vistos na revisão do 13e: avisos do SOC inicial (aba Bateria e lista de
  avisos, até duas casas), capacidade da bateria na conta "4 x 5,12 kWh", linha do SOC mínimo no gráfico da bateria
  (agora "SOC mín. (7,7%)"; com DoD de 92,3% aparecia "7.700000000000003%"), dica do perfil mensal e "Total
  informado" da aba Tarifas, que dependiam do idioma do navegador. A dica do perfil mensal voltou a mostrar o nome de
  cada série ao lado do valor (antes só os números, e Importação Rede e Descarga da Bateria têm a mesma cor).
- SOC mínimo: a comparação ignora a sobra da conta em ponto flutuante (100 − 92,3 dá 7,700000000000003). Antes, um SOC
  inicial ou uma reserva de arbitragem digitados como 7,7 contavam como abaixo do mínimo efetivo. O motor não muda.
- Exportar projeto e o relatório em JSON também liberam o endereço do arquivo um segundo depois do clique.
- Cabeçalho: tudo numa linha só pedia cerca de 1.090 px de conteúdo e não cabia em nenhuma janela abaixo de 1.280 px.
  Abaixo de 1.024 px saía da tela; de 1.024 a 1.279 px o conteúdo fica limitado a 1.024 px, e o título e o subtítulo
  se espremiam em várias linhas dentro da barra de 64 px. Agora, abaixo de 1.280 px, título, Simular e tema ficam na primeira linha e o projeto na
  segunda; a partir de 1.280 px, uma linha só. No celular o campo do nome ocupa o espaço que sobra, o subtítulo some e
  o botão Simular fica só com o ícone. Os botões que no celular só
  têm ícone (Salvar, Abrir, Exportar, Importar e Simular) e o campo do nome ganharam nome para leitor de tela, e o
  botão do tema diz em português o que faz. Conferido pelo código e pela soma das larguras, não numa tela de
  celular.
- Já resolvidos antes e só conferidos: o ano de referência segue o da tarifa na aba Consumo (item 6) e na aba Tarifas
  (item 11b), e salvar um projeto mantém a data de criação (item 8).

## Item 13e do plano: números com vírgula decimal nas telas (24/12/2026)

Quinta parte do item 13 (resto do achado B2, visto de passagem no item 13c). Só a forma de mostrar os números; o
motor e as contas não mudam.

- 104 números nas telas usavam `toFixed`, que mostra ponto decimal e não separa o milhar ("6.0 anos" no payback,
  "12.6%" na TIR, "R$ 1067.76" na Análise Econômica, "1432.4 kWh" nos cartões de indicadores). Agora usam a nova
  função `fmtFixed` de `lib/format.ts`, com vírgula decimal e ponto de milhar e as mesmas casas de antes ("6,0 anos",
  "12,6%", "R$ 1.067,76", "1.432,4 kWh"). Valor que não é número aparece como "—" (antes, "NaN").
- Onde mudou: Análise Econômica (49), cartões de indicadores (15), comparativo (9), aba Bateria (7), aba Tarifas (6),
  perfil mensal (5), Análise de Investimento (5 em `lib/finance-display.ts` e 1 no eixo do gráfico), aba Geração (4),
  gráfico da bateria (2) e aba Consumo (1).
- Ficou com ponto: o valor do campo numérico do PR na aba Geração, que o navegador lê com ponto.
- Arredondamento: igual ao de antes, menos num número que termina em 5 logo depois da última casa, que agora arredonda
  como se escreve (2,675 com duas casas dá 2,68; o `toFixed` dava 2,67), igual ao `fmtNum` que as outras telas já usam.
  Um negativo pequeno que arredonda para zero continua com sinal (-0,04 com uma casa dá "-0,0", como no `toFixed`).
- Números: nenhum dos 266 valores da regressão mudou.

## Item 13d do plano: dados no navegador, aviso do Analytics e auditoria das dependências (24/12/2026)

Quarta parte do item 13 (achado B3). O motor e as contas não mudam.

- Onde os projetos ficam: a descrição da janela Salvar Projeto diz que o projeto fica salvo só neste navegador, sem
  criptografia e sem senha, que os dados dos projetos não vão para nenhum servidor e que Exportar guarda em outro lugar.
- Apagar os dados deste navegador: nova opção no menu Abrir, com confirmação. Apaga os projetos salvos, as baterias da
  biblioteca e as escolhas de visualização dos gráficos e da tabela (as chaves `grid-zero-projects` e as que começam
  com `gridzero:`); o tema claro ou escuro fica. O aviso conta os projetos na hora em que abre (outra aba pode ter
  salvo depois), diz que não dá para desfazer e que o projeto aberto na tela continua até a página fechar. Ao fechar o
  aviso, o foco volta ao botão Abrir. Se o navegador não deixar apagar, a tela avisa. Antes só dava para excluir um
  projeto por vez.
- Vercel Web Analytics: o rodapé da página inicial diz que o site conta visitas com ele, o que ele registra (página,
  origem da visita, localização aproximada, sistema, navegador e tipo de aparelho), que é anônimo e sem cookies de
  terceiros e que os dados dos projetos não entram na contagem, conforme a página de privacidade do Vercel Web
  Analytics. O rodapé do simulador traz esse texto e o de onde os projetos ficam, para quem abre o simulador direto.
  O Analytics está ligado no projeto da Vercel e segue só na versão compilada, sem eventos próprios.
- Dependências: auditoria com `pnpm audit` em `docs/quality/auditoria-dependencias.md`. Dos 43 alertas que o
  `pnpm audit` vê, 4 chegam à página (papaparse, zod e dois do lodash do recharts), e todos dependem de um arquivo
  escolhido pelo próprio usuário ou de funções que o simulador não chama. O exceljs da página é um arquivo pronto com
  68 pacotes dentro, que o `pnpm audit` não vê; o relatório diz quais foram conferidos. Nenhuma dependência mudou: as
  correções pedem refazer o `pnpm-lock.yaml`, e as do postcss que o next traz pedem ainda forçar a versão.
- De passagem: o aviso de projeto excluído ganhou acento ("excluído"), e o botão de excluir de cada projeto ganhou nome
  para leitor de tela.
- Números: nenhum dos 266 valores da regressão mudou.

## Item 13c do plano: telas de retorno sem números falsos sem tarifa ou sem investimento (24/12/2026)

Terceira parte do item 13 (achado B4, estado inicial). O motor e a economia não mudam; muda o que as telas mostram
quando falta a tarifa, o investimento ou o sistema.

- Payback sem investimento: com o investimento total em zero (o valor ao abrir a tela), o payback saía 0,0 ano com
  economia e 1,0 ano sem economia. Agora o fluxo de caixa não dá payback sem investimento (`paybackYear` nulo).
- O que as duas telas de retorno mostram saiu para `lib/finance-display.ts`, em funções que os componentes chamam com
  as próprias props e que os testes conferem estado por estado, com as mesmas props que o painel passa. Quatro faltas, nesta ordem: modo Apenas Carga ("Sem sistema"), tarifa desligada ("Sem tarifa"),
  investimento total em zero ("Sem investimento") e, no Só FV com a bateria ligada, total que não passa do custo do
  banco de baterias ("Sem investimento", com uma frase própria que mostra os dois valores).
- Análise de Investimento: com uma falta, os dois paybacks e a viabilidade mostram o texto da falta; TIR, VPL, ROI e
  índice de lucratividade mostram "—"; uma frase abaixo dos cartões diz o que falta. Antes, na tela inicial, ela
  mostrava payback de 1,0 ano, VPL R$ 0k e "Viável". Sem tarifa, a economia do ano e a total mostram "—" e somem a
  tabela ano a ano e o gráfico do fluxo acumulado (com investimento, o gráfico desenhava só os custos e terminava em
  VPL negativo). No modo Apenas Carga só a falta de sistema aparece, com a frase de onde fica o Modo de Análise.
- Três cenários: sem tarifa, a fatura e a economia mensais mostram "—" em vez de R$ 0,00. Payback mostra o texto da
  falta; TIR e VPL, "—". "Melhor VPL" só aparece quando dois ou mais cenários têm tarifa e investimento e um deles
  tem o maior VPL sozinho (antes os dois ganhavam o selo ao abrir a tela e quando empatavam, com a bateria
  desligada). Na aba Resultados, uma frase diz o que falta; na aba Econômico, a Análise Econômica acima explica a
  tarifa e a Análise de Investimento abaixo, o investimento, e a frase do banco de baterias continua quando a Análise
  de Investimento mostra o FV + bateria.
  A frase sobre quanto a bateria acrescenta só aparece com tarifa.
- Aba Simulação e Excel do dia: sem tarifa, a tabela e a planilha não mostram as colunas de tarifa e custo (antes o
  custo saía da tarifa de exemplo, R$ 19,61 no dia 1), o resumo mensal não traz fatura nem economia, e a aba
  Entradas diz que a tarifa está desligada. A descrição da aba diz o mesmo. A aba Econômico sem tarifa diz "Tarifa
  desligada", com a mesma frase das outras telas.
- Tarifa desligada ao abrir: ficou como estava. Os valores de tarifa que vêm prontos são de exemplo, e com a tarifa
  ligada de saída um projeto novo calcularia economia com eles sem ninguém digitar a tarifa do cliente. Com as
  telas dizendo "Sem tarifa", a tarifa desligada deixa de passar por resultado.
- Aviso falso de geração específica ao abrir: já não aparece desde o item 11c; o teste novo confere.
- Achado de passagem, para depois: `toFixed` com casas decimais aparece 92 vezes em 9 arquivos de
  `components/grid-zero` e 3 vezes em `lib/finance-display.ts` (contagem com grep), e mostra ponto decimal, como
  "6.0 anos" no payback e "12.6%" na TIR; os Três cenários já usam vírgula.
- Fica como estava, com decisão pendente: o Só FV com a bateria ligada usa o investimento total menos o banco de
  baterias, também no modo Somente Fotovoltaico.
- Números: nenhum dos 266 valores da regressão mudou (ela confere o motor, não o fluxo de caixa).

## Item 13b do plano: menos simulações do ano por mudança (24/12/2026)

Segunda parte do item 13 (achado B1). Os números não mudam; muda quantas vezes o ano é simulado.

- A cada mudança na tela, o simulador rodava a simulação principal e mais uma para cada cenário de comparação
  (sem sistema, só FV e FV + bateria), e uma delas era igual à principal. Agora o cenário com o mesmo modo da
  simulação principal reaproveita o resultado dela (também no estado inicial da tela, modo com bateria e a bateria
  desligada): em todo caso, uma simulação do ano a menos por mudança, de 3 a 5 para 2 a 4. Medido numa máquina de
  teste (média de 8 rodadas): só FV de 47 para 37 ms, FV + bateria de 57 para 49 ms, FV + bateria + gerador de 92
  para 76 ms.
- Gráfico mensal: quando a simulação ainda não tinha trazido os meses (antes da primeira), ele simulava o ano
  inteiro, com os cenários, para cada mês que faltava (até 48 simulações do ano por desenho) e ainda multiplicava o
  total do mês pelos dias (a geração saía cerca de 30 vezes maior). Agora usa os meses da simulação da tela e, sem
  eles, simula o ano uma vez, sem os cenários, com os totais do mês como vêm, e a aba passa a ele as entradas que a
  tela já guarda (antes, um objeto novo a cada desenho). A função `runMonthlySimulation`, que só ele usava, saiu de `lib/simulation-engine.ts`.
- Fica para depois: a simulação continua na mesma linha de execução da tela (sem Web Worker), e o botão Simular
  continua ao lado da simulação automática.
- Números: nenhum dos 266 valores da regressão mudou, e os cenários saem iguais aos simulados à parte em 20 casos.

## Item 13a do plano: textos com acento e em português, abas no celular (24/12/2026)

Primeira parte do item 13 (achado B2). Só textos e nomes na tela; o motor não mudou.

- Acentos em cerca de 60 linhas das abas Bateria, Tarifas, Econômico, Resultados (perfil mensal), Investimento,
  Projetos, no "Modo de Análise" da aba Consumo e no cabeçalho e rodapé: por exemplo "Simulação", "Econômico",
  "Relatório", "Estratégia de Operação da Bateria", "Otimização Automática", "Fatura Atual (OBRIGATÓRIO)",
  "Horário de Ponta", "kWh/mês", "Viável", "Lucro Líquido da Arbitragem", "Perfil Energético Mensal".
- Termos em inglês: "Curtailment" e "Curtailed" viraram "Sobra cortada" (o nome que o fluxo de energia já usava),
  no gráfico do dia, no perfil mensal, no comparativo, no cartão de indicadores, na tabela da Simulação e na
  planilha do dia ("Sobra cortada (kWh)") e na descrição do comparativo. "Peak Shaving" virou "Redução de demanda"
  (também na fórmula do detalhamento) e "Beneficio" ganhou acento. No cartão "Controle Operacional", que hoje não
  aparece em nenhuma tela (`control-inputs.tsx` segue sem uso), "Window Clipping" virou "Limite do inversor"; a dica da potência do inversor diz que 0 usa o limite percentual do projeto (100% por padrão).
  A nota técnica do inversor e o aviso de campo inválido ao abrir um projeto falam em "limite do inversor".
- Abas no celular: o nome de cada aba fica escondido só na tela (classe `sr-only`), e o leitor de tela continua
  lendo. Antes ficava fora até para o leitor. A aba Econômico ganhou um ícone próprio (antes era o mesmo de Tarifas).
- "Analise os resultados", na página inicial, ficou como está: é o verbo, sem acento.
- Números: nenhum dos 266 valores da regressão mudou.

## Item 12 do plano: chaves das séries no Perfil energético diário (24/12/2026)

Melhoria só de tela; o motor não mudou. Vale no gráfico da aba Resultados e no modo Gráfico da aba Simulação.

- Visões prontas: Visão do cliente (padrão: a carga do cliente e o que a atende, ou seja, solar útil, descarga da
  bateria, gerador e importação da rede, cada um quando o projeto tem), Bateria, Solar, Rede e Tudo. Escolher uma só
  preenche os botões; mexer num botão mostra "Personalizada". As preferências valem para todos os projetos: uma visão
  salva sem série neste projeto (Bateria num projeto sem bateria) abre na Visão do cliente.
- Botões das séries agrupados em Carga, Solar, Bateria, Rede e Gerador, com a cor da série e o total do dia em kWh
  (o do SOC mostra o mínimo e o máximo do dia, em %). Clique mostra ou esconde; clique duplo ou Shift com clique
  (Shift com Enter no teclado) deixa só a série; passar o mouse ou o foco do teclado num botão destaca a série e apaga
  as outras (no toque não há destaque, para não ficar preso). Só aparecem as séries que o projeto tem: sem bateria,
  nenhuma da bateria; sem compra da rede, sem a carga da bateria pela rede; com injeção, a injeção no lugar do corte;
  o gerador quando ligado. Uma série com energia no dia mostrado sempre tem botão, mesmo vinda de uma simulação
  anterior às entradas atuais. Os totais são a soma das horas do dia, a mesma conta da linha TOTAL da tabela.
- Linhas ou Áreas empilhadas. Nas áreas, o que atende a carga fica empilhado (solar útil, descarga, gerador e rede),
  com a linha da carga do cliente por cima. A camada da rede tem o mesmo total do botão da importação: o que passa da
  linha da carga é o que foi comprado para a bateria; com o botão da carga da bateria pela rede ligado, essa parte
  ganha camada e cor próprias; com ele desligado, uma nota sob o gráfico explica a parte acima da linha. Se uma fonte
  da carga com energia no dia estiver escondida, a tela avisa que a pilha não chega à linha da carga. O SOC continua em
  linha no eixo da direita.
- Resumo do dia sob o gráfico: autoconsumo ((solar útil + carga solar da bateria) ÷ solar original), carga coberta
  pelo solar, carga coberta pela bateria, energia tirada da ponta (o que a bateria entregou nas horas de ponta) e o
  corte sobre o solar original (com injeção, a parte injetada). Sem sol ou sem bateria, o número fica em branco.
- Visão, séries e forma ficam salvas no navegador (`gridzero:ui:energy-chart`, `lib/use-chart-prefs.ts`), lidas só
  no cliente, sem aviso de hidratação. A escolha Tabela ou Gráfico da aba Simulação passou a ser lida do mesmo jeito.
- Cor própria para o gerador: `--chart-generator` (ocre, `#a16207`) em `app/globals.css` e `lib/chart-colors.ts`,
  usada no gráfico, no fluxo de energia, na cascata da economia e no cartão do gerador. Antes era vermelho (o mesmo do
  corte) num lugar e laranja em outro.
- Tabela da Simulação: colunas Gerador e Injeção quando o projeto tem. A planilha do dia ganhou a coluna Injeção.
- PNG: a imagem leva os botões das séries que aparecem, o gráfico e o resumo; o nome do arquivo leva o dia.
- Título e descrição do gráfico com acento.
- Observação: as cores que já existiam têm três verdes próximos (carga solar da bateria, SOC e descarga) e azul e
  roxo difíceis de separar para quem não distingue bem as cores. Os botões com nome e total e o nome na dica do
  gráfico dizem qual é a série; trocar a paleta fica para uma decisão à parte.
- Números: nenhum dos 266 valores da regressão mudou.

## Item 11e do plano: sol guardado para a ponta e reserva da arbitragem (24/12/2026)

Quinta parte do item 11 (achados M1 e M2). Detalhes em `docs/engineering/modelo-bess.md`.

- "Guardar o sol para a ponta" (M2), opção nova da aba Bateria, desligada por padrão, sem compra da rede: nos dias
  com ponta, a bateria só descarrega na ponta; nos dias sem ponta, descarrega sempre que a carga precisa. No caso de
  teste de 250 kWp sem arbitragem, a ponta passa de 0 para 18.533 kWh/ano vindos da bateria, e a fatura do ano cai
  R$ 40.169,03. A revisão achou casos em que a opção sai mais cara: sem gerador, em 12 de 120 casos aleatórios,
  porque a bateria deixa de atender a noite e a manhã dos dias com ponta ou fica cheia e corta sol; e com gerador
  "sempre que faltar energia". Com gerador "só na ponta", a fatura pode subir enquanto a economia total melhora, pelo
  diesel. A aba pede para comparar com a opção desligada.
- Reserva de emergência da arbitragem: valia mesmo com a arbitragem desligada, quando o campo nem aparece na tela,
  e subia o SOC mínimo sem aviso. Agora só vale com a arbitragem ligada, no motor, na capacidade útil, no gráfico do
  SOC, nos avisos e nas observações (`effectiveMinSoc`, em `lib/finance.ts`). Muda só um projeto com a arbitragem
  desligada e a reserva acima do SOC mínimo e de 100 − DoD.
- M1 (recarga pela rede sem usar o sol que ainda vem): uma opção para isso foi feita e reprovada três vezes na
  revisão independente. Cada versão deixava menos energia na ponta ou encarecia a fatura numa parte dos casos
  (a última, em 62 de 20.000 combinações aleatórias, até R$ 307/ano). Saiu da entrega e fica como limitação anotada.
- Números: nenhum dos 266 valores da regressão mudou.

## Item 11d do plano: entradas sem efeito e fatura nova com a trava (24/12/2026)

Quarta parte do item 11 (achados M5 e M10). Cada campo que a tela mostrava e o motor ignorava passou a ter um uso
ou saiu, e a tela diz qual dos dois.

- Fatura nova com a trava de economia (M10): a trava cortava a economia, mas a fatura nova ficava como antes, e a
  fatura atual menos a nova não dava a economia mostrada. Agora a parte cortada entra na fatura nova numa linha
  própria, "Ajuste da trava de economia", e a conta fecha em cada mês, nos cartões de fatura e na planilha do
  resumo mensal (o cartão Economia desconta também o diesel do gerador e diz isso). A cascata da aba Econômico
  chega à fatura nova quando nenhuma parcela é negativa; ela não desenha parcela negativa (arbitragem que perde
  dinheiro, por exemplo), e nesse caso termina abaixo da fatura nova, como antes. No cartão da trava, o valor
  digitado passa a se chamar "fatura informada", para não confundir com o cartão "Fatura atual", que é a fatura
  simulada sem o sistema. A economia do ano não muda. O corte passa a cair só nos meses com economia, na
  proporção dela; antes a trava reduzia todos os meses na mesma proporção, inclusive a perda de um mês em que o
  sistema aumentava a fatura.
- Janela de descarga da bateria: os campos "Início Descarga" e "Fim Descarga" não mudavam a descarga, que sempre
  seguiu a ponta da aba Tarifa. Saíram da tela, e a aba Bateria mostra o horário da ponta que vale. Os valores
  guardados em projetos antigos são ignorados. Eles só entravam na opção `allowChargeOutsideWindow` (carga pela
  rede fora da janela de carga), que vem só do arquivo do projeto e não tem campo na tela: nela, a carga a mais,
  fora da janela de carga, não entra no horário da ponta da aba Tarifa, também nos dias sem ponta, como já
  acontecia com a janela padrão. A janela de carga continua valendo como antes.
  Só muda um projeto com essa opção ligada e a janela de descarga diferente da ponta.
- C-rate e garantia (anos): continuam só como dados do fabricante, e a aba diz isso. O C-rate passa a conferir as
  potências: quando a potência de carga ou de descarga por unidade passa de C-rate × capacidade, a aba Bateria
  avisa. A simulação segue usando as potências informadas.
- Consumo por posto na fatura (ponta e fora ponta, aba Tarifa): não entra na simulação, e agora a aba diz isso e
  mostra a carga simulada do mês de referência da fatura, ou a média dos meses, ao lado. Diferença acima de 10% em
  um posto aparece em destaque, para conferir o perfil de carga da aba Consumo.
- Campos TE e TUSD da aba Tarifa: não entravam em nenhuma conta e saíram. A energia usa as tarifas de ponta e fora
  ponta, e o crédito de um posto no outro usa a TE de cada posto, na parte de injeção. Os valores de projetos
  antigos são lidos e ignorados, como o campo antigo `energyRate`, que não tinha tela.
- Curva FV por planilha: o botão aceitava .xlsx, mas só lia CSV. Agora lê a primeira aba do .xlsx, com as mesmas
  colunas do CSV, e entende células de data e de hora do Excel (`lib/spreadsheet.ts`). A importação do perfil de
  carga usa a mesma leitura; ela aceitava .xls, que dava erro, e agora diz para salvar como .xlsx ou .csv.
- C-rate padrão: 0,5, o mesmo que a aba mostrava e que um projeto salvo recebe ao abrir (`lib/defaults.ts`).
- Sem mudança: o limite de geração sem inversor (`windowClipping`) segue sem campo próprio, em 100% da potência
  instalada por padrão; um arquivo de projeto com outro valor mantém esse valor, que aparece na observação técnica.
  O limite de verdade é a potência CA do inversor, na aba Fotovoltaico. O arquivo
  `components/grid-zero/control-inputs.tsx` segue sem uso.
- Números: nenhum dos 266 valores da regressão mudou (os cenários não usam trava nem carga fora da janela).

## Item 11c do plano: curva FV, curva importada e troca de modo (24/12/2026)

Terceira parte do item 11 (achados M4 e M6). Detalhes em `docs/engineering/modelo-geracao.md`.

- Uma conta só para a geração (`lib/generation.ts`), usada pelo motor, pela aba Fotovoltaico e pelo aviso de
  geração específica. Antes o motor lia os totais guardados pela aba, e trocar entre Calculada, Manual e Curva
  importada não recalculava esses totais. Agora a aba recalcula tudo a cada mudança e o motor não lê os totais.
- Com a irradiância "anual", a média vale em todos os meses. Antes, mudar a potência ou o PR usava a irradiância
  de cada mês mesmo nesse modo.
- Curva do dia (M4): era fixa, das 5 h às 20 h, com geração às 18 h e às 19 h, já dentro da ponta. Agora vem do sol
  do local (latitude, novo campo na aba; sem ela, −15°): a 15° S, a hora das 18 h fica com menos de 1% do dia e
  não há geração das 19 h em diante. A energia de cada mês não muda; só a forma do dia.
- Curva importada (M6): um CSV com todas as horas do ano (com data e hora, ou em ordem a partir de 1º/1 0 h) vira
  uma série usada hora a hora. Antes todo arquivo virava a média de um dia, repetida o ano inteiro. Com menos
  horas, continua a média de um dia, e a aba diz qual dos dois foi usado. A série vai no arquivo do projeto.
- Os modos calculado e manual não sobrescrevem mais a curva de um dia, que agora é só da curva importada: quem
  importou ou digitou uma curva e trocou de modo a encontra igual ao voltar. No modo de curva importada sem curva
  dada, a geração usada é a calculada, e a aba diz isso; antes valia uma curva que a tela gerava sozinha.
- O CSV aceita os nomes de coluna com maiúsculas e acentos ("Data", "Hora", "Geração"). Um arquivo com mais de uma
  linha na mesma data e hora, ou com horas de minutos diferentes no mesmo arquivo (12:00, 12:15, 12:30; dados de 15
  minutos, por exemplo), não é importado, e a aba pede um valor por hora.
- Ano de referência bissexto: fevereiro gera 29 dias, no motor e na aba (antes, os totais da aba tinham 28 dias de
  fevereiro e o motor os usava). Em 2028, o cenário a gera 228.720 kWh em vez de 228.048 kWh (+0,29%).
- Números: a energia de cada mês e do ano não muda em nenhum cenário; muda o horário dela. Com menos sol no fim da
  tarde, a ponta compra mais da rede e a economia cai: no cenário a, a importação na ponta vai de 42.693,5 para
  44.878,8 kWh/ano e a economia de R$ 105.661,28 para R$ 100.977,58; no cenário b, a economia vai de R$ 180.146,75
  para R$ 172.024,57, e a descarga da bateria sobe de 26.248,9 para 31.533,3 kWh/ano, porque o meio-dia mais
  forte sobra mais para carregar. Mudaram 137 dos 266 números da regressão. Conferência: o motor anterior, com a
  curva nova de cada mês posta como perfil mensal, dá exatamente os mesmos valores hora a hora (2.330.384
  valores, diferença 0).
- Ao abrir um projeto salvo, a simulação passa a usar a conta única, e a geração muda quando os totais guardados não
  batiam com ela:
  - irradiância "anual" com totais calculados pelos valores de cada mês (mudar a potência ou o PR fazia isso):
    agora vale a média em todos os meses, como a aba mostra;
  - trocar de modo depois de digitar a geração manual ou importar uma curva: antes ficavam os totais do modo
    anterior, e o motor os usava; agora valem os do modo escolhido (por exemplo, 10.000 kWh por mês digitados no
    Manual e depois Calculada com 150 kWp: de 120.000 para 228.048 kWh/ano);
  - modo de curva importada sem curva dada: agora a geração calculada (antes, a curva que a tela gerava sozinha);
  - ano de referência bissexto: fevereiro com 29 dias;
  - perfil por mês (`monthlyHourlyProfiles`, que a aba nunca gravou e só vinha de arquivo): agora só vale no modo
    de curva importada, e a soma de cada perfil passa a ser a energia do dia (antes era só a forma, e a energia vinha
    dos totais guardados).
  O resumo guardado no projeto é refeito na primeira mudança na aba.
- Testes com números do cenário que dependem da curva foram atualizados: energia do gerador no cenário d
  (44.878,816 kWh), energia compensada do cenário h (87.884,656 kWh), ciclos garantidos do teste de troca da
  bateria (escolhidos pela descarga do cenário) e o banco grande do teste de bateria pouco usada (1.500 kWh).

## Item 11b do plano: calendário da ponta e ponta de 3 h (24/12/2026)

Segunda parte do item 11. A regra é a da REN ANEEL 1.000/2021, art. 2º, XXXVIII, "a", na redação da REN
1.101/2024: a ponta tem 3 horas diárias consecutivas, definidas pela distribuidora, e não se aplica aos sábados,
domingos, terça-feira de Carnaval, Sexta-feira da Paixão, Corpus Christi e aos feriados nacionais de 1º/1, 21/4,
1º/5, 7/9, 12/10, 2/11, 15/11, 20/11 e 25/12.

- Feriados móveis (M3): antes dependiam da chave "Incluir Carnaval, Sexta-feira Santa e Corpus Christi",
  desligada por padrão. Desligada, a terça de Carnaval, a Sexta-feira da Paixão e o Corpus Christi contavam
  como dias com ponta; ligada, a segunda de Carnaval também saía da ponta, o que a ANEEL não prevê. Agora os três
  dias da ANEEL ficam sempre fora da ponta e a segunda de Carnaval tem ponta. A chave saiu da aba Tarifas, que
  passa a mostrar a regra; o campo continua nos projetos salvos, mas não é mais lido. Em 2026 são 250 dias com
  ponta (antes 253 no padrão e 249 com a chave ligada).
- 20 de novembro: só fica fora da ponta a partir de 2024, quando entrou na lista da ANEEL.
- Ponta padrão de 3 h: era 17:30 às 21:30 (4 h). Agora é 18 h às 21 h, e as janelas de carga (21 h às 18 h) e de
  descarga (18 h às 21 h) da bateria acompanham. O horário certo é o da distribuidora e continua editável. Um
  projeto importado sem horário de ponta ou sem janelas da bateria passa a receber esses valores; os que trazem
  os horários gravados abrem com eles.
- Aviso novo `peak-not-3h` (informação): aparece quando a ponta informada não tem 3 horas.
- A aba Tarifas lembra que feriado municipal ou estadual não tira a ponta pela regra da ANEEL.
- Números: em todos os cenários com tarifa mudam as faturas e a economia, porque três dias úteis deixam de ter
  ponta (por exemplo, no cenário a a fatura antes cai de R$ 444.624,00 para R$ 443.425,20 e a economia de
  R$ 105.720,34 para R$ 105.661,28). Com arbitragem (c1, c2) e com gerador na ponta (d) mudam também a energia
  da bateria e do gerador nesses dias: o gerador do cenário d passa de 43.206,9 kWh para 42.693,5 kWh, 759 para
  750 horas e 253 para 250 partidas. Conferência: o motor anterior, com 17/02, 03/04 e 04/06 marcados como
  feriados, dá exatamente os mesmos 266 números da regressão.
- Ainda falta: ponta e janelas que começam ou terminam na meia hora (como 17:30) continuam contadas por hora
  cheia. Isso fica para a entrega 11b2.

## Item 11a do plano: estado inicial e validação de entradas (24/12/2026)

O item 11 (achados médios) entra em partes, uma de cada vez. Esta é a primeira.

- Estado inicial: o total do ano e a média do mês da geração começavam em 0, embora os 12 meses já estivessem
  preenchidos. A aba Fotovoltaico mostrava "0 kWh" de média mensal e a primeira simulação avisava "Geração
  específica 0 kWh/kWp/ano". Agora os dois saem dos 12 meses (22.805 kWh/ano, 1.520 kWh/kWp/ano no padrão), e
  o aviso de geração específica usa a geração dos 12 meses que o motor usa, não o total guardado.
- Avisos da bateria só aparecem com a bateria na simulação e quando o campo é usado: o estado inicial, com a
  bateria desligada, mostrava "A reserva está abaixo do SOC mínimo efetivo"; o SOC inicial só é conferido no
  modo manual (no automático o campo fica escondido); o SOC alvo só com a carga pela rede; a reserva e a
  arbitragem sem tarifa só com a arbitragem ligada. A primeira simulação agora não traz aviso nenhum.
- M8: campos da aba Bateria voltavam ao valor padrão quando se digitava 0 (SOC máximo ia para 100, reserva para
  10, horas das janelas para 21,5 e 17,5, SOC alvo para 95, custo para R$ 1.500/kWh, quantidade para 1). E as
  abas Bateria, Tarifa, Fotovoltaico e Gerador aceitavam números negativos. Agora todos os campos numéricos
  dessas abas usam `lib/number-input.ts`: vazio vale 0 e nada fica negativo; SOC, eficiência, capacidade no
  fim da vida, PR, degradação, impostos, percentual do Fio B e potência mínima do gerador param em 100; horas
  em 24; o mês de referência da fatura em 12 (vazio continua sendo a média). O SOC sugerido de um modelo salvo
  em "Salvar como novo modelo" também para entre 0 e 100. Com quantidade 0, a tela mostra a capacidade de 1
  unidade, como a simulação usa.
- Avisos novos: faixa de SOC vazia (SOC máximo que não passa do mínimo), quantidade de baterias abaixo de 1
  (a simulação usa 1), eficiência 0% e ciclos garantidos em 0 (a perda anual, e a vida útil no modo de troca
  por ciclos, usam 6.000 ciclos, como antes, mas agora com aviso; no intervalo fixo a vida segue o intervalo).
- kW negativo num perfil de carga (por exemplo, vindo de um CSV) contava na soma do mês e mudava a escala dos
  outros dias, embora a hora fosse simulada com carga 0. Agora conta como 0.
- As perdas e a variação da energia guardada na bateria do resultado usam o banco como o motor o usa (pelo
  menos 1 unidade, e zero sem a bateria na simulação). Com quantidade 0 saíam diferentes das do fluxo de
  energia; com a bateria fora da simulação, o gráfico de comparação mostrava perdas de −26 kWh e variação de
  +26 kWh nos cenários sem bateria, e agora mostra 0.
- O aviso de gerador que reduz a economia não fala mais de fatura quando a tarifa está desligada.
- Nenhum número do teste de regressão mudou.

## Item 10 do plano: fluxo de energia e painel de observações (24/12/2026)

Os dois tinham entrado na versão de teste em 22/12 sem validação técnica. Agora estão conferidos contra o
motor corrigido (itens 2 a 5) e contra a referência independente.

- Fluxo de energia: o balanço não fechava quando a bateria terminava o dia (ou o ano) com mais ou menos
  energia do que começou; a diferença aparecia na linha "Diferença". Entraram dois nós, "Já na bateria"
  (energia guardada antes e usada no período) e "Fica na bateria" (energia que entrou e continua guardada),
  e as entradas passaram a ser iguais às saídas em todos os dias e no ano. As ligações pequenas (menos de
  0,05 kWh) continuam fora do desenho, mas agora entram nos totais. A conta foi para `lib/energy-flow.ts`.
- A capacidade usada no fluxo é a do motor (pelo menos 1 unidade); com quantidade 0 as perdas da bateria
  saíam erradas.
- Rótulos em português ("Sobra cortada" no lugar de "Curtailment", "Perdas da bateria") e o gerador com cor
  própria (antes tinha a mesma cor da injeção na rede).
- Observações: saíram as que repetiam avisos da simulação (fatura diferente da informada, falta de recarga
  pela rede, SOC inicial que não estabiliza) e a "Potencial para baterias", que repetia a de corte. A de
  corte agora diz quanto do corte cai em fins de semana e feriados e se a bateria já estava cheia, para não
  sugerir bateria maior quando ela está cheia. A "Bateria pouco utilizada" usava 98% de SOC como "cheia"
  também na arbitragem, em que o alvo é o SOC do início da ponta (95% no padrão), e sugeria ampliar a janela
  de descarga, que não muda a simulação. Agora ela só aparece com menos de meio ciclo por dia útil e mostra
  fatos medidos (ciclos, dias com a bateria cheia, SOC médio no fim da ponta, carga da ponta que veio da
  rede ou do gerador com a bateria na potência máxima e ainda com energia). O painel não simula de novo, então
  não afirma o efeito de uma mudança: propõe simular com mais potência de descarga ou com um SOC alvo menor
  (este só na otimização automática; na estratégia só arbitragem ele não muda a compra) e lembra que o
  investimento total, digitado na aba Econômico, não muda com a capacidade. As revisões mostraram que diagnósticos como "a potência de carga
  limita" ou "mais FV" erravam em parte dos casos, e eles saíram. Não chegar ao SOC alvo pela rede fica com
  o aviso de falta de recarga. A de carga pela rede segue a estratégia e diz só de onde vem a energia (não
  afirma de onde vem a economia, que com gerador vem em geral do diesel evitado). A do gerador diz o custo do diesel
  descontado da economia só quando há preço do diesel e tarifa; sem preço, o aviso de diesel sem preço já
  explica.
- Relatório: a fatura que diverge da informada estava fora da lista do relatório e entrava pela observação
  que saiu; agora o relatório lista todos os avisos, e o aviso usa vírgula decimal.
- Conceitos e notas técnicas do painel passaram a seguir a configuração: Grid Zero ou injeção na rede, a
  estratégia que a bateria de fato usa (sem tarifa, a arbitragem opera em autoconsumo), a regra do gerador (só na
  ponta ou a qualquer hora, potência mínima) e o limite do inversor (potência CA ou window clipping). Antes
  diziam que a exportação era sempre zero e que o gerador ligava sempre que faltasse energia.
- Nenhum número do teste de regressão mudou.

## Item 9 do plano: página inicial (24/12/2026)

- A8: a página inicial trazia números, clientes e um depoimento sem nenhuma fonte no projeto: "98.5% de
  precisão validado com dados reais", "2.4x de retorno médio de ROI", "menos de 3 min", "simulação
  completa em menos de 2 segundos", a lista "Utilizado por empresas líderes do setor" e o depoimento de um
  diretor de engenharia. Tudo isso saiu. No lugar das métricas, a página diz o que o simulador faz: um ano hora
  a hora (8.760 horas, ou 8.784 em ano bissexto), três cenários (sem sistema, só FV e FV com bateria) e
  Grid Zero ou injeção pela Lei 14.300/2022.
- A ilustração da tela de resultados mostrava valores de um projeto que não existe (156,2 kWh, 94,7%, ROI
  de 18,3%) e um endereço de site; agora mostra só os rótulos e as unidades, com a legenda "Ilustração da
  tela de resultados".
- Recursos revistos para dizer só o que existe: o simulador não calcula a "capacidade ideal" da bateria nem
  simula "modo ilha" (Grid Zero é ligado à rede sem exportar), e o relatório é impresso em PDF ou
  exportado em JSON, com um dia e o resumo dos meses em Excel. A janela de descarga da aba Bateria não muda
  a simulação: com arbitragem que compra da rede, a bateria descarrega só no horário de ponta; em
  autoconsumo, a qualquer hora (anotado para o item 11). Saíram "com precisão", "alta precisão" e
  "gratuitamente".
- Os botões "Solicitar Demo" e "Agendar Demonstração", que não faziam nada, saíram. Os links "Preços",
  "Documentação" e "Contato" apontavam para "#" e saíram; "Recursos" e "Como funciona" levam às seções da
  página. O nome do produto ficou "Grid-Zero Sizing Platform", como no título da página (antes também
  aparecia "BESS Sizing Platform" e "BESS Platform"), sem o "2024 … Todos os direitos reservados". Os
  botões ficaram com o link dentro do botão, e não o botão dentro do link, que é HTML inválido.
- Textos da página com acentos. A descrição do site (`app/layout.tsx`) diz o que o simulador faz, sem
  "plataforma profissional".
- Nenhum número do teste de regressão mudou.

## Item 8 do plano: projetos (23/12/2026)

- C7: o projeto salvo no navegador e o arquivo `.gridzero` passaram a guardar a Análise de Investimento
  (investimento, manutenção, juros, vida útil, reajuste, inflação e trocas). Antes ela se perdia, e o
  projeto aberto ou o "Novo projeto" ficava com os números do projeto anterior. Agora "Novo projeto" volta
  aos valores padrão, e um projeto salvo antes deste item abre com os valores padrão e um aviso.
- C7: abrir ou importar um projeto trocava a biblioteca inteira de baterias personalizadas pela lista do
  projeto, e um projeto sem a lista apagava todas. Agora as baterias do projeto se juntam às da biblioteca:
  nada é apagado, e quando o id já existe fica a da biblioteca. Um aviso diz quantas entraram.
- M7: a importação confere o arquivo antes de trocar a tela (o tipo de cada campo que o motor e as abas
  leem, como os 24 kW de cada perfil, os 12 fatores dos meses, a irradiância e as tarifas) e simula uma vez;
  se o arquivo não serve, aparece uma mensagem e a tela fica como estava. Num erro de formato a mensagem diz
  em que campo está o problema. Um arquivo antigo sem bateria, gerador ou tarifa, ou com campos a menos
  neles, abre com os valores iniciais do simulador nesses campos e um aviso (antes ficavam os dados que
  estavam na tela). Se uma simulação falhar com os dados da tela, a tela não fica mais presa em
  "Processando…": aparece um aviso e ficam os últimos resultados. Se uma aba não conseguir mostrar os dados
  do projeto, só ela mostra um aviso com "Tentar de novo", e o resto da página continua funcionando.
- A vida útil do sistema passou a ter teto de 100 anos no fluxo de caixa: uma vida útil enorme, digitada ou
  vinda de arquivo, travava as abas Resultados e Econômico. O arquivo com vida útil acima de 100 anos é
  recusado. Os valores iniciais da tela saíram de `dashboard.tsx` para `lib/defaults.ts`, sem mudar
  nenhum valor, e a conferência do arquivo só é carregada ao exportar ou importar, para não pesar na
  página.
- O arquivo exportado passou à versão `3.1` (com `investment`). Regravar um projeto mantém a data de
  criação, e um projeto com defeito guardado no navegador não impede de listar os outros.
- Nenhum número do teste de regressão mudou.

## Item 7 do plano: relatório (23/12/2026)

- C6: o cartão "Dimensionamento BESS" mostrava energia requerida, corrigida, capacidade e potência sempre em
  0,0, e o quadro "Sistema Otimizado Economicamente" aparecia sempre, porque não havia análise marginal. Os
  dois saíram, junto com os campos `sizing`, `isOptimallySized`, `marginalSavingsPerBattery` e
  `marginalPaybackYears`. No lugar, o cartão "Bateria e horário de ponta" mostra só valores da simulação:
  capacidade do banco (nominal e útil), potência de descarga, energia descarregada no ano e ciclos
  equivalentes (kWh descarregados ÷ capacidade útil, a mesma conta do fluxo de caixa).
- Cobertura da ponta: era 1 − importação do ano ÷ consumo do ano e aparecia como "da demanda no horário
  ponta"; agora é a parte do consumo no horário de ponta que não veio da rede. No caso de teste `b` (250 kWp
  e bateria de 260 kWh só com carga solar), o relatório dizia 61,9% e o valor da ponta é 8,5%: a bateria
  esvazia antes da ponta. O déficit da ponta era a importação do ano na ponta com rótulo "kWh/dia"; agora
  aparece como kWh/ano. Campo novo `peakLoadKwh` (consumo do ano na ponta). Sem tarifa ligada não há
  horário de ponta: o cartão da bateria diz isso, e sem bateria o relatório não mostra a ponta. Com
  arbitragem, o texto avisa que parte da energia da bateria foi carregada da rede fora da ponta.
- Geração, consumo, corte ou injeção, energia da bateria e energia evitada da rede do ano aparecem em
  kWh/ano (antes, "kWh/dia" ou "kWh" para totais do ano), e os valores em R$ com vírgula e dois decimais. "Energia Curtailed" passou a "Energia cortada", "Peak Shaving" a "Economia na demanda",
  o subtítulo "Relatório de Dimensionamento e Análise" a "Relatório de Simulação e Análise" e o rodapé
  "BESS Sizing Platform" a "Grid-Zero Sizing Platform". A bateria ligada fora do modo "Fotovoltaico + BESS"
  aparece como "fora desta análise" (no JSON, `usadaNaSimulacao: false`), e uma quantidade 0 aparece como 1
  unidade, como no motor. Sem capacidade útil, os ciclos aparecem como "—". Sem a tarifa ligada, a linha
  "Redução estimada da fatura" (que mostrava R$ 0/mês) diz que a redução não é calculada.
- Observações que o relatório lista (`lib/insights.ts`, as mesmas do painel): "Curtailment alto" passou a
  "Corte alto da geração", e a energia do gerador e a energia cortada em "Potencial para baterias"
  aparecem em kWh/ano (antes "kWh" e "kWh curtailed"). Nos avisos que o relatório também lista
  (`lib/validation.ts`), a falta de carga pela rede passou de "faltaram 23243.4 kWh para o alvo" a
  "faltaram 23.243,4 kWh no ano para chegar ao SOC alvo", a geração específica ganhou separador de milhar e
  os créditos que sobram aparecem em kWh/ano.
- O JSON exportado perdeu o `dimensionamento` zerado e ganhou `unidades`, `ponta` e, quando a bateria entra
  na simulação, capacidade útil, potência de descarga, energia descarregada e ciclos; `energiaCurtailed` e
  `peakShaving` passaram a `energiaCortada` e `economiaDemanda`. A `geracaoDiaria`, que era a soma do perfil
  horário (só a forma da curva; com a geração informada por mês, não acompanhava a geração simulada),
  passou a `geracaoMediaDiaria`, a geração do ano simulado ÷ dias. Os números saem de `lib/report.ts`.
- Nenhum número do teste de regressão mudou.

## Item 6 do plano: consumo (23/12/2026)

- C1: no estado inicial, a primeira edição no consumo criava o modo kWh por mês com 100 kWh/dia fixos, e
  mudar os kW horários ou o "Escalar preset para kWh/dia" só mudava a forma da curva. Agora o modo padrão é
  Fator e a energia sai dos perfis: dobrar os kW horários dobra a energia do ano. Projetos antigos sem
  perfis por dia da semana só abrem em kWh quando os 12 meses guardados diferem do perfil. Projetos salvos
  com perfis por dia antes deste item abrem como foram salvos (em geral no modo kWh com 100 kWh/dia), agora
  com o aviso. Modelo em `docs/engineering/modelo-consumo.md`.
- No modo kWh, a aba de perfis mostra em destaque que os kWh do mês fixam o consumo, com a faixa de
  multiplicação, e há dois avisos novos: `monthly-kwh-fixes-total` e `monthly-kwh-without-profile`.
- Trocar de Fator para kWh na aba 12 meses traz de volta os kWh informados (a fatura digitada não se
  perde ao passar por Fator) e, se não há nenhum, leva para cada mês o total que o Fator dava, sem salto
  de energia.
- A barra de um mês sem perfil de carga mostra zero, como o motor, e a semana típica entra na escala do
  ano.
- Os totais da tela de consumo usam o ano de referência da tarifa, como o motor (antes, o ano do relógio).
- Nenhum número do teste de regressão mudou: os cenários de teste já usavam o modo Fator.

## Item 5 do plano: Grid Zero e injeção na rede (23/12/2026)

- Novo campo "Operação com a rede" na aba Tarifa: Grid Zero (padrão; a sobra solar depois da bateria é
  cortada) ou com injeção na rede (a sobra vai para a rede e vira crédito). O despacho é o mesmo nos dois;
  só muda o destino da sobra, e a bateria não injeta. Projetos antigos ficam em Grid Zero. Modelo em
  `docs/engineering/modelo-injecao.md`.
- A3: em Grid Zero a sobra deixou de contar ao mesmo tempo como exportação e como corte, e não há mais
  Fio B sem injeção (no caso de teste `g`, GD II, eram R$ 1.553,10/ano cobrados sem crédito nenhum). A
  exportação de todos os cenários em Grid Zero passou a zero.
- Créditos (Lei 14.300/2022, art. 12 e 13): por mês, a injeção abate o consumo do mesmo posto, depois o do
  outro posto pela relação das TE (campos novos TE ponta e TE fora ponta) e passa o resto aos meses
  seguintes, num ano típico em que janeiro herda o saldo de dezembro. O crédito que sobra no ano aparece
  no aviso `credits-unused`.
- Fio B (art. 27): parcela da TUSD Fio B sobre a energia compensada pelo tipo de GD e pelo ano simulado
  (GD II: 60% em 2026, até 90% em 2028 e 100% de 2029 em diante como premissa; GD I: 0%; GD III: 100%), no
  lugar da tabela antiga, que cobrava 16,2% em 2026 e usava o ano do relógio. TUSD Fio B ponta e fora ponta
  separadas e campo para informar outra parcela (0% a 100%). A data do pedido de acesso passa a dar GD I até
  07/01/2023 (antes, 07/01/2022) e GD II depois. Avisos novos: `fio-b-missing`, `fio-b-peak-missing`,
  `gd1-without-date`, `gd3-partial`, `credit-te-missing`, `credits-unused` e `fio-b-rises` (o fluxo de caixa
  repete a parcela do Fio B do ano simulado).
- Projetos salvos antes deste item gravavam o tipo de GD com o sentido antigo ("GD II" era o que a lei
  chama de GD I, e "GD III", o que ela chama de GD II). Ao abrir, importar ou salvar, o tipo é refeito pela
  data do pedido ou, sem data, pelo sentido antigo; sem isso, um projeto de 2025 com injeção pagaria 100%
  do Fio B em vez de 60%.
- A4: o indicador `clippingLoss` soma a energia cortada pelo limite do inversor (antes era sempre zero);
  aparece no cartão de energia cortada e no fluxo de energia. No caso de teste `e`, 9.515,6 kWh/ano.
- N1: no autoconsumo do ano, a energia solar guardada antes do início (SOC inicial) e não reposta no fim
  sai da conta, e o autoconsumo não passa mais de 100% com SOC inicial manual alto.
- Telas: aba Tarifa com o seletor e, no modo com injeção, a Lei 14.300, o tipo de GD, a parcela do Fio B,
  as duas TUSD Fio B e as duas TE; cartão "Injeção na rede" no lugar de "Energia Curtailed" no modo com
  injeção; fluxo de energia com as ligações de injeção e de corte do inversor; Análise Econômica com a
  parcela dos créditos (consumo abatido menos Fio B) na cascata e nas duas listas; Comparativo de Cenários
  com as barras de injeção e de corte do inversor (o rótulo "Geração pós-clipping" mostrava a geração antes
  do inversor); relatório com a injeção no lugar do corte e, no JSON, injeção, energia compensada, Fio B e
  corte do inversor. Saiu a variável sem uso
  `clippingLimit` (achado 21).
- Testes: A3, A4 e N1 deixaram de ser `todo` e foram para `tests/grid-injection.test.ts` e
  `tests/bill.test.ts`, com a fatura com créditos conferida mês a mês contra uma conta escrita à parte.
  Cenários novos `h`, `h2` e `h3` (com injeção). `tsconfig.test.json` passou a incluir os tipos do
  navegador (`dom`), para os testes abrirem um projeto antigo por `withDefaults`. A conferência da fatura contra a referência passou a
  valer para todos os cenários em Grid Zero, inclusive `g`. 270 testes, 233 aprovados, 36 pulados, 1
  `todo` (M3), 0 falhas. `next build` sem erro.
- Regressão: em todos os cenários antigos `gridExport` foi a zero (era igual ao corte). Além disso, mudaram:
  - `g`: fatura do ano de R$ 340.456,77 para R$ 338.903,66 e economia de R$ 104.167,23 para R$ 105.720,34
    (o Fio B indevido saiu; fica igual ao cenário `a`).
  - `f1` (SOC inicial manual 100%): autoconsumo de 85,250% para 85,192%, igual ao de `b` (N1).
  - Novos: `h` (250 kWp só FV com injeção, GD II): economia de R$ 205.122,93 por ano, 82.531 kWh injetados
    e R$ 4.951,88 de Fio B; `h2` (600 kWp): R$ 346.485,77, com 369.375 kWh de crédito sobrando por ano;
    `h3` (250 kWp + bateria com injeção): R$ 205.327,09, só R$ 204,16 a mais que sem a bateria. Os três
    têm o aviso `fio-b-rises`.

## Item 4 do plano: fluxo de caixa único (23/12/2026)

- `lib/finance.ts`: um fluxo só (`buildCashFlow`, montado por cenário em `buildScenarioFinance`), com
  reajuste da tarifa na economia (C4), inflação geral na manutenção e nas trocas da bateria e do inversor,
  e valor residual do banco em serviço no fim (depreciação linear sobre o preço pago por ele). Modelo em `docs/engineering/modelo-financeiro.md`. Os
  padrões que a tela mostra (juros 8%, 25 anos, reajuste 3%, IPCA 4%, vida máxima da bateria 12 anos,
  inversor no ano 12 a 10% do investimento total informado, o mesmo valor nos dois cenários) passam a ser
  os mesmos do cálculo (`FINANCE_DEFAULTS`). A TIR só aparece quando a conta converge.
- Ciclos pela energia (C3): kWh descarregados ÷ capacidade útil, no fluxo, no motor (`cyclesPerDay`),
  na aba Bateria e no painel de observações. Antes o fluxo estimava os ciclos pelos R$ economizados, e
  os ciclos/dia do motor usavam a capacidade nominal. Cada cenário passa a trazer os kWh descarregados
  (`dischargedKwh`), e a aba Bateria usa os do cenário com bateria.
- Troca da bateria: "Por ciclos" troca pelos ciclos garantidos, limitado à vida máxima (o campo de
  intervalo da análise de investimento, que nesse modo se chama "Vida máxima da bateria"); "Intervalo
  fixo" troca pelo intervalo. Vida de pelo menos 1 ano. A k-ésima troca cai no fim do ano em que a vida
  acumulada se completa (arredondado para cima), mais de uma no período e nenhuma no último ano. A aba
  Bateria mostra a mesma vida do fluxo; a análise de investimento mostra também os anos de troca e o
  valor residual.
- Ganho negativo da bateria entra negativo (A6): saíram os cortes em zero do painel e das duas telas. A
  comparação de cenários diz quanto a bateria reduz a economia quando é o caso.
- Investimento do "Só FV" (A7): o mesmo nas duas telas, sem o banco de baterias quando a bateria está
  ligada (antes a análise de investimento não descontava nada no modo "Só FV"). A comparação de
  cenários mostra o investimento de cada cenário.
- Telas: a análise de investimento e a comparação de cenários só leem o fluxo; a tabela, o gráfico e os
  cartões batem. A análise mostra o cenário em uso, a linha da troca da bateria e do valor residual, ROI
  negativo com o sinal e "Economia total" como a soma da coluna Economia.
- Testes: C3 e C4 deixaram de ser `todo` e foram para `tests/cash-flow.test.ts`, com A6, A7, a tarifa em
  dobro (com e sem arbitragem), indicadores contra a tabela em oito cenários, o cenário `b` ano a ano
  contra uma conta escrita à parte, o custo padrão do inversor, o modo "Sem sistema" e vidas extremas.
  200 testes, 171 aprovados, 24 pulados, 5 `todo`, 0 falhas. `next build` sem erro.
- Regressão: mudou só `cyclesPerDay`, que passou a usar a capacidade útil (234 de 260 kWh), nos nove
  cenários com bateria (por exemplo `b` de 0,277 para 0,307 e `c2` de 0,455 para 0,506). Nenhum kWh nem
  R$ da simulação mudou.
- Efeito no fluxo, com o investimento da auditoria da Etapa 1 (R$ 840 mil, manutenção R$ 8.400/ano, 8%,
  25 anos, reajuste 3%, IPCA 4%): no padrão (`c2`), os cartões mostravam VPL de R$ 905,0 mil e TIR de
  20,62%, e a tabela, R$ 1.470,6 mil e 23,96%; o fluxo único dá R$ 1.382,0 mil e 23,53%, payback de 4,2
  anos (5,3 descontado), 184,6 ciclos por ano (os cartões estimavam 462), trocas da bateria nos anos 12 e
  24 e valor residual de R$ 881,1 mil no ano 25 (o preço pago pelo banco no ano 24 × os 11/12 da vida que
  faltam). A diferença para a tabela antiga junta a inflação nas trocas e no residual, a degradação dos
  módulos no 1º ano, a troca do ano 24 (que a tabela pulava) e a saúde da bateria pelos ciclos, no lugar
  dos 2% ao ano fixos da tabela.

## Item 3 do plano: gerador a diesel (23/12/2026)

- Novo `lib/generator.ts` e modelo em `docs/engineering/modelo-gerador.md`: regra de acionamento (só no horário
  de ponta, o padrão, ou sempre que faltar energia), potência mínima (padrão 30% da nominal; abaixo dela a rede
  atende) e consumo de diesel por curva linear (L/h = F0 × nominal + F1 × entregue), com preço do diesel.
- `lib/year-simulation.ts`: o custo do diesel sai da economia de cada mês, depois da trava de economia, que vale
  só para a fatura (o "% da fatura" da trava também passa a ser medido só na fatura). No modo "Sem sistema" o
  gerador fica desligado (C5). Resultado anual com litros, custo, horas ligado, partidas e `generatorNetSavings`
  (economia com o gerador menos a mesma simulação sem ele); parcelas da economia com a energia evitada pelo
  gerador e o diesel. Com gerador, os cenários se chamam "Só FV + gerador" e "FV + bateria + gerador".
- `lib/grid-zero-types.ts`: campos novos opcionais em `GeneratorConfig` (projetos antigos usam os padrões) e
  `billSavings`, `generatorKwh`, `generatorFuelLiters`, `generatorFuelCost` no resumo do mês (e
  `generatorFuelCostMonthly`, em R$/mês, nas parcelas da economia).
- `lib/validation.ts`: avisos `generator-peak-without-tariff`, `generator-no-fuel-price` e `generator-uneconomic`
  (este pela comparação com a simulação sem gerador, que inclui demanda e trava). O aviso
  `battery-increases-bill` ganhou tolerância de R$ 0,01 para não disparar por arredondamento.
- Telas: o cartão do gerador (aba Bateria) passa a se chamar "Gerador a Diesel" e ganha regra de acionamento,
  potência mínima, preço do diesel e os dois coeficientes da curva, com o consumo a 50% e a 100% para conferir
  no datasheet; ao ligar ou editar, grava todos os campos no projeto. O cartão "Energia Gerador" mostra o
  diesel do ano. Na Análise Econômica, o cartão de economia avisa quanto de diesel já foi descontado, as duas
  listas de parcelas ganham a linha do gerador, a cascata da fatura ganha a energia que o gerador evitou e o
  selo do modo diz "+ gerador". O relatório mostra a redução da fatura sem o diesel e o diesel em linha
  própria (e no JSON). A exportação traz a coluna do gerador na planilha do dia e economia na fatura, energia
  do gerador, litros e custo do diesel no resumo mensal. A comparação de cenários usa o nome que vem do motor.
- Testes: C5 deixou de ser `todo` e foi para `tests/generator.test.ts`, com a curva de consumo, a economia menos
  o diesel, a trava antes do diesel, a potência mínima, a regra de ponta, os avisos (inclusive o caso em que o
  gerador corta ultrapassagem e não pode ser acusado), horas e partidas com valores fixados. A referência
  independente passou a ter a mesma regra do gerador. Novo cenário `d2` (gerador sempre que faltar energia).
  186 testes, 155 aprovados, 24 pulados, 7 `todo`, 0 falhas. `next build` sem erro.
- Regressão (diesel de teste a R$ 6,00/L): mudou só o cenário `d`, e entrou o `d2`:
  - `d` (gerador de 60 kW só na ponta): o gerador caiu de 286.396,9 para 43.206,9 kWh/ano (759 horas, 253
    partidas, 13.298 L, R$ 79.789,85 de diesel). Economia de R$ 362.351,08 (sem diesel) para R$ 153.670,55 por
    ano, R$ 39.029,17 a mais que sem o gerador; "Sem sistema" de R$ 283.599,00 (errado) para 0; "Só FV +
    gerador" de R$ 361.597,00 para R$ 144.749,51.
  - `d2` (gerador sempre que faltar energia): 283.137,0 kWh/ano, 213 partidas e R$ 540.285,56 de diesel;
    economia de R$ −179.662,23 por ano, R$ 294.303,61 a menos que sem o gerador, com o aviso
    `generator-uneconomic`. Fica perto do comportamento antigo (286.396,9 kWh), mas com o custo e com a
    potência mínima: em 258 horas a falta ficou abaixo de 18 kW e 3.259,9 kWh foram para a rede.

## Item 2 do plano: despacho da bateria (23/12/2026)

- `lib/year-simulation.ts`: estratégias explícitas, conforme o texto da aba Bateria
  (`docs/engineering/modelo-bess.md`). "Otimização Automática" e "Apenas Arbitragem" só descarregam na ponta;
  "Apenas Arbitragem" não guarda sol; "Apenas Autoconsumo Solar" não compra da rede (A1, A2).
- A origem da energia guardada (solar ou rede) passa de um dia para o outro, em vez de virar "solar" à
  meia-noite (C2). `simulateDay` devolve também `endSolarKwh` e `endGridKwh` (tipo `DayResultWithSplit`).
- A recarga pela rede é distribuída até o início da próxima ponta, contando os dias seguintes, e não
  mais concentrada às 21–23 h (parte do achado 11; o uso da previsão de sol fica para o item 11).
- A falta de recarga é medida no fim da hora anterior à ponta, e não mais às 23 h (A5).
- A energia de partida da bateria, sem origem conhecida, conta como rede nas estratégias que compram da
  rede (antes podia virar descarga "solar" que nunca entrou). Sem tarifa ligada não há ponta, e a
  arbitragem opera como autoconsumo, com o aviso novo `arbitrage-without-tariff`. Depois de 31/12 a
  recarga mira a primeira ponta de janeiro.
- O "SOC inicial calculado" da aba Bateria muda nos casos com arbitragem: no caso de teste, de 95% para
  29,5% em `c1` e `c2` (a recarga agora é distribuída até a ponta, então o dia começa mais vazio) e de 95%
  para 10% em `c3` (sem compra da rede).
- Testes: C2, A1, A2 e A5 deixaram de ser `todo` e foram para `tests/battery-dispatch.test.ts`; o cenário
  `c3` passou a ser conferido hora a hora contra a referência independente. Novo `todo` N1 (achado da
  revisão, já existia antes): no autoconsumo com SOC inicial manual alto, a energia de partida entra como
  solar (autoconsumo de 100,15% num caso de teste; vale também para `solar_only`). 150 testes, 127 aprovados, 15 pulados, 8 `todo`,
  0 falhas. `next build` sem erro.
- Regressão: mudaram só os cenários com arbitragem ligada (os outros sete ficaram iguais):
  - `c1` (Apenas Arbitragem): economia de R$ 199.472,94 para R$ 199.092,81 por ano. Deixou de guardar o
    excedente solar do fim de semana (+712,6 kWh cortados e +717,2 kWh comprados da rede), e o autoconsumo caiu de 102,1% (errado)
    para 83,2%.
  - `c2` (Otimização Automática, padrão): economia de R$ 196.576,78 para R$ 203.043,59 por ano. Parou de
    descarregar fora da ponta e recomprar da rede (descarga de 121.670 para 43.207 kWh, ciclos de 1,28 para
    0,46 por dia, importação na ponta de 559,5 kWh para 0) e guarda o sol do fim de semana; autoconsumo de
    117,8% (errado) para 86,1%.
  - `c3` (Apenas Autoconsumo Solar): economia de R$ 196.576,78 para R$ 114.641,38 por ano. Antes fazia
    arbitragem comprando 128.879 kWh/ano da rede apesar do nome; agora só usa sol e fica igual ao
    autoconsumo sem arbitragem.

## Item 1 do plano: motor antigo removido (23/12/2026)

- `lib/simulation-engine.ts` caiu de 910 para 87 linhas. Saíram `runGridZeroSimulation`, `calculateEconomics`,
  `calculateSizing`, `calculateAnnualSavingsBreakdown`, `calculateAnnualSavingsFromMonthlySimulations`,
  `generateDefaultSolarProfile` e a interface `AnnualSavingsBreakdown`, que nenhum arquivo usava, além dos
  imports de tipo que só eles usavam.
- Ficaram, sem mudança, as funções que a interface usa: `DAYS_IN_MONTH`, `getFinalTariffRate`,
  `runMonthlySimulation` (já usa o motor novo), `generateSyntheticProfile`, `generateSolarFromIrradiance`
  e as reexportações de `year-simulation`, `calendar` e `bill`.
- Nenhum componente alterado. Testes (`npm test`, mesmo script de `pnpm test`): 140 testes, 112 aprovados,
  15 pulados, 13 `todo`, 0 falhas; regressão sem nenhum número mudado. `next build` sem erro.

## Item 0 do plano: testes automáticos (23/12/2026)

- Novos testes em `tests/` (Node `node:test`, sem dependência nova), rodados com `pnpm test`.
- `tsconfig.test.json` compila só os testes e o que eles importam de `lib/` para `.test-build/` (fora do git).
- Nenhum arquivo do motor, da interface ou da configuração do Next foi alterado.
- Registro da exceção "gravar direto": `docs/governance/excecao-gravar-direto.md`.
