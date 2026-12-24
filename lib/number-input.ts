// Leitura dos campos numéricos da tela (item 11 do plano, M8). Antes, vários campos voltavam ao valor padrão
// quando se digitava 0 (por exemplo `parseFloat(valor) || 95`) e aceitavam valores negativos.
// Agora: campo vazio ou inválido vale 0, nenhum valor fica abaixo de 0 e, quando o campo tem teto (SOC em %,
// hora do dia), o valor não passa dele. O mínimo de cada grandeza (por exemplo, pelo menos 1 bateria) fica com o
// motor e com os avisos, para não atrapalhar quem está digitando.
export interface NumberInputLimits {
  max?: number
  integer?: boolean
}

export function readNumber(raw: string, limits: NumberInputLimits = {}): number {
  const parsed = Number.parseFloat(String(raw).trim().replace(',', '.'))
  if (!Number.isFinite(parsed)) return 0
  let value = Math.max(0, parsed)
  if (limits.max !== undefined) value = Math.min(limits.max, value)
  return limits.integer ? Math.round(value) : value
}
