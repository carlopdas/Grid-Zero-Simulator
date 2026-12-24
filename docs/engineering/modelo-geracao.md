# Modelo da geração FV

Fonte: `lib/generation.ts`, usada pelo motor (`lib/year-simulation.ts`), pela aba Fotovoltaico
(`components/grid-zero/generation-inputs.tsx`) e pelo aviso de geração específica (`lib/validation.ts`).
Versão do item 11c do plano de correção (24/12/2026), achados M4 e M6.

## Energia de cada mês

| Modo | Energia do mês |
|---|---|
| Calculada | kWp × irradiância do mês (kWh/m²/dia) × PR × dias do mês. Com a irradiância "anual", a média vale em todos os meses. |
| Manual | O total do mês digitado, ou o valor diário × dias do mês. |
| Curva importada de um dia | Soma da curva (kWh de cada hora) × dias do mês; com uma curva por mês, a do mês. |
| Curva importada do ano | Soma das horas do mês na própria série (8.760 ou 8.784 valores). |
| Curva importada, sem curva dada | A geração calculada, e a aba diz isso (veja "Curva importada"). |

Os dias do mês são os do ano simulado, o ano de referência da tarifa ou o ano corrente (`referenceYearOf`, em
`lib/calendar.ts`): fevereiro tem 29 dias em ano bissexto. A aba Fotovoltaico recebe o mesmo ano. Os totais
guardados no projeto (`monthlyGeneration`, `annualGeneration`, `monthlyAverage`) são só um resumo: a aba os
recalcula a cada mudança, pela mesma conta e no mesmo ano, e o motor não os lê. Num projeto aberto, o resumo
guardado só é refeito na primeira mudança na aba; a simulação já usa a conta desde a abertura. Antes, o motor lia esses totais, cada controle da aba os calculava de um
jeito (a potência e o PR usavam a irradiância de cada mês mesmo no modo anual) e trocar o modo não recalculava
nada.

## Curva do dia

Nos modos calculado e manual, a energia do dia (energia do mês ÷ dias do mês) é distribuída pela forma geométrica
do sol numa superfície horizontal: em cada hora, a integral de cos z (ângulo zenital), sem atmosfera, com a
declinação de Cooper no dia 15 do mês e o meio-dia solar às 12 h. A latitude vem do campo "Latitude do local" da aba; sem ela, −15°.
A integral é fechada entre o nascer e o pôr do sol. A latitude muda só a forma, não a energia do mês.

Simplificações: superfície horizontal (sem inclinação nem orientação dos módulos), sem atmosfera nem nuvens na
forma do dia (as nuvens entram só na energia do mês) e meio-dia solar às 12 h (no Brasil ele fica entre cerca de
11h05 e 13h10, conforme a longitude e a época do ano).

A curva anterior era fixa: ia das 5 h às 20 h (15 horas de sol) e gerava 10% do pico das 18 h às 19 h e 2% das
19 h às 20 h, já dentro da ponta. A 15° S, a nova curva tem cerca de 12 h 50 min de sol em janeiro e 11 h 10 min
em junho; a hora das 18 h fica com menos de 1% do dia, e das 19 h em diante não há geração.

## Curva importada

- Colunas: `data` ou `date` (opcional), `hora` ou `hour`, e o valor em `geracao`, `generation`, `kW` ou `kWh`
  (kWh de cada hora). Maiúsculas e acentos não importam ("Geração" vale como `geracao`).
- CSV com data e hora (ou a data junto da hora, como `2026-01-01 13:00` ou `01/01/2026 13:00`) cobrindo todas as
  horas do ano: vira a série do ano, usada hora a hora. Com 29/02 no arquivo, a série tem 8.784 horas.
- Mais de uma linha com a mesma data e hora, ou horas com minutos diferentes no mesmo arquivo (12:00, 12:15,
  12:30; dados de 15 minutos, por exemplo), com ou sem data: o arquivo não é usado, porque não dá para saber se o
  valor é kW ou kWh do intervalo, e a aba pede um valor por hora. Um arquivo horário com todas as horas no mesmo
  minuto (13:30, por exemplo) é aceito como horário.
- CSV sem data, com 8.760 ou 8.784 linhas em ordem (0 h a 23 h de cada dia, a partir de 1º/1): também vira série.
- Qualquer outro arquivo com um valor por hora: a média de cada hora vira a curva de um dia, repetida em todos os
  dias, e a aba diz isso.
- Planilha .xlsx (item 11d, `lib/spreadsheet.ts`): vale a primeira aba, com as mesmas colunas; a primeira linha com
  dados é o cabeçalho. Células de data e de hora do Excel valem como data e hora (lidas em UTC e arredondadas ao
  minuto). Não são lidas: hora guardada como fração do dia sem formato de hora (cai na hora 0) e planilha no
  sistema de datas de 1904 com a hora em coluna própria. Arquivo .xls (Excel 97-2003) não é lido, e a aba pede
  .xlsx ou .csv.
- Valores negativos contam como 0. Vírgula ou ponto como decimal.
- Num ano simulado bissexto com série de 8.760 horas, o 29/02 repete o 28/02; com série de 8.784 horas num ano
  comum, o 29/02 da série fica de fora.
- Editar a curva de um dia hora a hora troca a série do ano por essa curva.
- Sem curva importada nem digitada (o modo foi escolhido sem arquivo, ou o projeto antigo guardava a curva que a
  tela gerava sozinha, a de partida ou a antiga das 5 h às 20 h), a geração usada é a calculada (irradiância × PR,
  com a curva do sol), e a aba diz isso. Uma curva importada ou digitada fica marcada como do usuário
  (`dayCurveFromUser`). Quando não há curva do usuário, o editor por hora parte da curva média da geração calculada.
  A latitude aparece nesse caso, porque a geração calculada a usa.

## Testes

`tests/generation.test.ts` confere a curva (sem geração das 19 h às 5 h a 15° S e a 23,5° S, hora das 18 h
abaixo de 1% do dia a 15° S, simetria, igualdade com a integral numérica da referência), a energia de cada modo,
a troca de modo, a série do ano no motor hora a hora, o CSV e o arquivo do projeto. A referência independente
(`tests/helpers/reference.ts`) calcula a curva à parte, por integral numérica, e o motor a reproduz hora a hora
em `reference-dispatch.test.ts`.
