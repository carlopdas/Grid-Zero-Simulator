# Modelo da bateria (BESS) e estratégias de operação

Fonte: `lib/year-simulation.ts` (`simulateDay`, `solveStableStart`, `simulateYear`). Versão do item 2 do
plano de correção (23/12/2026).

## Convenções

- Passo de 1 hora: kWh na hora = kW médio da hora.
- Eficiência de ida e volta `ef`; carga e descarga usam η = √ef cada uma (energia na célula = carga × η;
  energia entregue = energia da célula × η).
- SOC mínimo efetivo = maior entre SOC mínimo, 100 − DOD e a reserva da arbitragem.
- A energia guardada é separada por origem (solar e rede), e essa separação passa de um dia para o
  outro. A descarga na ponta sai das duas origens na proporção do que está guardado; fora da ponta,
  sai primeiro a energia solar.
- A energia de partida (SOC inicial), de origem desconhecida, conta como rede nas estratégias que compram
  da rede e como solar no autoconsumo. No indicador de autoconsumo do ano, a energia solar que já estava
  guardada no início e não foi reposta no fim sai da conta (achado N1, corrigido no item 5): com SOC
  inicial manual alto, o autoconsumo não passa mais de 100%.
- Sem tarifa ligada não há ponta: com arbitragem ligada, a bateria opera como autoconsumo.

## Ordem de cada hora

1. Solar atende a carga.
2. Excedente solar carrega a bateria (se a estratégia permite).
3. Bateria descarrega para a carga que falta (se a estratégia permite nesta hora).
4. Recarga pela rede na janela de carga (se a estratégia permite), limitada pela potência do PCS,
   pela folga até a demanda contratada e pelo limite diário de compra.
5. Gerador atende o que ainda falta; o resto vem da rede.
6. Sobra solar (depois da bateria): cortada em Grid Zero ou injetada na rede no modo com injeção
   (`docs/engineering/modelo-injecao.md`). A bateria não injeta.

## Estratégias (texto da aba Bateria)

| Configuração | Carga solar | Carga pela rede | Descarga |
|---|---|---|---|
| Arbitragem desligada | sim | não | a qualquer hora, para a carga |
| Arbitragem ligada, "Apenas Autoconsumo Solar" (`solar_only`) | sim | não | a qualquer hora, para a carga |
| Arbitragem ligada, "Otimização Automática" (`auto_optimization`) | sim | sim, até o SOC alvo no início da ponta | só na ponta |
| Arbitragem ligada, "Apenas Arbitragem" (`arbitrage_only`) | não | sim, até o SOC alvo no início da ponta | só na ponta |

### Janelas, C-rate e garantia (item 11d)

- A descarga "só na ponta" segue o horário de ponta da aba Tarifa, nos dias úteis. Os campos "Início
  Descarga" e "Fim Descarga" da aba Bateria nunca entraram nessa regra e saíram da tela; a aba diz qual horário
  vale. Os valores guardados em projetos antigos são lidos e ignorados.
- Com `allowChargeOutsideWindow` (só no arquivo do projeto, sem campo na tela), a rede pode carregar a bateria
  fora da janela de carga, menos no horário da ponta da aba Tarifa, também nos dias sem ponta (antes valia a
  janela de descarga, que por padrão era o mesmo horário).
- C-rate e garantia em anos são dados do fabricante: não limitam nada. As potências de carga e descarga são as
  informadas, e a troca da bateria segue os ciclos garantidos e o modo de troca. Quando a potência de carga ou
  de descarga por unidade passa de C-rate × capacidade, a aba Bateria avisa (`battery-power-above-crate`).

## Recarga pela rede

A energia que falta para o SOC alvo é dividida pelas horas da janela de carga que restam até o início
da próxima ponta, contando os dias seguintes (fim de semana e feriados incluídos). Como a conta é
refeita a cada hora, o excedente solar que entra antes reduz a compra da rede.

O ano se repete: depois de 31/12, a recarga mira a primeira ponta de janeiro. O SOC inicial automático
usa a mesma conta.

Limitações conhecidas (item 11):
- A recarga não usa a previsão de sol do próprio dia para comprar menos (M1).
- "Otimização Automática" não descarrega o sol guardado em dias sem ponta, mesmo quando a bateria cheia
  obriga a cortar sol no dia seguinte; na revisão do item 2, descarregar a parte solar nesses dias deu
  cerca de R$ 2.000/ano a mais no caso de teste.
- Ponta que atravessa a meia-noite não é suportada.

## Falta de recarga

Em dias com ponta, se o SOC no fim da hora anterior à ponta ficar abaixo do alvo − 1 ponto, a diferença
(convertida para energia comprada, ÷ η) é somada em `gridChargeShortfallKwh` e gera o aviso
`grid-charge-shortfall`.
