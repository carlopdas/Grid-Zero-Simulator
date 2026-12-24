# Testes automáticos do motor

Rodar: `pnpm test` (compila `tests/` com `tsconfig.test.json` para `.test-build/` e roda com o executor de testes do Node; precisa de Node 21 ou mais novo). Como o `tsconfig.json` principal inclui `**/*.ts`, o `next build` também confere os tipos dos testes.
Os números de referência vêm da auditoria independente da Etapa 1 (22/12/2026). Todos os cenários
usam um cliente comercial fictício (`tests/helpers/fixtures.ts`); nenhum dado real.

## O que cada arquivo testa

| Arquivo | O que garante |
|---|---|
| `energy-balance.test.ts` | Nas 8.760 horas de cada cenário (os testes de bateria e de gerador ficam como `skip` nos cenários sem eles): geração após o inversor = uso direto + carga solar + corte + injeção; Grid Zero sem injeção e, com injeção, nenhuma sobra cortada; carga = uso direto + descarga + gerador + rede; nada negativo; potência do PCS e do gerador respeitada; gerador nunca abaixo da potência mínima nem fora da ponta no modo "só na ponta"; SOC entre o mínimo efetivo e o máximo e coerente com a energia que entra e sai (η = √eficiência); SOC contínuo entre dias. Tolerância 0,001 kWh. |
| `reference-dispatch.test.ts` | Nos cenários de autoconsumo (sem arbitragem ou com `solar_only`), o motor reproduz hora a hora o despacho de uma referência escrita à parte (`tests/helpers/reference.ts`), gerador incluído (também nos cenários com injeção, em que o despacho é o mesmo), e nos cenários em Grid Zero a fatura mensal é igual à fórmula de referência Verde A4 aplicada à mesma série. A divisão ponta/fora ponta dessa conferência é a do próprio motor; o calendário da ANEEL é testado à parte (M3). Desde o item 11c a referência tem a própria curva do sol, por integral numérica, e a geração do motor bate com ela hora a hora. |
| `bill.test.ts` | Demanda faturada, tolerância de 5%, ultrapassagem 2×, tributos por dentro, faturamento mínimo e CIP; Fio B da Lei 14.300 pelo tipo de GD e pelo ano (60% da GD II em 2026), percentual informado na tela, créditos abatendo a energia de cada posto sem passar do consumo e Fio B pela tarifa do posto. |
| `finance.test.ts` | VPL, TIR (contra Newton-Raphson independente; uma TIR muito negativa conferida pelo VPL na raiz), payback interpolado e degradação dos módulos no fluxo. |
| `cash-flow.test.ts` | Fluxo de caixa único (`docs/engineering/modelo-financeiro.md`): reajuste da tarifa e inflação da manutenção e das trocas; ciclos pelos kWh descarregados ÷ capacidade útil, iguais no motor, no fluxo e na aba Bateria; tarifa em dobro não muda os ciclos, com e sem arbitragem; ganho negativo da bateria entra negativo; investimento do "Só FV" igual nas duas telas; indicadores (VPL, TIR, paybacks, economia total) iguais aos da tabela em oito cenários; cenário `b` ano a ano contra uma conta de referência escrita à parte; regras de troca (pelos ciclos com a vida acumulada, pela vida máxima, intervalo fixo, sem troca no último ano, vida mínima de 1 ano), valor residual, custo padrão do inversor nos dois cenários, modo "Sem sistema", vida útil não inteira e padrões de projetos antigos. |
| `grid-injection.test.ts` | Grid Zero e injeção (`docs/engineering/modelo-injecao.md`): em Grid Zero nada é injetado e não há crédito nem Fio B, inclusive em GD II (A3); projeto sem o campo fica em Grid Zero; indicador do corte do inversor no ano e nos meses (A4); com injeção, o mesmo despacho do Grid Zero com a sobra injetada, sem a bateria injetar; créditos e fatura de cada mês contra uma conta de referência escrita à parte em três cenários; passagem de crédito para a ponta pela relação das TE e, sem elas, pela das tarifas totais com aviso; crédito que sobra no ano; janeiro com o saldo de dezembro; diferença de economia igual ao valor dos créditos em GD I; parcelas da economia somando o total; percentual do Fio B informado; crédito da ponta abatendo a fora ponta; ano típico diferente da primeira volta (350 kWp) e igual a uma terceira; tipo de GD de projetos antigos refeito; autoconsumo sem a energia de partida da bateria (N1), sem ajuste nos cenários de SOC automático e com η × (260 − 26) kWh no de SOC inicial de 100%. |
| `consumption.test.ts` | Consumo (`docs/engineering/modelo-consumo.md`, achado C1): no estado inicial da tela, dobrar os kW horários dobra a energia do ano, no motor e nos totais da tela (que batem com o motor mês a mês); no modo kWh o total de cada mês fica fixo e o aviso `monthly-kwh-fixes-total` aparece; projeto antigo sem perfis por dia só vira kWh quando os meses guardados diferem do perfil (também ao abrir pelo `withDefaults`); trocar de Fator para kWh sem kWh informados não muda a energia de nenhum mês; ir de kWh para Fator e voltar não apaga os kWh informados (digitados, de projeto salvo antes do item 6 ou de meses medidos); semana típica na escala do ano; texto da escala; kWh dos perfis por mês igual ao do motor (janeiro conferido à mão); kWh em mês sem perfil, com aviso. |
| `report.test.ts` | Relatório (achado C6): consumo e rede no horário de ponta iguais à soma das horas de ponta do ano e cobertura da ponta pela conta da ponta (não do ano) em quatro cenários; bateria que descarrega na ponta (arbitragem, `c1` contra `c3`) e gerador aumentam a cobertura, e a bateria em autoconsumo do `b` não muda a cobertura de 250 kWp sem bateria; sem tarifa não há ponta; banco, potência e ciclos equivalentes iguais aos do motor, quantidade 0 como 1 unidade e sem ciclo sem capacidade útil; bateria fora da análise não aparece; JSON sem `dimensionamento`, com unidades, geração média por dia do ano simulado, números finitos e que mudam com o cenário; tela sem "kWh/dia" nos totais do ano, com a energia evitada em kWh/ano, sem `toFixed`, sem a redução da fatura quando a tarifa está desligada e sem campos ou vereditos fixos; observações e avisos listados no relatório com os totais do ano na unidade do ano, números com vírgula e sem "curtailed"; a fatura que diverge da informada continua no relatório. |
| `project.test.ts` | Projetos (achados C7 e M7): salvar e abrir no navegador devolve o mesmo projeto, a mesma Análise de Investimento e a mesma simulação em três cenários, e abrir de novo não muda nada; regravar mantém a data de criação; um projeto com defeito no navegador não impede de listar os outros; projeto antigo sem investimento abre sem ele (a tela volta ao padrão) e investimento parcial recebe os padrões; exportar e importar o `.gridzero` devolve tudo igual; arquivo antigo sem investimento, bateria, gerador ou tarifa abre com os valores iniciais do simulador e aviso do que faltava; tarifa antiga incompleta recebe os padrões e mantém a correção do tipo de GD do item 5; dezoito arquivos ruins (não JSON, lista, sem consumo, perfil com 23 horas, fator em texto, modo desconhecido, potência em texto, investimento em texto, vida útil de 100 mil anos, irradiância vazia ou ausente, geração dos meses vazia ou ausente, média mensal da geração ausente, feriados em texto, tarifa de ponta vazia, bateria em texto, carga que estoura a conta) dão mensagem de erro sem abrir; vida útil acima de 100 anos é limitada a 100; baterias personalizadas do projeto se juntam às da biblioteca sem apagar nenhuma, e a da biblioteca fica quando o id é o mesmo. |
| `landing.test.ts` | Página inicial (achado A8): sem métricas, clientes, depoimento, prazos ou vantagens que não dá para conferir no simulador; sem links para `#` nem botões que não fazem nada, nenhum botão dentro de link, e as âncoras usadas existem; um nome só para o produto, igual ao título da página. |
| `energy-flow.test.ts` | Fluxo de energia (item 10): entradas = saídas, com diferença menor que 0,1 kWh, em todos os dias e no ano de cada cenário, contando a energia que já estava na bateria e a que fica nela; sol, rede, gerador e carga iguais aos totais do motor; perdas da bateria iguais a carga × (1 − η) + descarga × (1/η − 1); cada ligação, por dia e no ano, igual à da referência independente nos cenários sem arbitragem; capacidade do banco igual à do motor. |
| `insights.test.ts` | Observações automáticas e notas técnicas (item 10): não repetem os avisos da simulação; a sobra cortada aparece uma vez e nunca com injeção, e a sugestão diz se a bateria já estava cheia ou se a estratégia não guarda sol; nenhuma sugestão manda mexer na janela de descarga, no window clipping ou na potência de carga; a bateria que chega ao SOC alvo da ponta não é marcada; "Bateria pouco utilizada" mostra só fatos medidos e propõe o teste sem afirmar o efeito (simular com mais potência de descarga, conferido com e sem gerador; SOC alvo menor só na otimização automática, porque em só arbitragem não muda a compra; potência de carga não, porque no `b` e no `e` não muda nada; sem dizer que capacidade menor reduz o investimento, que é digitado); o gerador só diz que o diesel sai da economia quando há preço e tarifa; conceitos e notas seguem o modo de ligação à rede, a estratégia da bateria, o gerador e o limite do inversor. |
| `inputs.test.ts` | Estado inicial e entradas (item 11a, M8): leitura dos campos numéricos (vazio e inválido valem 0, nada negativo, teto e inteiro), nenhum campo das abas Bateria, Tarifa, Fotovoltaico e Gerador volta ao padrão na tela ao digitar 0 (ciclos garantidos em 0 continuam valendo 6.000 na conta, agora com aviso); SOC sugerido do modelo salvo entre 0 e 100; total do ano e média do mês da geração iguais aos 12 meses no estado inicial, e a primeira simulação sem aviso; avisos da bateria só com a bateria na simulação; kW negativo conta como 0 sem mudar a escala do mês; perdas da bateria com quantidade 0 iguais às de 1 unidade e às do fluxo de energia; avisos de faixa de SOC vazia, quantidade, eficiência e ciclos garantidos; aviso do gerador sem falar de fatura com a tarifa desligada. |
| `generation.test.ts` | Geração FV (item 11c, M4 e M6, `docs/engineering/modelo-geracao.md`): curva do dia pelo sol sem geração das 19 h às 5 h a 15° S e a 23,5° S e hora das 18 h abaixo de 1% do dia a 15° S, simétrica e igual à integral numérica da referência; latitude muda só a forma; energia de cada modo (calculado, anual, manual, curva de um dia, curva por mês, série do ano, fevereiro bissexto); totais guardados não mudam a simulação; trocar o modo recalcula; série do ano usada hora a hora pelo motor; CSV com data, em ordem, parcial e faltando uma hora; série e latitude no arquivo do projeto; a aba passa toda mudança pela conta única, no ano simulado; curva importada sem curva dada usa a calculada (projeto novo e antigo); ano bissexto igual na aba e no motor; cabeçalhos do CSV com maiúsculas e acento; mais de uma linha na mesma hora, ou horas com minutos diferentes (com ou sem data), recusam o arquivo; todas as horas no mesmo minuto valem como horário. |
| `input-effects.test.ts` | Entradas sem efeito e fatura nova com a trava (item 11d, M5 e M10): com a trava, fatura antes − fatura depois = economia na fatura em cada mês, as linhas somam o total, a linha de ajuste soma o corte e o corte cai só nos meses com economia; as parcelas da cascata (com as negativas) somam a fatura atual menos a nova; os campos de janela de descarga não mudam o resultado e a carga fora da janela não entra na ponta, também nos dias sem ponta; aviso de potência acima do C-rate; conferência do consumo por posto com a carga simulada; leitura de .xlsx (células de hora e de data do Excel, um dia e o ano inteiro, com arquivo feito pelo exceljs). |
| `battery-options.test.ts` | Opção "guardar o sol para a ponta" do item 11e (M2) e a reserva da arbitragem: desligada (false), dá o mesmo resultado hora a hora que sem o campo, e a regressão mostra os mesmos números da versão anterior; ligada, só descarrega na ponta nos dias com ponta, atende a carga nos dias sem ponta, fecha o balanço e baixa a fatura do caso de teste; não muda nada com compra da rede nem sem tarifa; a reserva só vale com a arbitragem ligada. |
| `calendar.test.ts` | 365 dias, fins de semana, feriados nacionais fixos, modo de dias úteis fixos, perfil por dia da semana; pela REN ANEEL 1.000/2021 (item 11b), terça de Carnaval, Sexta-feira da Paixão e Corpus Christi sempre fora da ponta e segunda de Carnaval com ponta, em 2026 e 2027, 250 dias com ponta em 2026, 20/11 fora da ponta só a partir de 2024; ponta padrão de 3 h (18 h às 21 h) com as janelas da bateria alinhadas. |
| `validation.test.ts` | Avisos para dados inválidos ou incompletos; ponta diferente de 3 h vira informação (item 11b), sem aviso com 3 h, inclusive com meia hora ou virando a meia-noite, nem sem tarifa. |
| `battery-dispatch.test.ts` | Estratégias da bateria (`docs/engineering/modelo-bess.md`): autoconsumo ≤ 100% e descarga solar dentro do que entrou de sol; nenhuma hora com descarga e recarga pela rede juntas; SOC no alvo no início da ponta em pelo menos 95% dos dias úteis; sem sol excedente, nenhuma descarga conta como solar; sem tarifa, a arbitragem opera como autoconsumo; mais potência de carga não reduz a economia; `solar_only` não compra da rede; arbitragem só descarrega na ponta; `arbitrage_only` não carrega com sol; falta de recarga medida no início da ponta. |
| `generator.test.ts` | Gerador (`docs/engineering/modelo-gerador.md`): "Sem sistema" com economia zero; litros e custo pela curva de consumo; economia = fatura antes − fatura depois − diesel, por mês e no ano; trava de economia aplicada à fatura antes do diesel; parcelas da economia somam o total; energia evitada fixada no cenário `d`; potência mínima (abaixo dela a rede atende); modo "só na ponta" com e sem tarifa; aviso de gerador que reduz a economia pela comparação sem gerador (e sem acusar o gerador que corta ultrapassagem); aviso de diesel sem preço; horas e partidas com valores fixados (no item 11b, 250 dias com ponta em 2026); nomes dos cenários; projeto antigo usa os padrões. |
| `known-issues.test.ts` | Problemas confirmados na Etapa 1, escritos como o comportamento correto. Marcados `todo`: aparecem no resultado sem reprovar a suíte. Quem corrige o item do plano tira o `todo`, e o teste passa a ser obrigatório. Desde o item 11b não há `todo` aberto: o último, M3 (calendário da ANEEL), virou teste obrigatório. |
| `regression.test.ts` | Números anuais de cada cenário contra `tests/snapshots/regression.json`. Qualquer mudança reprova; se for intencional, gerar de novo com `GZ_UPDATE_SNAPSHOT=1 pnpm test` e explicar cada número na entrega. |

## Cenários (seção 5 do prompt mestre)

| Cenário do prompt mestre | Onde |
|---|---|
| 1. PV sem bateria e sem diesel | cenário `a` |
| 2. PV com bateria | `b`, `c1`, `c2`, `c3` |
| 3. PV com bateria e diesel | `d` (só na ponta), `d2` (sempre que faltar) |
| 4. Bateria totalmente carregada | `f1` (SOC inicial 100%) |
| 5. Bateria no SOC mínimo | `f2` (SOC inicial 10%) |
| 6. Excedente solar | `g` (domingo sem carga), `b`; com injeção na rede: `h`, `h2` (sobra crédito), `h3` (com bateria) |
| 7. Déficit solar | todos (noite) |
| 8. Gerador indisponível | `b` |
| 9. Pico de demanda | `bill.test.ts` (ultrapassagem) |
| 11. Simulação de 8.760 horas | todos |
| 12. Dados incompletos ou inválidos | `validation.test.ts` |
| 13. Transições entre excedente e déficit | todos (manhã e tarde) |
| 14. Gerador acionado e desligado | `d`, `d2` e `generator.test.ts` (regra, potência mínima, partidas) |
| 15. Limites de potência do PCS | `e` (PCS 50 kW) |
| 16. Limites de potência do gerador | `d`, `d2` (60 kW, mínima de 30%) |
| 17. Reserva mínima de SOC | `f2` e o teste de SOC em todos os cenários com bateria |

Ainda sem teste: 10 (falha de equipamento: o motor não modela falhas).

## Fora desta suíte

A ligação das telas de
investimento ao fluxo único (A6, A7; a conta em si está em `cash-flow.test.ts`) é conferida na
própria entrega de cada item. A ponta padrão de 3 h (item 11b) está em `calendar.test.ts`; a ponta com meia
hora fica para a entrega 11b2. O C1 (consumo) saiu
desta lista no item 6: os totais da tela foram para `lib/consumption.ts` e são testados em
`consumption.test.ts`. O C6 (relatório) saiu no item 7: os números do relatório estão em `lib/report.ts`
e são testados em `report.test.ts`. O C7 (projetos) saiu no item 8: salvar, abrir, exportar e importar
estão em `lib/project-storage.ts`, `lib/project-file.ts` e `lib/battery-catalog.ts` e são testados em
`project.test.ts`. O A8 (página inicial) saiu no item 9 e é testado em `landing.test.ts`, que lê o código
da página (`components/landing/landing-page.tsx`). O fluxo de energia e o painel de observações foram
revistos no item 10: as contas estão em `lib/energy-flow.ts` e `lib/insights.ts` e são testadas em
`energy-flow.test.ts` e `insights.test.ts`; o desenho do diagrama é conferido na entrega.
Ponta com meia hora (parte do M3) e demanda em 15 minutos (M9) dependem de mudar o passo da
simulação e ficam para as entregas 11b2 e 11f.

Decisão do item 11b registrada nos testes: o calendário segue a REN ANEEL 1.000/2021 sempre, sem chave
(17/02, 03/04 e 04/06 de 2026 fora da ponta; 16/02, segunda de Carnaval, com ponta).

## Evidência

Cada entrega guarda a saída de `pnpm test`. Na versão do item 11e: 403 testes, 367 aprovados,
36 pulados (não se aplicam ao cenário), 0 `todo`, 0 falhas. No item 11d eram 397 testes e 361 aprovados.
No item 11c eram 381 testes e 345 aprovados.
No item 11b eram 358 testes e 322 aprovados.
No item 11a eram 352 testes, 315 aprovados e
1 `todo` (M3). No item 10
eram 343 testes e 306 aprovados. No item 9
eram 299 testes e 262 aprovados. No item 8
eram 296 testes e 259 aprovados. No item 7
eram 287 testes e 250 aprovados. No item 6
eram 280 testes e 243 aprovados. No item 5
eram 270 testes e 233 aprovados. No item 4
eram 200 testes e 5 `todo`; no item 3, 186 testes e 7 `todo`; no item 2, 150 testes e 8 `todo`; no item 0,
140 testes e 13 `todo`.
