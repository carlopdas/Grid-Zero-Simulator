# Modelo financeiro (fluxo de caixa único)

Fonte: `lib/finance.ts`. Versão do item 4 do plano de correção (23/12/2026).

Há um fluxo de caixa só. Os cartões de payback, TIR, VPL e ROI, o gráfico, a tabela "Fluxo de caixa ano a
ano" e a comparação dos três cenários leem a mesma série, calculada em `buildCashFlow` e montada para os
cenários em `buildScenarioFinance`. As telas não fazem conta de fluxo.

## Entradas

Aba Econômico, "Análise de Investimento" (padrões em `FINANCE_DEFAULTS`, os mesmos que a tela mostra):

| Campo | Padrão |
|---|---|
| Investimento total (R$) | 0 |
| Manutenção anual (R$, valor de hoje) | 0 |
| Juros (taxa de desconto, % a.a.) | 8 |
| Vida útil do sistema (anos) | 25 |
| Reajuste da tarifa (% a.a.) | 3 |
| Inflação geral IPCA (% a.a.) | 4 |
| Vida máxima da bateria, ou intervalo de troca no modo "Intervalo fixo" (anos) | 12 |
| Ano da troca do inversor (0 = sem troca) | 12 |
| Custo da troca do inversor (R$, valor de hoje) | 10% do investimento total informado, o mesmo nos dois cenários |

Aba Bateria: custo por kWh, ciclos garantidos, capacidade no fim da vida e modo de troca ("Por ciclos" ou
"Intervalo fixo"). Aba Fotovoltaico: degradação dos módulos no 1º ano e nos anos seguintes.

Da simulação: a economia anual dos cenários "Só FV" e "FV + bateria" e os kWh que a bateria descarregou
no ano.

## Economia de cada ano

Para o ano t (1 até a vida útil N):

- Módulos: economia do "Só FV" × (1 − degradação do 1º ano) × (1 − degradação anual)^(t−1).
- Bateria: (economia do "FV + bateria" − economia do "Só FV") × saúde da bateria no ano. O ganho entra
  com sinal: se a bateria aumenta a fatura, o ganho é negativo e o fluxo mostra isso (A6).
- As duas parcelas somadas × (1 + reajuste da tarifa)^(t−1) (C4).

A economia já vem líquida do diesel quando há gerador (item 3, `docs/engineering/modelo-gerador.md`), e
o diesel segue o reajuste da tarifa junto com o resto.

## Custos de cada ano

Os custos são informados em valor de hoje e corrigidos pela inflação geral até o ano em que acontecem,
como a economia é corrigida pelo reajuste da tarifa: o fluxo inteiro fica em valores do ano.

- Manutenção: valor informado × (1 + inflação geral)^(t−1).
- Troca da bateria: custo do banco (kWh × quantidade × R$/kWh) × (1 + inflação geral)^(t−1), nos anos
  de troca.
- Troca do inversor: o custo informado × (1 + inflação geral)^(t−1), no ano informado, se ele for antes
  do último ano.
- Valor residual, no último ano: o preço pago pelo banco em serviço (o inicial em valor de hoje, ou o do
  ano da troca) × ((n + 1) × vida − N) ÷ vida, entre 0 e 1, com n trocas no período. É a vida acumulada
  que passa do fim do período, a mesma conta das trocas; com vida não inteira pode dar um pouco menos do
  que o que falta ao último banco em anos inteiros. É depreciação linear, não preço de revenda.
  O inversor e os módulos não entram. Quando a bateria acabou de ser trocada, o residual é quase o preço
  dela, e no VPL os dois quase se anulam (a troca do ano 24 e o residual do ano 25).

Fluxo do ano = economia − manutenção − trocas + valor residual. O ano 0 é o investimento, com sinal
negativo. VPL, TIR, payback simples e payback descontado saem dessa série; o payback é interpolado dentro
do ano em que o acumulado cruza zero. Sem investimento (ano 0 igual a zero) não há payback (item 13c). O que as
telas mostram quando falta tarifa, investimento ou sistema sai de `lib/finance-display.ts`: "Sem tarifa",
"Sem investimento" ou "Sem sistema" no lugar dos números, e uma frase que diz o que falta. A TIR aparece quando a conta acha uma raiz entre −99% e 1.000% ao
ano e ela converge (fluxos com mais de uma raiz podem ficar sem TIR). Num projeto que
perde dinheiro todo ano e só tem o valor residual positivo no fim, ela existe e é muito negativa.

## Ciclos, saúde e troca da bateria

Ciclo equivalente = kWh descarregados no ano ÷ capacidade útil (C3). Os kWh descarregados são os
entregues pela bateria, depois da perda de descarga (a raiz da eficiência de ida e volta); a energia que
sai das células é um pouco maior (÷ 0,949 com 90% de eficiência), então a vida pelos ciclos sai cerca de
5% mais longa do que pela energia das células. Capacidade útil = capacidade × quantidade (pelo menos 1,
como no motor) × (SOC máximo − mínimo efetivo), com o mínimo efetivo do motor: o maior entre SOC mínimo,
100 − DoD e a reserva da arbitragem. É a mesma definição de ciclo do motor (`cyclesPerDay`, média nos 365
dias), da aba Bateria e do painel de observações (média só nos dias úteis). Os ciclos não dependem de
preço: tarifa em dobro dá os mesmos ciclos.

- Perda por ano (pontos percentuais) = (100 − capacidade no fim da vida) ÷ ciclos garantidos × ciclos por
  ano.
- Saúde no ano t = máximo entre a capacidade no fim da vida e 1 − perda × anos já usados pelo banco em
  serviço. Banco novo começa com saúde 1.
- Vida do banco:
  - "Por ciclos": ciclos garantidos ÷ ciclos por ano, mas no máximo a "Vida máxima da bateria" (o
    envelhecimento pelo tempo não é modelado, e sem esse limite uma bateria pouco usada duraria décadas).
  - "Intervalo fixo": o intervalo informado.
  - A vida usada no fluxo é de pelo menos 1 ano (no máximo uma troca por ano).
- Anos de troca: a k-ésima troca acontece no fim do ano em que a vida acumulada (k × vida) se completa,
  arredondado para cima. Com vida de 5,35 anos, as trocas caem nos anos 6, 11, 17 e 22. Arredondar o
  acumulado evita que o arredondamento de cada banco se some. Não há troca no último ano; o banco em
  serviço no fim entra como valor residual.

A aba Bateria mostra os mesmos ciclos, perda e vida que entram no fluxo; a análise de investimento mostra
também os anos de troca e o valor residual. O campo "Garantia (anos)" da aba Bateria não entra na conta.

## Cenários

| Cenário | Economia | Investimento |
|---|---|---|
| Só FV | economia do "Só FV" | investimento total menos o banco de baterias, quando a bateria está ligada |
| FV + bateria | módulos + ganho da bateria | investimento total |

Os dois cartões (análise de investimento e comparação de cenários) usam o mesmo investimento (A7). A
análise de investimento mostra o cenário do modo escolhido. No modo "Sem sistema", mostra o investimento
informado sem economia nenhuma.

O investimento e a manutenção do gerador não têm campo próprio: entram no investimento total e na
manutenção anual.

## Fora do modelo

- Envelhecimento da bateria pelo tempo, a não ser pelo limite da vida máxima.
- Queda dos ciclos por ano à medida que a bateria perde capacidade (os ciclos ficam os do ano simulado).
- Custo do inversor da bateria (PCS) separado do banco, e financiamento, impostos sobre a receita e
  depreciação contábil.
- Inflação própria do diesel e das trocas: as trocas seguem a inflação geral, e o diesel segue o
  reajuste da tarifa. Uma queda de preço da bateria nos próximos anos não é modelada.
- Com injeção na rede, a subida da parcela do Fio B da Lei 14.300 nos anos seguintes: o fluxo repete a
  parcela do ano simulado (`docs/engineering/modelo-injecao.md`).
