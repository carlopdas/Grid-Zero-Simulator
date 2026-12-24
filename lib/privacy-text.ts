// Textos de privacidade das telas (item 13d, achado B3). Sem imports, para a página inicial não carregar o resto.

const STORAGE = 'Os projetos ficam salvos só neste navegador, sem criptografia e sem senha: quem usar este navegador consegue abri-los. Os dados dos projetos não vão para nenhum servidor.'
const ANALYTICS = 'O site conta visitas com o Vercel Web Analytics, que registra a página aberta, de onde veio a visita, a localização aproximada (país, estado e cidade), o sistema, o navegador e o tipo de aparelho, de forma anônima e sem cookies de terceiros. Os dados dos projetos não entram nessa contagem.'

export const PRIVACY_TEXT = {
  storage: `${STORAGE} Para guardar em outro lugar, use Exportar.`,
  analytics: ANALYTICS,
  /** Rodapé do simulador: quem abre direto o /simulator não vê o rodapé da página inicial. */
  footer: `${STORAGE} ${ANALYTICS}`,
  clearTitle: 'Apagar os dados deste navegador?',
  clearButton: 'Apagar dados deste navegador',
  clearConfirm: 'Apagar',
  cleared: 'Dados deste navegador apagados.',
  clearFailed: 'Não foi possível apagar os dados deste navegador. Confira se o navegador permite guardar dados neste site.',
}

/** A frase do aviso antes de apagar, com quantos projetos o navegador guarda. */
export function clearDescription(projectCount: number): string {
  const after = 'Não dá para desfazer. O que está aberto na tela agora continua até você fechar a página; se você salvar de novo, ele volta a ficar neste navegador.'
  const rest = 'as baterias da sua biblioteca e as escolhas de visualização dos gráficos e da tabela'
  if (projectCount <= 0) return `Não há projetos salvos neste navegador. Apaga ${rest}. ${after}`
  const projects = projectCount === 1 ? '1 projeto salvo' : `${projectCount} projetos salvos`
  return `Apaga deste navegador ${projects}, ${rest}. Exporte antes o que quiser guardar. ${after}`
}
