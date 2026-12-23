# Testes automáticos do motor

Rodar: `pnpm test` (compila `tests/` com `tsconfig.test.json` para `.test-build/` e roda com o executor de testes do Node; precisa de Node 21 ou mais novo). Como o `tsconfig.json` principal inclui `**/*.ts`, o `next build` também confere os tipos dos testes.
Os números de referência vêm da auditoria independente da Etapa 1 (22/12/2026). Todos os cenários
usam um cliente comercial fictício (`tests/helpers/fixtures.ts`); nenhum dado real.

## O que cada arquivo testa

| Arquivo | O que garante |
|---|---|
| `energy-balance.test.ts` | Nas 8.760 horas de cada cenário (os testes de bateria e de gerador ficam como `skip` nos cenários sem eles): geração = uso direto + carga solar + excedente; carga = uso direto + descarga + gerador + rede; nada negativo; potência do PCS e do gerador respeitada; SOC entre o mínimo efetivo e o máximo e coerente com a energia que entra e sai (η = √eficiência); SOC contínuo entre dias. Tolerância 0,001 kWh. |
| `reference-dispatch.test.ts` | Nos cenários de autoconsumo (sem arbitragem ou com `solar_only`), o motor reproduz hora a hora o despacho de uma referência escrita à parte (`tests/helpers/reference.ts`), e a fatura mensal é igual à fórmula de referência Verde A4 aplicada à mesma série. A divisão ponta/fora ponta dessa conferência é a do próprio motor; o calendário da ANEEL é testado à parte (M3). |
| `bill.test.ts` | Demanda faturada, tolerância de 5%, ultrapassagem 2×, tributos por dentro, faturamento mínimo e CIP. |
| `finance.test.ts` | VPL, TIR (contra Newton-Raphson independente), payback interpolado e degradação dos módulos no fluxo. |
| `calendar.test.ts` | 365 dias, fins de semana, feriados nacionais fixos, modo de dias úteis fixos, perfil por dia da semana. |
| `validation.test.ts` | Avisos para dados inválidos ou incompletos. |
| `battery-dispatch.test.ts` | Estratégias da bateria (`docs/engineering/modelo-bess.md`): autoconsumo ≤ 100% e descarga solar dentro do que entrou de sol; nenhuma hora com descarga e recarga pela rede juntas; SOC no alvo no início da ponta em pelo menos 95% dos dias úteis; sem sol excedente, nenhuma descarga conta como solar; sem tarifa, a arbitragem opera como autoconsumo; mais potência de carga não reduz a economia; `solar_only` não compra da rede; arbitragem só descarrega na ponta; `arbitrage_only` não carrega com sol; falta de recarga medida no início da ponta. |
| `known-issues.test.ts` | Problemas confirmados na Etapa 1, escritos como o comportamento correto. Marcados `todo`: aparecem no resultado sem reprovar a suíte. Quem corrige o item do plano tira o `todo`, e o teste passa a ser obrigatório. |
| `regression.test.ts` | Números anuais de cada cenário contra `tests/snapshots/regression.json`. Qualquer mudança reprova; se for intencional, gerar de novo com `GZ_UPDATE_SNAPSHOT=1 pnpm test` e explicar cada número na entrega. |

## Cenários (seção 5 do prompt mestre)

| Cenário do prompt mestre | Onde |
|---|---|
| 1. PV sem bateria e sem diesel | cenário `a` |
| 2. PV com bateria | `b`, `c1`, `c2`, `c3` |
| 3. PV com bateria e diesel | `d` |
| 4. Bateria totalmente carregada | `f1` (SOC inicial 100%) |
| 5. Bateria no SOC mínimo | `f2` (SOC inicial 10%) |
| 6. Excedente solar | `g` (domingo sem carga), `b` |
| 7. Déficit solar | todos (noite) |
| 8. Gerador indisponível | `b` |
| 9. Pico de demanda | `bill.test.ts` (ultrapassagem) |
| 11. Simulação de 8.760 horas | todos |
| 12. Dados incompletos ou inválidos | `validation.test.ts` |
| 13. Transições entre excedente e déficit | todos (manhã e tarde) |
| 15. Limites de potência do PCS | `e` (PCS 50 kW) |
| 16. Limites de potência do gerador | `d` (60 kW) |
| 17. Reserva mínima de SOC | `f2` e o teste de SOC em todos os cenários com bateria |

Ainda sem teste: 10 (falha de equipamento: o motor não modela falhas) e 14 (regra de partida e
parada do gerador, que entra com o item 3 do plano).

## Fora desta suíte

Itens de interface (C1 consumo, C6 relatório, C7 projetos, A6/A7 telas de investimento, A8 landing)
são conferidos na própria entrega de cada item. A ponta padrão de 4 h da tela (parte do M3) também.
Ponta com meia hora (parte do M3) e demanda em 15 minutos (M9) dependem de mudar o passo da
simulação e ficam para o item 11.

Decisões em aberto registradas nos testes:
- M3: o teste do calendário usa os feriados móveis ligados. Com o padrão atual (desligado), 17/02,
  03/04 e 04/06 contam como dias úteis de ponta. Ligar por padrão ou não é decisão do item 11.
- C3: ciclo equivalente = kWh descarregados ÷ capacidade útil; o `cyclesPerDay` da tela usa a
  capacidade nominal. O item 4 fixa uma definição única.
- O balanço solar ainda não inclui exportação. Em 23/12/2026 ficou decidido que o simulador também
  simula a injeção na rede: o item 5 ajusta o balanço e os testes A3.

## Evidência

Cada entrega guarda a saída de `pnpm test`. Na versão do item 2: 150 testes, 127 aprovados,
15 pulados (não se aplicam ao cenário), 8 `todo` (todos reprovando como esperado, mostrando os
problemas que faltam: C3, C4, C5, A3, A4, M3 e o achado novo N1), 0 falhas. Na versão do item 0 eram 140 testes e 13 `todo`.
