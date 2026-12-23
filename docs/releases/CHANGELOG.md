# Histórico de alterações (versão de teste)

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
