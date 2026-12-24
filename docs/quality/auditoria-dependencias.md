# Auditoria das dependências (item 13d, achado B3)

Feita em 24/12/2026 com `pnpm audit` sobre o `pnpm-lock.yaml` da versão de teste (commit 63f87be). A Etapa 1 não
tinha feito esta auditoria.

## Resultado

43 alertas em 16 pacotes: 1 crítico, 27 altos, 14 moderados e 1 baixo (o resumo do pnpm conta 47, porque o postcss
aparece em duas versões, 8.4.31 e 8.5.6, e 4 alertas valem para as duas). Quase todos estão em ferramentas que só
rodam no computador de quem desenvolve ou na compilação, e não chegam à página que o usuário abre.

| Onde roda | Pacotes (quem os traz) | Alertas |
|---|---|---|
| Só no desenvolvimento | cross-spawn (eslint), js-yaml (@eslint/eslintrc), brace-expansion, minimatch e semver (eslint e eslint-config-next) | 1 crítico, 15 altos, 7 moderados |
| Só na compilação do CSS e do Next | postcss, nanoid e source-map-js (next e postcss), browserslist e baseline-browser-mapping (autoprefixer), postcss-selector-parser (tailwindcss) | 8 altos, 5 moderados, 1 baixo |
| Na página | papaparse (leitura de CSV), zod (leitura do arquivo .gridzero), lodash (recharts) | 3 altos, 1 moderado |
| exceljs no Node | unzipper e uuid (dependências do exceljs instaladas pelo pnpm) | 1 alto, 1 moderado |

O crítico (cross-spawn) só vale no Windows, quando o eslint abre outros programas; não chega à página. O projeto não
tem configuração do eslint, então a compilação não o roda.

## Os que chegam à página

- **papaparse 5.5.3:** um CSV feito de propósito com aspas pode fazer a leitura demorar muito. O simulador só lê o
  CSV que o próprio usuário escolhe, então o pior caso é a aba dele travar. A versão 5.7.2 corrige e já cabe na faixa
  do `package.json` (`^5.5.2`).
- **zod 3.25.76:** uma lista muito grande pode gastar muita memória na conferência. O zod só confere o arquivo
  .gridzero que o próprio usuário abre. A correção está no zod 4 (4.6.6 em diante), que muda a API: é uma troca à parte.
- **lodash 4.17.23 (do recharts):** os alertas são sobre `_.template` e sobre `_.unset` e `_.omit` com caminhos vindos
  de fora. O simulador não chama o lodash; o recharts usa `omit` só com nomes do próprio código (`'width'` e
  `'children'`) e não usa `template` nem `unset`. A versão 4.18.1 corrige e cabe na faixa que o recharts pede
  (`^4.17.21`).

## exceljs

O exceljs 4.4.0 é a versão mais nova publicada, e está na página: lê as planilhas .xlsx que o usuário importa
(`lib/spreadsheet.ts`) e gera o Excel do dia (aba Simulação). No navegador, o simulador carrega o arquivo pronto do
pacote (`dist/exceljs.min.js`, pelo campo `browser` do `package.json` dele), que traz as próprias cópias de 68 pacotes,
montadas quando o exceljs foi publicado. O `pnpm audit` não enxerga essas cópias.

- O unzipper não está nesse arquivo (a leitura do zip no navegador é pelo JSZip 3.10.1). O alerta dele (gravar
  arquivos fora da pasta ao extrair um zip) vale só para o exceljs no Node, que o simulador usa só nos testes.
- O uuid 8 está nesse arquivo. O alerta dele vale para as versões 3, 5 e 6 com um buffer passado; o exceljs só chama
  a versão 4 sem buffer.
- O elliptic 6.5.4 está nesse arquivo (vem do crypto-browserify). Há alertas publicados para versões abaixo da 6.6.1,
  sobre assinatura e conferência de assinaturas, que o exceljs não faz.
- As outras cópias não foram auditadas uma a uma. Trocar o exceljs por outra biblioteca é uma mudança maior e fica
  para depois.

## O que falta para atualizar

- Refazer o `pnpm-lock.yaml` dentro das faixas atuais do `package.json` corrige o papaparse, o lodash e parte das
  ferramentas de compilação e de desenvolvimento (o postcss 8.5.6 do próprio projeto, o autoprefixer e o tailwindcss).
- Os 4 alertas do postcss que o next traz continuam: o next 15.5.29 exige o postcss 8.4.31 exato, e o 15.5.31, a
  versão mais nova da linha 15.5, também. Para tirá-los, é preciso forçar a versão do postcss (`pnpm.overrides`) ou
  esperar uma versão do next com postcss novo. Esses alertas valem só na compilação.
- O zod 4 e a troca do exceljs são mudanças à parte.
- Este item não mexeu no `pnpm-lock.yaml`: a Vercel instala pelo arquivo travado, então mudar só o `package.json`
  quebraria a compilação, e o `pnpm-lock.yaml` da versão de teste vem do v0.
