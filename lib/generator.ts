// Gerador a diesel (item 3 do plano, 23/12/2026). Modelo descrito em docs/engineering/modelo-gerador.md.
import type { GeneratorConfig, GeneratorDispatchMode } from './grid-zero-types'

// Valores usados quando o projeto não informa o campo (inclui os projetos salvos antes do item 3).
// - Curva de consumo linear, a mesma forma usada pelo HOMER: L/h = F0 × potência nominal + F1 × potência entregue.
//   F0 = 0,033 L/h por kW nominal e F1 = 0,273 L/kWh são o exemplo de gerador de 50 kW do manual do HOMER Pro;
//   troque pelos valores do datasheet do gerador (consumo a 50% e a 100% da carga).
// - Diesel S10: R$ 7,19/L, média nacional na semana até 05/12/2026, segundo dados da ANP citados em reportagem
//   de 11/12/2026; confira o preço local.
// - Potência mínima de 30% da nominal: valor de partida, sem fonte única; confira a carga mínima no manual do gerador.
export const GENERATOR_DEFAULTS: { dispatchMode: GeneratorDispatchMode; minLoadPercent: number; fuelPricePerLiter: number; fuelInterceptLPerHKw: number; fuelSlopeLPerKwh: number } = {
  dispatchMode: 'peak',
  minLoadPercent: 30,
  fuelPricePerLiter: 7.19,
  fuelInterceptLPerHKw: 0.033,
  fuelSlopeLPerKwh: 0.273,
}

export interface GeneratorSettings {
  enabled: boolean
  nominalPower: number
  dispatchMode: GeneratorDispatchMode
  minLoadPercent: number
  fuelPricePerLiter: number
  fuelInterceptLPerHKw: number
  fuelSlopeLPerKwh: number
}

const finite = (value: number | undefined, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)

export function resolveGenerator(generator: GeneratorConfig): GeneratorSettings {
  return {
    enabled: Boolean(generator.enabled),
    nominalPower: Math.max(0, finite(generator.nominalPower, 0)),
    dispatchMode: generator.dispatchMode === 'any_deficit' ? 'any_deficit' : GENERATOR_DEFAULTS.dispatchMode,
    minLoadPercent: Math.min(100, Math.max(0, finite(generator.minLoadPercent, GENERATOR_DEFAULTS.minLoadPercent))),
    fuelPricePerLiter: Math.max(0, finite(generator.fuelPricePerLiter, GENERATOR_DEFAULTS.fuelPricePerLiter)),
    fuelInterceptLPerHKw: Math.max(0, finite(generator.fuelInterceptLPerHKw, GENERATOR_DEFAULTS.fuelInterceptLPerHKw)),
    fuelSlopeLPerKwh: Math.max(0, finite(generator.fuelSlopeLPerKwh, GENERATOR_DEFAULTS.fuelSlopeLPerKwh)),
  }
}

export const generatorMinKw = (g: GeneratorSettings) => g.nominalPower * g.minLoadPercent / 100

// Potência entregue na hora (kW = kWh na hora), depois do sol e da bateria. O gerador só liga quando a regra
// permite e a falta chega à potência mínima; ligado, entrega a falta até a potência nominal. Abaixo da mínima,
// quem atende é a rede. Ele não carrega a bateria e não exporta.
export function generatorDispatch(g: GeneratorSettings, deficitKw: number, isPeakHour: boolean): number {
  if (!g.enabled || g.nominalPower <= 0 || !(deficitKw > 1e-9)) return 0
  if (g.dispatchMode === 'peak' && !isPeakHour) return 0
  if (deficitKw < generatorMinKw(g) - 1e-9) return 0
  return Math.min(deficitKw, g.nominalPower)
}

// Litros consumidos numa hora com o gerador entregando outputKw.
export function generatorFuelLiters(g: GeneratorSettings, outputKw: number): number {
  return outputKw > 0 ? g.fuelInterceptLPerHKw * g.nominalPower + g.fuelSlopeLPerKwh * outputKw : 0
}
