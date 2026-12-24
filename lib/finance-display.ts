// O que as telas de retorno mostram (item 13c, achado B4): a Análise de Investimento e os Três cenários.
// Funções puras, para os testes conferirem o que a tela mostra em cada estado, sem navegador.
import type { AnalysisMode, BatteryConfig, GenerationData, InvestmentConfig, ScenarioResult } from './grid-zero-types'
import { batteryBankCost, buildScenarioFinance, financeForMode, resolveInvestment, type CashFlowResult } from './finance'
import { fmtBRL, fmtFixed, fmtNum } from './format'

/** Por que payback, TIR, VPL e ROI de um fluxo não valem. */
export type FinanceGap = 'no-system' | 'no-tariff' | 'no-investment' | 'battery-takes-investment'

export interface GapContext {
  tariffEnabled: boolean
  /** Investimento total digitado na Análise de Investimento. */
  totalInvestment: number
  /** Investimento do fluxo: o total, ou, no Só FV com a bateria ligada, o total menos o banco de baterias. */
  flowInvestment: number
  /** Custo do banco de baterias que o Só FV desconta do total. */
  batteryCost: number
  /** Modo Apenas Carga na Análise de Investimento: sem sistema não há retorno. */
  noSystem?: boolean
}

const positive = (value: number) => Number.isFinite(value) && value > 0

/** Lista vazia: os indicadores valem. No modo Apenas Carga só a falta de sistema conta. */
export function financeGaps(ctx: GapContext): FinanceGap[] {
  if (ctx.noSystem) return ['no-system']
  const gaps: FinanceGap[] = []
  if (!ctx.tariffEnabled) gaps.push('no-tariff')
  if (!positive(ctx.totalInvestment)) gaps.push('no-investment')
  else if (!positive(ctx.flowInvestment)) gaps.push('battery-takes-investment')
  return gaps
}

/** O que a tela mostra no lugar do número. */
export const GAP_SHORT: Record<FinanceGap, string> = {
  'no-system': 'Sem sistema',
  'no-tariff': 'Sem tarifa',
  'no-investment': 'Sem investimento',
  'battery-takes-investment': 'Sem investimento',
}

/** A frase que explica a falta. here: na própria Análise de Investimento, onde fica o campo do investimento. */
export function gapNote(gap: FinanceGap, ctx: GapContext, here: boolean): string {
  switch (gap) {
    case 'no-system':
      return 'No modo Apenas Carga não há sistema, então não há retorno a calcular. O Modo de Análise fica na aba Consumo.'
    case 'no-tariff':
      return 'A tarifa está desligada, então o simulador não calcula fatura, economia nem retorno. Ligue a tarifa na aba Tarifas.'
    case 'no-investment':
      return here
        ? 'Informe o investimento total acima para calcular payback, TIR, VPL e ROI.'
        : 'Sem o investimento total, o simulador não calcula payback, TIR, VPL nem ROI. O campo fica na Análise de Investimento, na aba Econômico.'
    case 'battery-takes-investment':
      return `O Só FV usa o investimento total menos o banco de baterias. O total (${fmtBRL(ctx.totalInvestment, true)}) não passa do custo do banco (${fmtBRL(ctx.batteryCost, true)}, aba Bateria), então o Só FV fica sem investimento.`
  }
}

export type Tone = 'positive' | 'negative' | 'muted'

export interface InvestmentView {
  gaps: FinanceGap[]
  payback: string
  discountedPayback: string
  irr: string
  npv: string
  npvTone: Tone
  roi: string
  profitabilityIndex: string
  viability: string
  annualSavings: string
  totalSavings: string
  /** Gráfico do fluxo acumulado: só com os indicadores valendo (sem tarifa ele desenhava só os custos). */
  showChart: boolean
  /** Tabela ano a ano: some sem tarifa e sem sistema, quando só teria custos. */
  showTable: boolean
  notes: string[]
}

export function investmentView(input: {
  finance: CashFlowResult
  annualSavings: number
  analysisMode: AnalysisMode
  tariffEnabled: boolean
  totalInvestment: number
  batteryCost: number
}): InvestmentView {
  const { finance } = input
  const ctx: GapContext = {
    tariffEnabled: input.tariffEnabled, totalInvestment: input.totalInvestment, flowInvestment: finance.investment,
    batteryCost: input.batteryCost, noSystem: input.analysisMode === 'load-only',
  }
  const gaps = financeGaps(ctx)
  const short = gaps.length ? GAP_SHORT[gaps[0]] : null
  const years = (value: number | null) => short ?? (value === null ? 'Não se paga' : `${fmtFixed(value, 1)} anos`)
  const npv = finance.npv
  const tone: Tone = short !== null ? 'muted' : npv >= 0 ? 'positive' : 'negative'
  const money = (value: number) => `R$ ${value.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`
  return {
    gaps,
    payback: years(finance.paybackYear),
    discountedPayback: years(finance.discountedPaybackYear),
    irr: short === null && finance.irr !== null ? `${fmtFixed((finance.irr * 100), 1)}%` : '—',
    npv: short === null && Number.isFinite(npv) ? `R$ ${npv >= 0 ? '' : '-'}${fmtFixed(Math.abs(npv / 1000), 0)}k` : '—',
    npvTone: tone,
    roi: short === null && finance.roi !== null ? `${fmtFixed(finance.roi, 0)}%` : '—',
    profitabilityIndex: short === null && finance.profitabilityIndex !== null ? `${fmtFixed(finance.profitabilityIndex, 2)}x` : '—',
    viability: short ?? (npv >= 0 ? 'Viável' : 'Inviável'),
    annualSavings: input.tariffEnabled ? money(input.annualSavings) : '—',
    totalSavings: input.tariffEnabled ? money(finance.totalSavings) : '—',
    showChart: gaps.length === 0,
    showTable: !gaps.includes('no-tariff') && !gaps.includes('no-system'),
    notes: gaps.map((gap) => gapNote(gap, ctx, true)),
  }
}

export interface ScenarioCardView {
  key: 'none' | 'pvOnly' | 'pvBess'
  label: string
  bill: string
  savings: string
  /** Nulo no modo Apenas Carga e no cenário sem sistema. */
  finance: { investment: string; payback: string; irr: string; npv: string } | null
  best: boolean
}

export interface ComparisonView {
  cards: ScenarioCardView[]
  note: string | null
  batteryIncrement: string | null
}

export function comparisonView(input: {
  scenarios: { none: ScenarioResult; pvOnly: ScenarioResult; pvBess: ScenarioResult }
  finance: { pvOnly: CashFlowResult; pvBess: CashFlowResult }
  analysisMode: AnalysisMode
  tariffEnabled: boolean
  totalInvestment: number
  batteryCost: number
  batteryEnabled: boolean
  /** Na aba Econômico: a Análise Econômica acima explica a tarifa, e a Análise de Investimento abaixo, o investimento. */
  besideInvestment?: boolean
}): ComparisonView {
  const { scenarios, tariffEnabled, analysisMode } = input
  const showFinance = analysisMode !== 'load-only'
  const ctxOf = (flow: CashFlowResult): GapContext => ({ tariffEnabled, totalInvestment: input.totalInvestment, flowInvestment: flow.investment, batteryCost: input.batteryCost })
  const entries = [
    { key: 'none' as const, label: 'Sem sistema', scenario: scenarios.none, flow: null },
    { key: 'pvOnly' as const, label: scenarios.pvOnly.label || 'Só FV', scenario: scenarios.pvOnly, flow: input.finance.pvOnly },
    { key: 'pvBess' as const, label: scenarios.pvBess.label || 'FV + bateria', scenario: scenarios.pvBess, flow: input.finance.pvBess },
  ].map((entry) => ({ ...entry, gaps: entry.flow && showFinance ? financeGaps(ctxOf(entry.flow)) : [] }))
  // "Melhor VPL": só entre dois ou mais cenários com tarifa e investimento, e só se um deles for o maior sozinho.
  const valid = entries.filter((entry) => entry.flow && showFinance && entry.gaps.length === 0 && Number.isFinite(entry.flow.npv))
  const bestNpv = Math.max(...valid.map((entry) => entry.flow!.npv))
  const winners = valid.filter((entry) => entry.flow!.npv === bestNpv)
  const bestKey = valid.length >= 2 && winners.length === 1 ? winners[0].key : null
  const cards: ScenarioCardView[] = entries.map((entry) => {
    const flow = entry.flow
    const short = entry.gaps.length ? GAP_SHORT[entry.gaps[0]] : null
    return {
      key: entry.key,
      label: entry.label,
      bill: tariffEnabled ? fmtBRL(entry.scenario.annualBillAfter / 12, true) : '—',
      savings: tariffEnabled ? fmtBRL(entry.scenario.monthlySavings, true) : '—',
      finance: flow && showFinance ? {
        investment: fmtBRL(flow.investment, true),
        payback: short ?? (flow.paybackYear === null ? 'Não se paga no período' : `${fmtNum(flow.paybackYear)} anos`),
        irr: short === null && flow.irr !== null ? `${fmtNum(flow.irr * 100)}%` : '—',
        npv: short === null ? fmtBRL(flow.npv, true) : '—',
      } : null,
      best: entry.key === bestKey,
    }
  })
  const takes = entries.find((entry) => entry.gaps.includes('battery-takes-investment'))
  const gap: FinanceGap | null = !tariffEnabled ? 'no-tariff'
    : showFinance && !positive(input.totalInvestment) ? 'no-investment'
    : takes ? 'battery-takes-investment' : null
  // Na aba Econômico, a Análise Econômica acima diz que a tarifa está desligada e a Análise de Investimento abaixo pede o
  // investimento; a frase do Só FV ela só mostra quando segue o Só FV (modo Somente Fotovoltaico).
  const repeated = input.besideInvestment && gap !== null && (gap !== 'battery-takes-investment' || analysisMode === 'pv-only')
  const note = gap && !repeated ? gapNote(gap, takes?.flow ? ctxOf(takes.flow) : ctxOf(input.finance.pvBess), false) : null
  const increment = scenarios.pvBess.monthlySavings - scenarios.pvOnly.monthlySavings
  const batteryIncrement = input.batteryEnabled && tariffEnabled
    ? increment > 0.005 ? `A bateria acrescenta ${fmtBRL(increment, true)}/mês.`
      : increment < -0.005 ? `A bateria reduz a economia em ${fmtBRL(-increment, true)}/mês neste cenário.`
      : 'A bateria não muda a economia neste cenário.'
    : null
  return { cards, note, batteryIncrement }
}

const EMPTY_SCENARIO: ScenarioResult = { label: '', annualSavings: 0, monthlySavings: 0, annualBillBefore: 0, annualBillAfter: 0 }

/** A Análise de Investimento a partir das mesmas props que o painel passa ao componente: os testes cobrem também a ligação. */
export function investmentScreen(p: {
  economic: { annualSavings?: number }; battery: BatteryConfig; investment: InvestmentConfig; generation: GenerationData
  analysisMode: AnalysisMode; scenarios?: { pvOnly: ScenarioResult; pvBess: ScenarioResult }; tariffEnabled: boolean
}) {
  const financeInput = { scenarios: p.scenarios ?? { pvOnly: EMPTY_SCENARIO, pvBess: EMPTY_SCENARIO }, battery: p.battery, generation: p.generation, investment: p.investment }
  const finance = financeForMode(p.analysisMode, buildScenarioFinance(financeInput), financeInput)
  const view = investmentView({ finance, annualSavings: p.economic.annualSavings ?? 0, analysisMode: p.analysisMode, tariffEnabled: p.tariffEnabled, totalInvestment: resolveInvestment(p.investment).totalInvestment, batteryCost: batteryBankCost(p.battery) })
  return { finance, view }
}

/** Os Três cenários a partir das mesmas props que o painel passa ao componente. */
export function comparisonScreen(p: {
  scenarios: { none: ScenarioResult; pvOnly: ScenarioResult; pvBess: ScenarioResult }; battery: BatteryConfig; generation: GenerationData
  investment: InvestmentConfig; analysisMode: AnalysisMode; tariffEnabled: boolean; besideInvestment?: boolean
}): ComparisonView {
  const finance = buildScenarioFinance({ scenarios: p.scenarios, battery: p.battery, generation: p.generation, investment: p.investment })
  return comparisonView({
    scenarios: p.scenarios, finance, analysisMode: p.analysisMode, tariffEnabled: p.tariffEnabled, besideInvestment: p.besideInvestment,
    totalInvestment: resolveInvestment(p.investment).totalInvestment, batteryCost: batteryBankCost(p.battery), batteryEnabled: p.battery.enabled,
  })
}
