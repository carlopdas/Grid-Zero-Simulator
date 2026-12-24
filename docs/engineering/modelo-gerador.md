# Modelo do gerador a diesel

Fonte: `lib/generator.ts` (regra, potência mínima e curva de consumo) e `lib/year-simulation.ts` (despacho
na hora e custo no mês). Versão do item 3 do plano de correção (23/12/2026).

## Entradas (aba Bateria, cartão "Gerador a Diesel")

| Campo | Unidade | Padrão |
|---|---|---|
| Potência nominal | kW | 20 (tela) |
| Regra de acionamento | `peak` (só no horário de ponta) ou `any_deficit` (sempre que faltar energia) | `peak` |
| Potência mínima | % da nominal | 30 |
| Preço do diesel | R$/L | 7,19 |
| Consumo em vazio F0 | L/h por kW nominal | 0,033 |
| Consumo por kWh entregue F1 | L/kWh | 0,273 |

A potência nominal é em kW (kVA × fator de potência), no regime em que o gerador vai operar (prime ou
standby, conforme o datasheet).

Origem dos padrões (`GENERATOR_DEFAULTS`):
- F0 e F1: exemplo de gerador de 50 kW do manual do HOMER Pro. São valores de exemplo, não padrão do
  programa: troque pelos do datasheet do gerador. Com o consumo a 50% e a 100% da carga,
  F1 = (C100 − C50) ÷ (0,5 × Pn) e F0 = (C100 − F1 × Pn) ÷ Pn.
- Diesel S10: R$ 7,19/L, média nacional na semana até 05/12/2026, segundo dados da ANP citados em
  reportagem de 11/12/2026. Confira o preço local.
- Potência mínima de 30%: valor de partida, sem fonte única. Confira a carga mínima recomendada no manual
  do gerador.

Ao ligar o gerador ou mudar qualquer campo, a tela grava todos os campos no projeto. Projetos salvos antes
do item 3 que não forem editados continuam só com a chave e a potência, e o motor usa os padrões acima.

## Despacho na hora

O gerador entra depois do sol e da bateria (ordem em `docs/engineering/modelo-bess.md`):

1. Só liga se a regra permite: no modo `peak`, só em hora de ponta (dia útil, tarifa ligada); no modo
   `any_deficit`, em qualquer hora.
2. Só liga se a falta (carga − sol − descarga) chega à potência mínima. Abaixo dela, a rede atende.
3. Ligado, entrega a falta até a potência nominal. O resto vem da rede.
4. Não carrega a bateria e não exporta.

No modo "Sem sistema" (`load-only`), que é a referência sem nenhum equipamento, o gerador fica desligado.
Por isso a economia desse cenário é sempre zero. Nos cenários com sistema ele entra, e o nome do cenário
diz isso: "Só FV + gerador" e "FV + bateria + gerador".

## Consumo e custo

Curva linear, a mesma forma usada pelo HOMER, só nas horas em que o gerador está ligado:

L/h = F0 × potência nominal + F1 × potência entregue

Custo do mês = litros do mês × preço do diesel. A economia do mês é a economia da fatura menos o custo do
diesel. A trava de economia (fatura informada menos o custo fixo mínimo) vale só para a fatura e é aplicada
antes de descontar o diesel; o "% da fatura" da trava também é medido só na fatura. A parte que a trava
corta entra na fatura nova como linha "Ajuste da trava de economia" (item 11d): fatura antes − fatura depois =
economia na fatura, em cada mês.

O resultado anual traz os litros, o custo, as horas ligado, as partidas e `generatorNetSavings`: a economia
com o gerador menos a economia da mesma simulação sem ele (energia, demanda e trava incluídas). Partidas
são horas ligadas cuja hora anterior estava desligada, na série corrida do ano; como o ano se repete, a
hora anterior a 01/01 0h é 31/12 23h.

Na divisão da economia por parcela, o gerador tem duas: a energia da rede que ele evitou
(`generatorEnergySavings`, pelo preço da hora e com o mesmo ajuste das outras parcelas de energia) e o
diesel (`generatorFuelCostMonthly`, em R$/mês, que entra subtraindo; o resultado anual tem `generatorFuelCost`,
em R$/ano). As parcelas somam a economia mensal, também quando a trava atua:
o corte da trava cai na proporção sobre as parcelas de energia, inclusive a energia evitada pelo gerador.
A redução de demanda que o gerador causa entra na parcela "Redução de demanda" (peak shaving), que é a da demanda do sistema
inteiro.

## Avisos

- `generator-peak-without-tariff`: modo `peak` com a tarifa desligada; sem ponta, o gerador não liga.
- `generator-no-fuel-price`: preço do diesel zero ou curva de consumo zerada; a economia não desconta o
  combustível.
- `generator-uneconomic`: `generatorNetSavings` negativo, ou seja, o gerador reduz a economia.

## Onde aparece

- Aba Bateria: o cartão mostra o consumo pela curva a 50% e a 100% para conferir com o datasheet.
- Indicadores: o cartão "Energia Gerador" mostra o diesel do ano.
- Análise Econômica: o cartão de economia avisa quanto de diesel já foi descontado; as duas listas de
  parcelas ganham a linha do gerador (energia evitada menos diesel) e o selo do modo diz "+ gerador". O
  gráfico em cascata vai da fatura atual à fatura nova: inclui a energia que o gerador evitou e não inclui o
  diesel, que não entra na fatura. Quando a trava de economia atua, a parte cortada entra na fatura nova como
  "Ajuste da trava de economia" (item 11d), e os degraus chegam à fatura nova quando nenhuma parcela é negativa
  (a cascata não desenha parcela negativa).
- Relatório: "Redução estimada da fatura" é só a fatura; o diesel aparece em linha própria e no JSON.
- Exportação da simulação: a planilha do dia traz a coluna do gerador, e o resumo mensal traz economia na
  fatura, energia do gerador, litros, custo do diesel e a economia final.

## Fora do modelo

- Indisponibilidade e falhas do gerador e da rede: o gerador está sempre disponível e a rede nunca falta
  (o cenário "gerador indisponível" é o mesmo que sem gerador).
- Tempo de partida: com passo de 1 hora, não muda o resultado.
- Manutenção por hora de operação e investimento próprios do gerador: não há campo para eles. No fluxo
  de caixa (item 4, `docs/engineering/modelo-financeiro.md`), entram no investimento total e na
  manutenção anual. A economia do cenário "Só FV + gerador" entra como economia dos módulos, e o diesel
  segue o reajuste da tarifa.
