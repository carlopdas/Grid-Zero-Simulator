# Histórico de alterações (versão de teste)

## Item 0 do plano: testes automáticos (23/12/2026)

- Novos testes em `tests/` (Node `node:test`, sem dependência nova), rodados com `pnpm test`.
- `tsconfig.test.json` compila só os testes e o que eles importam de `lib/` para `.test-build/` (fora do git).
- Nenhum arquivo do motor, da interface ou da configuração do Next foi alterado.
- Registro da exceção "gravar direto": `docs/governance/excecao-gravar-direto.md`.
