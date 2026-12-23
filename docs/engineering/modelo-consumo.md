# Modelo do consumo

Fonte: `lib/consumption.ts` (modo dos 12 meses, troca de modo, projetos antigos), `lib/calendar.ts` (perfil
de cada dia) e `lib/year-simulation.ts` (escala de cada mês). Versão do item 6 do plano de correção
(23/12/2026).

## Como a carga de cada hora é montada

1. Cada dia da semana tem um perfil de 24 valores em kW (aba "Perfil horário semanal"), ou "Não opera".
   Com passo de 1 hora, kW médio da hora = kWh da hora.
2. A aba "12 meses" escolhe como cada mês é escalado:
   - **Fator** (padrão): carga da hora = perfil do dia × fator do mês (1 = como no perfil). A energia do
     ano é a soma dos perfis de todos os dias do ano de referência vezes os fatores. Dobrar os kW
     horários dobra a energia.
   - **kWh**: o total de cada mês é o informado. O motor multiplica os perfis do mês por
     kWh informado ÷ kWh dos perfis no mês, então os kW horários só dão a forma da curva.
3. Os dias da semana de cada mês são os do ano de referência da tarifa, na tela e no motor.

## Estado inicial e projetos antigos

A tela começa com o perfil comercial de 100 kWh/dia e guardava os 12 meses como 100 kWh × dias do mês. Antes
deste item, a primeira edição no consumo criava o modo kWh com esses totais, e mudar os kW horários (ou o
"Escalar preset para kWh/dia") só mudava a forma da curva (achado C1).

Agora, sem perfis por dia da semana (estado inicial ou projeto salvo antes deles), o modo é:
- **Fator**, quando os 12 meses guardados apenas repetem o perfil (kWh do dia × dias do mês, com 0,1% de
  tolerância; fevereiro vale com 28 ou 29 dias) ou estão vazios ou zerados. Esses kWh não traziam
  informação e não ficam guardados. Num ano de referência bissexto, fevereiro passa a ter 29 dias de carga.
  Um projeto antigo com os 12 meses zerados, que antes simulava consumo zero, passa a simular o perfil.
- **kWh**, quando algum mês guardado difere do perfil (consumo medido em fatura, por exemplo). Esses kWh
  contam como informados.

Projeto que já tem perfis por dia da semana abre como foi salvo. Isso inclui os projetos salvos ou criados
depois que a tela passou a ter perfis por dia e antes deste item: eles guardaram o modo kWh com 100 kWh ×
dias do mês e continuam assim, agora com o aviso em destaque; escolher Fator na aba 12 meses resolve.

## Troca de modo

- kWh → Fator: os fatores ficam como estavam (o padrão é 1), a energia volta a sair dos perfis e os kWh
  ficam guardados.
- Fator → kWh, com kWh informados (digitados, "Distribuir igual", meses medidos de projeto antigo ou
  projeto salvo antes deste item): voltam os kWh como estavam.
- Fator → kWh, sem kWh informados: cada mês recebe o total que o Fator dava, e a energia não muda. Esses
  kWh ficam marcados como copiados do perfil (`monthlyKwhInformed: false`); se o perfil mudar e o usuário
  voltar a Fator e depois a kWh, eles são copiados de novo.
- "Distribuir igual" passa para kWh com o total do ano dividido por 12.

## Avisos

- `monthly-kwh-fixes-total` (informação): no modo kWh, quando algum mês escala os perfis por mais de 5%.
  Diz a faixa de multiplicação e que, para a energia seguir os kW horários, é preciso usar Fator. A aba de
  perfis mostra o mesmo aviso em destaque sempre que o modo é kWh.
- `monthly-kwh-without-profile`: kWh informado em mês cujos perfis somam zero (todos os dias "Não opera"
  ou perfis zerados); esse consumo não entra na simulação, e a barra do mês na aba 12 meses mostra zero,
  como o motor.
- `zero-month-consumption` (já existia): mês com 0 kWh no modo kWh.

Os cartões "Seg · X kWh" mostram os kWh do perfil daquele dia, antes do fator ou dos kWh do mês. A
"Semana típica" do resumo é a semana dos perfis vezes a escala média do ano (fator médio no modo Fator;
kWh do ano ÷ kWh dos perfis no modo kWh), para ficar na mesma escala que a média diária e o ano. Os totais
da tela estão em `consumptionTotals` (`lib/consumption.ts`).
