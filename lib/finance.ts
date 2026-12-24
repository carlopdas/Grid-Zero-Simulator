// Fluxo de caixa único do simulador (item 4 do plano). As telas só leem o que sai daqui.
// Modelo e premissas: docs/engineering/modelo-financeiro.md.
import type { AnalysisMode, BatteryConfig, GenerationData, InvestmentConfig, ScenarioResult } from './grid-zero-types'

export const FINANCE_DEFAULTS = {
  annualInterestRate: 8,
  systemLifespan: 25,
  tariffInflation: 3,
  generalInflation: 4,
  batteryReplacementInterval: 12,
  inverterReplacementYear: 12,
  inverterReplacementShare: 0.1, // custo da troca do inversor quando o campo fica vazio: 10% do investimento total
  batteryCostPerKwh: 1500,
  warrantedCycles: 6000,
  endOfLifeCapacity: 70,
  moduleDegradationFirstYear: 2,
  moduleDegradationAnnual: 0.5,
} as const

export interface ResolvedInvestment {
  totalInvestment: number
  annualMaintenanceCost: number
  annualInterestRate: number
  systemLifespan: number
  tariffInflation: number
  generalInflation: number
  batteryReplacementInterval: number
  inverterReplacementYear: number
  inverterReplacementCost: number
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const nonNegative = (value: unknown, fallback: number) => (finite(value) ? Math.max(0, value) : fallback)
const rate = (value: unknown, fallback: number) => (finite(value) ? Math.max(-99, value) : fallback)

/** Valores do investimento com os padrões da tela no lugar do que falta ou é inválido. */
export function resolveInvestment(investment: Partial<InvestmentConfig> | undefined): ResolvedInvestment {
  const inv = investment ?? {}
  const totalInvestment = nonNegative(inv.totalInvestment, 0)
  return {
    totalInvestment,
    annualMaintenanceCost: nonNegative(inv.annualMaintenanceCost, 0),
    annualInterestRate: rate(inv.annualInterestRate, FINANCE_DEFAULTS.annualInterestRate),
    // Teto de 100 anos (item 8): uma vida útil enorme, digitada ou vinda de arquivo, travava o fluxo de caixa.
    systemLifespan: finite(inv.systemLifespan) ? Math.min(100, Math.max(1, Math.round(inv.systemLifespan))) : FINANCE_DEFAULTS.systemLifespan,
    tariffInflation: rate(inv.tariffInflation, FINANCE_DEFAULTS.tariffInflation),
    generalInflation: rate(inv.generalInflation, FINANCE_DEFAULTS.generalInflation),
    batteryReplacementInterval: finite(inv.batteryReplacementInterval) ? Math.max(1, inv.batteryReplacementInterval) : FINANCE_DEFAULTS.batteryReplacementInterval,
    inverterReplacementYear: finite(inv.inverterReplacementYear) ? Math.max(0, Math.round(inv.inverterReplacementYear)) : FINANCE_DEFAULTS.inverterReplacementYear,
    inverterReplacementCost: nonNegative(inv.inverterReplacementCost, totalInvestment * FINANCE_DEFAULTS.inverterReplacementShare),
  }
}

// Quantidade como no despacho do motor (year-simulation.ts): pelo menos 1 unidade.
const bankKwh = (battery: BatteryConfig) => Math.max(0, battery.capacity * Math.max(1, battery.quantity ?? 1))

/**
 * SOC mínimo efetivo (%): o maior entre o SOC mínimo, 100 − DoD e a reserva da arbitragem. A reserva fica na seção de
 * arbitragem da aba Bateria e só vale com a arbitragem ligada (item 11e); antes valia escondida, com a arbitragem
 * desligada.
 */
export function effectiveMinSoc(battery: Pick<BatteryConfig, 'minSoc' | 'dod' | 'arbitrageEnabled' | 'arbitrageMinSoc'>): number {
  return Math.max(battery.minSoc ?? 0, 100 - (battery.dod ?? 100), battery.arbitrageEnabled ? battery.arbitrageMinSoc ?? 0 : 0)
}

/** SOC abaixo de um mínimo, sem contar a sobra da conta em ponto flutuante (item 13f): 100 − 92,3 dá
 * 7,700000000000003, e um SOC digitado como 7,7 aparecia como "abaixo do mínimo efetivo 7,7%". */
export function socBelow(value: number, minimum: number): boolean {
  return value < minimum - 1e-9
}

/** Capacidade útil (kWh): entre o SOC máximo e o mínimo efetivo que o motor usa (mínimo, 100 − DoD e reserva da arbitragem). */
export function batteryUsableKwh(battery: BatteryConfig): number {
  const minimum = effectiveMinSoc(battery)
  return bankKwh(battery) * Math.max(0, (battery.maxSoc - minimum) / 100)
}

/** Custo do banco de baterias (R$, valor de hoje), o mesmo da compra e de cada troca. */
export function batteryBankCost(battery: BatteryConfig): number {
  return bankKwh(battery) * Math.max(0, finite(battery.costPerKwh) ? battery.costPerKwh : FINANCE_DEFAULTS.batteryCostPerKwh)
}

export interface BatteryLife {
  /** Ciclos equivalentes por ano: kWh descarregados no ano ÷ capacidade útil. */
  cyclesPerYear: number
  /** Perda de capacidade por ano, em pontos percentuais. */
  lossPercentPerYear: number
  /** Anos até a troca: pelos ciclos garantidos, limitado pela vida máxima; ou o intervalo fixo. Pelo menos 1 ano. */
  lifeYears: number
  limitedBy: 'cycles' | 'max-age' | 'fixed'
  endOfLifePercent: number
}

export function batteryLife(battery: BatteryConfig, investment: ResolvedInvestment, annualDischargedKwh: number): BatteryLife {
  const usable = batteryUsableKwh(battery)
  const cyclesPerYear = usable > 0 && finite(annualDischargedKwh) ? Math.max(0, annualDischargedKwh) / usable : 0
  const warranted = finite(battery.warrantedCycles) && battery.warrantedCycles > 0 ? battery.warrantedCycles : FINANCE_DEFAULTS.warrantedCycles
  const endOfLifePercent = finite(battery.endOfLifeCapacity) ? Math.min(100, Math.max(1, battery.endOfLifeCapacity)) : FINANCE_DEFAULTS.endOfLifeCapacity
  const lossPercentPerYear = ((100 - endOfLifePercent) / warranted) * cyclesPerYear
  const interval = investment.batteryReplacementInterval
  if (battery.replacementMode === 'fixed') return { cyclesPerYear, lossPercentPerYear, lifeYears: interval, limitedBy: 'fixed', endOfLifePercent }
  // Pelo menos 1 ano: no máximo uma troca por ano no fluxo anual.
  const byCycles = cyclesPerYear > 0 ? Math.max(1, warranted / cyclesPerYear) : Number.POSITIVE_INFINITY
  return byCycles <= interval
    ? { cyclesPerYear, lossPercentPerYear, lifeYears: byCycles, limitedBy: 'cycles', endOfLifePercent }
    : { cyclesPerYear, lossPercentPerYear, lifeYears: interval, limitedBy: 'max-age', endOfLifePercent }
}

/**
 * Anos de troca: a k-ésima troca no fim do ano em que a vida acumulada (k × vida) se completa, arredondado
 * para cima. Arredondar o acumulado, e não banco a banco, não deixa o erro de arredondamento se somar.
 * Não há troca no último ano: o banco em serviço no fim entra como valor residual.
 */
export function batteryReplacementYears(lifeYears: number, lifespan: number): number[] {
  const years: number[] = []
  if (!(lifeYears >= 1) || !Number.isFinite(lifeYears)) return years
  for (let k = 1; ; k++) {
    const year = Math.ceil(k * lifeYears - 1e-9)
    if (year >= lifespan) return years
    years.push(year)
  }
}

export function calculateNPV(rate: number, flows: number[]): number {
  if (!Number.isFinite(rate) || rate <= -1 || !flows.every(Number.isFinite)) return Number.NaN
  return flows.reduce((sum, value, year) => sum + value / (1 + rate) ** year, 0)
}
export function calculateIRR(flows: number[]): number | null {
  if (!flows.every(Number.isFinite) || !flows.some(value => value < 0) || !flows.some(value => value > 0)) return null
  let low = -0.99, high = 10
  let lowValue = calculateNPV(low, flows), highValue = calculateNPV(high, flows)
  if (!Number.isFinite(lowValue) || !Number.isFinite(highValue) || lowValue * highValue > 0) return null
  for (let iteration = 0; iteration < 160; iteration++) {
    const mid = (low + high) / 2, value = calculateNPV(mid, flows)
    if (Math.abs(value) < 1e-8) return mid
    if (lowValue * value <= 0) { high = mid; highValue = value } else { low = mid; lowValue = value }
  }
  // Perto de −100% os termos descontados ficam enormes e o VPL na raiz só chega a zero dentro do arredondamento
  // deles; sem convergência nem nessa escala, não há TIR para mostrar.
  const result = (low + high) / 2
  const scale = flows.reduce((sum, value, year) => sum + Math.abs(value) / (1 + result) ** year, 0)
  return Math.abs(calculateNPV(result, flows)) <= 1e-9 * Math.max(1, scale) ? result : null
}
export function findPaybackYear(flows: number[]): number | null {
  let cumulative = 0
  for (let year = 0; year < flows.length; year++) {
    const prior = cumulative
    cumulative += flows[year]
    if (cumulative >= 0 && year > 0) {
      const amount = flows[year]
      return amount > 0 ? year - 1 + Math.max(0, -prior) / amount : year
    }
  }
  return null
}

export interface CashFlowInput {
  /** Economia do 1º ano do cenário "Só FV" (R$/ano), antes da degradação. */
  moduleSavings: number
  /** Economia que a bateria acrescenta no 1º ano (R$/ano). Pode ser negativa. */
  batterySavings: number
  investment: Partial<InvestmentConfig>
  battery: BatteryConfig
  generation: GenerationData
  bessActive: boolean
  /** kWh descarregados pela bateria no ano simulado (base dos ciclos). */
  annualDischargedKwh?: number
}

export interface CashFlowRow {
  year: number
  savings: number
  maintenance: number
  replacements: number
  residual: number
  flow: number
  cumulative: number
  discountedCumulative: number
}

export interface CashFlowResult {
  rows: CashFlowRow[]
  flows: number[]
  investment: number
  moduleSavings: number
  batterySavings: number
  discountRate: number
  npv: number
  irr: number | null
  /** Nulo quando não se paga no período ou quando não há investimento (item 13c; lib/finance-display.ts diz por quê). */
  paybackYear: number | null
  discountedPaybackYear: number | null
  /** Soma da coluna Economia da tabela. */
  totalSavings: number
  /** Soma dos fluxos dos anos 1 em diante (economia − O&M − trocas + residual). */
  netCashFlow: number
  /** (fluxo líquido − investimento) ÷ investimento, em %. Nulo sem investimento. */
  roi: number | null
  /** VPL ÷ investimento. Nulo sem investimento. */
  profitabilityIndex: number | null
  batteryCost: number
  annualBatteryCycles: number
  annualBatteryLossPercent: number
  batteryLifeYears: number | null
  batteryLifeLimitedBy: BatteryLife['limitedBy'] | null
  batteryReplacementYears: number[]
  inverterReplacementYear: number | null
  residualValue: number
}

export function buildCashFlow(input: CashFlowInput): CashFlowResult {
  const inv = resolveInvestment(input.investment)
  const { battery, generation, bessActive } = input
  const lifespan = inv.systemLifespan
  const moduleSavings = finite(input.moduleSavings) ? input.moduleSavings : 0
  const batterySavings = bessActive && finite(input.batterySavings) ? input.batterySavings : 0
  const life = bessActive ? batteryLife(battery, inv, input.annualDischargedKwh ?? 0) : null
  const batteryCost = bessActive ? batteryBankCost(battery) : 0
  const replacementYears = life ? batteryReplacementYears(life.lifeYears, lifespan) : []
  // Custos em valor de hoje corrigidos pela inflação geral até o ano em que acontecem, como a manutenção.
  const costFactorAt = (year: number) => (1 + inv.generalInflation / 100) ** (year - 1)
  const lastInstalled = replacementYears.length ? replacementYears[replacementYears.length - 1] : 0
  // Valor residual: o que falta da vida do banco em serviço (a vida acumulada passa do fim do período),
  // sobre o preço pago por ele (o inicial em valor de hoje; o trocado, no ano da troca).
  const remainingFraction = life ? Math.min(1, Math.max(0, ((replacementYears.length + 1) * life.lifeYears - lifespan) / life.lifeYears)) : 0
  const residualValue = life ? batteryCost * (lastInstalled > 0 ? costFactorAt(lastInstalled) : 1) * remainingFraction : 0
  const inverterYear = inv.inverterReplacementYear > 0 && inv.inverterReplacementYear < lifespan ? inv.inverterReplacementYear : null
  const d1 = finite(generation.moduleDegradationFirstYear) ? generation.moduleDegradationFirstYear : FINANCE_DEFAULTS.moduleDegradationFirstYear
  const da = finite(generation.moduleDegradationAnnual) ? generation.moduleDegradationAnnual : FINANCE_DEFAULTS.moduleDegradationAnnual
  const discountRate = inv.annualInterestRate / 100

  const rows: CashFlowRow[] = [{ year: 0, savings: 0, maintenance: 0, replacements: 0, residual: 0, flow: -inv.totalInvestment, cumulative: -inv.totalInvestment, discountedCumulative: -inv.totalInvestment }]
  for (let year = 1; year <= lifespan; year++) {
    const tariffFactor = (1 + inv.tariffInflation / 100) ** (year - 1)
    const costFactor = (1 + inv.generalInflation / 100) ** (year - 1)
    const moduleFactor = (1 - d1 / 100) * (1 - da / 100) ** (year - 1)
    const installed = replacementYears.filter((y) => y < year).at(-1) ?? 0
    const health = life ? Math.max(life.endOfLifePercent / 100, 1 - (life.lossPercentPerYear / 100) * (year - 1 - installed)) : 0
    const savings = (moduleSavings * moduleFactor + batterySavings * health) * tariffFactor
    const maintenance = inv.annualMaintenanceCost * costFactor
    const replacements = ((replacementYears.includes(year) ? batteryCost : 0) + (inverterYear === year ? inv.inverterReplacementCost : 0)) * costFactor
    const residual = year === lifespan ? residualValue : 0
    const flow = savings - maintenance - replacements + residual
    const prior = rows[year - 1]
    rows.push({ year, savings, maintenance, replacements, residual, flow, cumulative: prior.cumulative + flow, discountedCumulative: prior.discountedCumulative + flow / (1 + discountRate) ** year })
  }

  const flows = rows.map((row) => row.flow)
  const npv = calculateNPV(discountRate, flows)
  const netCashFlow = flows.slice(1).reduce((sum, value) => sum + value, 0)
  const discountedFlows = flows.map((value, year) => value / (1 + discountRate) ** year)
  return {
    rows, flows, investment: inv.totalInvestment, moduleSavings, batterySavings, discountRate,
    npv, irr: calculateIRR(flows),
    // Sem investimento não há o que pagar de volta (item 13c): antes a tela mostrava 0,0 ano com economia e 1,0 ano sem ela.
    paybackYear: inv.totalInvestment > 0 ? findPaybackYear(flows) : null,
    discountedPaybackYear: inv.totalInvestment > 0 ? findPaybackYear(discountedFlows) : null,
    totalSavings: rows.reduce((sum, row) => sum + row.savings, 0), netCashFlow,
    roi: inv.totalInvestment > 0 ? ((netCashFlow - inv.totalInvestment) / inv.totalInvestment) * 100 : null,
    profitabilityIndex: inv.totalInvestment > 0 && Number.isFinite(npv) ? npv / inv.totalInvestment : null,
    batteryCost, annualBatteryCycles: life?.cyclesPerYear ?? 0, annualBatteryLossPercent: life?.lossPercentPerYear ?? 0,
    batteryLifeYears: life?.lifeYears ?? null, batteryLifeLimitedBy: life?.limitedBy ?? null,
    batteryReplacementYears: replacementYears, inverterReplacementYear: inverterYear, residualValue,
  }
}

export interface ScenarioFinanceInput {
  scenarios: { pvOnly: ScenarioResult; pvBess: ScenarioResult }
  battery: BatteryConfig
  generation: GenerationData
  investment: Partial<InvestmentConfig>
}

/** Investimento de cada cenário: "Só FV" sem o banco de baterias quando a bateria está ligada. */
export function scenarioInvestment(key: 'pvOnly' | 'pvBess', battery: BatteryConfig, investment: Partial<InvestmentConfig>): number {
  const total = resolveInvestment(investment).totalInvestment
  return key === 'pvOnly' && battery.enabled ? Math.max(0, total - batteryBankCost(battery)) : total
}

/** Os dois fluxos que as telas mostram: "Só FV" e "FV + bateria". O ganho da bateria entra com sinal, sem corte em zero. */
export function buildScenarioFinance(input: ScenarioFinanceInput): { pvOnly: CashFlowResult; pvBess: CashFlowResult } {
  const { scenarios, battery, generation } = input
  // A troca do inversor custa o que o campo mostra (10% do investimento total informado quando vazio),
  // nos dois cenários: resolvida antes de o "Só FV" descontar a bateria do investimento.
  const investment = { ...input.investment, inverterReplacementCost: resolveInvestment(input.investment).inverterReplacementCost }
  const moduleSavings = scenarios.pvOnly.annualSavings
  return {
    pvOnly: buildCashFlow({ moduleSavings, batterySavings: 0, investment: { ...investment, totalInvestment: scenarioInvestment('pvOnly', battery, investment) }, battery, generation, bessActive: false }),
    pvBess: buildCashFlow({
      moduleSavings, batterySavings: scenarios.pvBess.annualSavings - moduleSavings, bessActive: battery.enabled,
      investment: { ...investment, totalInvestment: scenarioInvestment('pvBess', battery, investment) }, battery, generation,
      annualDischargedKwh: scenarios.pvBess.dischargedKwh ?? 0,
    }),
  }
}

/** Fluxo da análise de investimento para o modo escolhido. "Sem sistema": investimento informado e nenhuma economia. */
export function financeForMode(mode: AnalysisMode, finance: { pvOnly: CashFlowResult; pvBess: CashFlowResult }, input: ScenarioFinanceInput): CashFlowResult {
  if (mode === 'pv-only') return finance.pvOnly
  if (mode === 'pv-bess') return finance.pvBess
  return buildCashFlow({ moduleSavings: 0, batterySavings: 0, investment: input.investment, battery: input.battery, generation: input.generation, bessActive: false })
}

