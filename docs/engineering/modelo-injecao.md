# Grid Zero e injeção na rede

Fonte: `lib/year-simulation.ts` (destino da sobra solar, créditos por mês), `lib/bill.ts` (fatura com créditos
e Fio B) e a aba Tarifa, cartão "Operação com a rede". Versão do item 5 do plano de correção (23/12/2026).

## Os dois modos

| | Grid Zero (padrão) | Com injeção na rede |
|---|---|---|
| Sobra solar depois da bateria | cortada (`curtailed`) | injetada (`gridExport`) |
| Crédito de energia | não há | abate o consumo, mês a mês |
| TUSD Fio B da Lei 14.300 | não há | sobre a energia compensada |

O despacho da hora (sol, bateria, gerador, rede) é o mesmo nos dois modos; só muda o destino da sobra. A
bateria não injeta: a injeção sai só do sol que sobra depois da carga da bateria. Projetos sem o campo
`gridMode` ficam em Grid Zero.

Balanço de cada hora: geração após o inversor = uso direto + carga solar da bateria + corte + injeção, e
geração = geração após o inversor + corte do inversor. Em Grid Zero a injeção é zero; com injeção, o corte
é zero (o corte do inversor continua nos dois).

## Corte do inversor (A4)

A geração acima do limite do inversor (potência CA do inversor ou a janela de clipping) é cortada antes do
despacho. O indicador `clippingLoss` soma essa energia no ano e em cada mês. O cartão de energia cortada (ou
de injeção) mostra o corte do inversor por dia quando ele existe, e o fluxo de energia mostra a ligação
"Corte do inversor".

Todos os percentuais da geração (autoconsumo, corte, injeção) usam a geração antes do inversor.

## Créditos (Lei 14.300/2022, art. 12 e 13)

A cada mês, para cada posto tarifário:

1. A energia injetada no posto abate primeiro o consumo da rede do mesmo posto (kWh por kWh).
2. O que sobra abate o consumo do outro posto pela relação das tarifas de energia (TE) dos dois postos: 1
   kWh de crédito da fora ponta abate TE fora ponta ÷ TE ponta kWh da ponta (art. 12, § 3º, Grupo A).
3. O que ainda sobra fica como crédito para os meses seguintes.

O ano se repete: janeiro começa com os créditos que sobram em dezembro de uma primeira volta (ano típico,
como o SOC inicial automático da bateria). É o regime permanente: uma terceira volta dá o mesmo. O primeiro
ano real começa sem créditos e pode ter um pouco menos de economia quando os meses de falta vêm antes dos de
sobra (no caso de teste de 350 kWp, o consumo abatido pelos créditos vale cerca de R$ 12,8 mil a menos só no
primeiro ano). O crédito que sobra no
ano típico (`unusedCreditsKwh`) não é usado e vence em 60 meses; o aviso `credits-unused` diz quanto. O saldo
do mês (`creditBalanceKwh`) inclui o que veio de anos anteriores.

Sem a TE ponta e a TE fora ponta na aba Tarifa, o crédito da fora ponta vale na ponta pela relação das
tarifas totais (fora ponta ÷ ponta), que dá menos crédito do que a das TE, e o crédito da ponta vale 1 para 1
na fora ponta. Quando há crédito passando de um posto para o outro, o aviso `credit-te-missing` pede as TE.

Créditos nunca abatem mais do que o consumo da rede do posto. A demanda não é compensada.

## TUSD Fio B sobre a energia compensada (A3)

Fio B do mês = (kWh compensados na ponta × TUSD Fio B ponta + kWh compensados na fora ponta × TUSD Fio B fora
ponta) × parcela do ano. A TUSD Fio B ponta vazia usa a de fora ponta. No A4 Verde, a parcela de fio da TUSD
fica quase toda na ponta, então os dois valores costumam ser bem diferentes: confira na resolução tarifária
da distribuidora. Quando há consumo de ponta compensado e a de ponta está vazia, o aviso `fio-b-peak-missing`
pede o valor. Com injeção em GD I e sem data do pedido de acesso, o aviso `gd1-without-date` lembra que GD I
vale só para pedidos até 07/01/2023. Em GD II antes de 2029, o aviso `fio-b-rises` lembra que o fluxo de
caixa repete o percentual do ano simulado.

Parcela do Fio B (`lawFioBSharePercent`), pelo tipo de GD e pelo ano simulado (o ano de referência da aba
Tarifa, não o ano do relógio):

| Tipo | Quem | Parcela |
|---|---|---|
| GD I | existente na publicação da lei ou com pedido de acesso até 07/01/2023 (art. 26) | 0% até 2045 |
| GD II | pedido de acesso depois (art. 27) | 15% em 2023, 30% em 2024, 45% em 2025, 60% em 2026, 75% em 2027, 90% em 2028; 100% de 2029 em diante |
| GD III | minigeração acima de 500 kW em autoconsumo remoto ou geração compartilhada com um titular de 25% ou mais (art. 27, § 1º) | 100% |

De 2029 em diante vale a regra da ANEEL do art. 17, ainda sem valor definido: os 100% são premissa do
simulador. O campo "Fio B pago sobre a energia compensada (%)" troca a parcela da lei por outra, entre 0% e
100%. A data do pedido de acesso escolhe GD I (até 07/01/2023) ou GD II (depois); GD III é escolhido à mão.
A lei diz "em até 12 meses contados da publicação" (07/01/2022); o simulador aceita 07/01/2023 como último
dia (alguns textos citam 06/01/2023; 07/01/2023 caiu num sábado).

A tabela antiga (4,1% a 27%) era um percentual da tarifa total aplicado sobre a TUSD Fio B, cobrava 16,2%
do Fio B em 2026 no lugar de 60% e cobrava Fio B também em Grid Zero, sem crédito nenhum. O campo
`compensationFactor` deixou de ser usado.

Projetos salvos antes do item 5 gravavam o tipo de GD com outro sentido: "GD II" era o pedido de acesso
entre 07/01/2022 e 07/01/2023 (pela lei, GD I) e "GD III" era o pedido depois disso (pela lei, GD II). Ao
abrir, importar ou salvar um projeto sem o campo `gridMode`, o tipo é refeito pela data do pedido ou, sem
data, pelo sentido antigo (`legacyGdType` em `lib/bill.ts`).

## Fatura com injeção

Energia ponta e fora ponta = (consumo da rede − kWh compensados no posto) × tarifa do posto. O Fio B entra
como linha própria, os tributos incidem sobre tudo, e demanda, ultrapassagem, faturamento mínimo e trava de
economia seguem como antes (com a trava, a parte cortada entra na fatura nova como linha de ajuste, item 11d).

Na divisão da economia por parcela, a injeção tem duas: o consumo abatido pelos créditos
(`compensationSavings`, pela tarifa do posto) e o Fio B (`fioBCostMonthly`, que entra subtraindo), com o
mesmo ajuste das outras parcelas de energia. As parcelas somam a economia do mês.

## Fora do modelo

- Os 40% da TUSD Fio A e os encargos (P&D, EE e TFSEE) que a GD III também paga sobre a energia compensada
  (aviso `gd3-partial`).
- GD I depois de 2045: num fluxo de caixa que passa de 2045, os anos seguintes continuam sem Fio B.
- Regra própria do art. 27, § 2º (pedido de acesso entre o 13º e o 18º mês da lei, com o art. 17 só a partir
  de 2031).
- Subida da parcela do Fio B ao longo dos anos no fluxo de caixa: o fluxo usa a parcela do ano simulado para
  todos os anos (em GD II 2026, 60% em vez de 75% em 2027, 90% em 2028 e 100% depois).
- Vencimento dos créditos mês a mês (60 meses): o ano típico só mostra quanto sobra por ano.
- Autoconsumo remoto, geração compartilhada e rateio de créditos entre unidades.
- Demanda de geração (TUSDg) e limite de injeção pela demanda contratada.
- ICMS, PIS e COFINS próprios da energia compensada: os tributos incidem sobre a fatura depois dos créditos,
  então a energia compensada fica fora da base, como se fosse isenta (o Fio B entra na base). A regra de cada
  estado não está no modelo.
- Custo de disponibilidade do Grupo B (o simulador fatura o Grupo A Verde).
