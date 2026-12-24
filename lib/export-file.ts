// Nome de arquivo e aviso da exportação para Excel (item 13f).

/** Parte do nome do arquivo tirada do nome do projeto: sem acento, minúsculas, letras e números ligados por hífen.
 * Antes, "Usina São José" virava "usina-s-o-jos-", porque as letras com acento eram trocadas por hífen. */
export function exportFileSlug(projectName: string): string {
  const slug = projectName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'projeto'
}

export const EXPORT_ERROR_TEXT = 'Não foi possível gerar a planilha do Excel. Tente de novo; se o erro continuar, recarregue a página.'
