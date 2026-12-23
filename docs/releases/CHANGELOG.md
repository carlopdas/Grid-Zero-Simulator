# Histórico de alterações (versão de teste)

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
