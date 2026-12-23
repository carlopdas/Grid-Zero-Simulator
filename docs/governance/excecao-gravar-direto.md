# Exceção ao protocolo Claude + v0: gravar direto na versão de teste

**Aprovada por:** Luis Souza, no chat do projeto, em 23/12/2026, ao escolher a opção "Gravar direto".
**Motivo:** economizar créditos do v0 (pergunta dele: "É possível fazer economizando o máximo de créditos do V0 possível?").
**Vale até:** o Luis revogar.

## O que muda em relação ao prompt mestre (seção 7)

A seção 7 diz que o v0 implementa e o Claude especifica e audita. Com esta exceção, o Claude
escreve e testa cada correção e grava os arquivos direto no projeto do v0, sem pedir ao v0 que
gere o código. O v0 só é acionado quando a gravação direta não chegar ao build da Vercel.

## O que continua valendo

- Uma alteração por vez: cada entrega é um item do plano de correção aprovado em 23/12/2026.
- Só a versão de teste (branch `v0/carlopdaslg-3304-cd378fde`, PR #2 em rascunho). Produção não é tocada.
- Nenhum dado real de cliente no código; o simulador continua genérico.
- Banco de dados (Supabase) não é usado nem alterado.
- Quality gate da seção 12, nesta ordem, para cada entrega:
  1. `pnpm test` passa (testes de `docs/quality/testes-automaticos.md`), com o resultado guardado como evidência.
  2. Uma sessão independente revisa a entrega contra a referência de teste. Quem escreveu não aprova a própria entrega.
  3. O build da versão de teste na Vercel termina sem erro e a página `/simulator` abre.
  4. A aprovação final é do Luis.
- Toda mudança de número na regressão (`tests/snapshots/regression.json`) é explicada na entrega.

## Como desfazer

Cada gravação vira um commit na branch de teste. Para voltar, restaurar a versão anterior do chat
no v0 ou reverter o commit. O registro de cada entrega fica em `docs/releases/CHANGELOG.md`.
