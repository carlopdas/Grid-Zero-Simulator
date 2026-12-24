// Leitura de planilhas .xlsx (item 11d). A aba Fotovoltaico aceitava .xlsx no botão, mas só lia CSV; agora as duas
// importações (curva FV e perfil de carga) leem a primeira aba com o exceljs e passam as linhas por aqui, como texto,
// para usar a mesma leitura do CSV.

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Texto de uma célula do exceljs. Data e hora viram "AAAA-MM-DD HH:MM" e uma hora sem data (célula de hora, que o
 * Excel guarda no dia 30/12/1899) vira "HH:MM". O exceljs lê as datas como UTC; a hora é arredondada ao minuto,
 * porque 13:00 pode vir como 12:59:59,999. Fórmula vale pelo resultado; texto formatado, pelo texto.
 */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) {
    const time = value.getTime()
    if (!Number.isFinite(time)) return ''
    const d = new Date(Math.round(time / 60000) * 60000)
    const clock = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
    if (d.getUTCFullYear() < 1900) return clock
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${clock}`
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (typeof value === 'string') return value
  if (typeof value === 'object') {
    const cell = value as { result?: unknown; richText?: { text?: string }[]; text?: unknown; error?: unknown }
    if ('error' in cell && cell.error !== undefined) return ''
    if ('result' in cell) return cellText(cell.result)
    if (Array.isArray(cell.richText)) return cell.richText.map((part) => part.text ?? '').join('')
    if ('text' in cell) return cellText(cell.text)
  }
  return ''
}

/** Linhas de uma aba (a primeira linha com dados é o cabeçalho) como registros de texto, um por linha. */
export function recordsFromSheet(rows: unknown[][]): Record<string, string>[] {
  const [header, ...body] = rows
  if (!header) return []
  const names = header.map((value) => cellText(value).trim())
  return body
    .map((row) => Object.fromEntries(names.map((name, index) => [name, cellText(row[index]).trim()] as const).filter(([name]) => name !== '')))
    .filter((record) => Object.values(record).some((value) => value !== ''))
}

/** Primeira aba de um arquivo .xlsx como registros de texto. O exceljs só entra quando um arquivo é lido. */
export async function readXlsxRecords(data: ArrayBuffer): Promise<Record<string, string>[]> {
  const ExcelJS = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(data)
  const sheet = workbook.worksheets[0]
  if (!sheet) throw new Error('A planilha não contém abas')
  const rows: unknown[][] = []
  sheet.eachRow((row) => { rows.push((row.values as unknown[]).slice(1)) })
  return recordsFromSheet(rows)
}

/** .xls (Excel 97-2003) não é lido: só .xlsx e .csv. */
export const isOldExcel = (name: string) => /\.xls$/i.test(name)
export const isXlsx = (name: string) => /\.xlsx$/i.test(name)
