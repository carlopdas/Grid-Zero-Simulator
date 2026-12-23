"use client"

import { BatteryConfig, GenerationData, InvestmentConfig, SimulationResults, AnalysisMode } from "@/lib/grid-zero-types"
import { buildCashFlow } from "@/lib/finance"
import { fmtBRL, fmtNum } from "@/lib/format"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

interface Props { results: SimulationResults; battery: BatteryConfig; generation: GenerationData; investment: InvestmentConfig; analysisMode: AnalysisMode }

export function ScenarioComparison({ results, battery, generation, investment, analysisMode }: Props) {
  if (!results.scenarios) return null
  const batteryCost = battery.capacity * (battery.quantity ?? 1) * (battery.costPerKwh ?? 1500)
  const scenarios = [
    { key: 'none', label: 'Sem sistema', scenario: results.scenarios.none, moduleSavings: 0, batterySavings: 0, totalInvestment: 0, bessActive: false },
    { key: 'pvOnly', label: results.scenarios.pvOnly.label || 'Só FV', scenario: results.scenarios.pvOnly, moduleSavings: results.scenarios.pvOnly.annualSavings, batterySavings: 0, totalInvestment: battery.enabled ? Math.max(0, investment.totalInvestment - batteryCost) : investment.totalInvestment, bessActive: false },
    { key: 'pvBess', label: results.scenarios.pvBess.label || 'FV + bateria', scenario: results.scenarios.pvBess, moduleSavings: results.scenarios.pvOnly.annualSavings, batterySavings: Math.max(0, results.scenarios.pvBess.annualSavings - results.scenarios.pvOnly.annualSavings), totalInvestment: investment.totalInvestment, bessActive: battery.enabled },
  ].map((entry) => ({ ...entry, finance: buildCashFlow({ moduleSavings: entry.moduleSavings, batterySavings: entry.batterySavings, investment: { ...investment, totalInvestment: entry.totalInvestment }, battery, generation, lifespan: investment.systemLifespan, bessActive: entry.bessActive }) }))
  const financeScenarios = scenarios.filter((entry) => entry.key !== 'none' && Number.isFinite(entry.finance.npv))
  const bestNpv = financeScenarios.length ? Math.max(...financeScenarios.map((entry) => entry.finance.npv)) : Number.NEGATIVE_INFINITY
  const batteryMonthlyIncrement = results.scenarios.pvBess.monthlySavings - results.scenarios.pvOnly.monthlySavings
  return <Card className="glass-card section-blue animate-fade-in-up">
    <CardHeader><CardTitle className="text-lg">Três cenários</CardTitle><CardDescription>Comparação anual de fatura e indicadores financeiros.</CardDescription></CardHeader>
    <CardContent className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-3">{scenarios.map((entry) => <div key={entry.key} className="rounded-xl border border-border bg-card p-4">
        <div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-semibold">{entry.label}</h3>{Number.isFinite(entry.finance.npv) && entry.finance.npv === bestNpv && entry.key !== 'none' && <Badge>Melhor VPL</Badge>}</div>
        <dl className="flex flex-col gap-2 text-sm"><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Fatura mensal</dt><dd className="font-medium">{fmtBRL(entry.scenario.annualBillAfter / 12, true)}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Economia mensal</dt><dd className="font-medium">{fmtBRL(entry.scenario.monthlySavings, true)}</dd></div>
        {analysisMode !== 'load-only' && entry.key !== 'none' && <><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Payback</dt><dd>{entry.finance.paybackYear === null ? 'Não se paga no período' : `${fmtNum(entry.finance.paybackYear)} anos`}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">TIR</dt><dd>{entry.finance.irr === null ? '—' : `${fmtNum(entry.finance.irr * 100)}%`}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">VPL</dt><dd>{fmtBRL(entry.finance.npv, true)}</dd></div></>}</dl>
      </div>)}</div>
      {battery.enabled && <p className="text-sm text-muted-foreground">{batteryMonthlyIncrement > 0 ? `A bateria acrescenta ${fmtBRL(batteryMonthlyIncrement, true)}/mês.` : 'A bateria não se paga sozinha neste cenário e pode aumentar a fatura.'}</p>}
    </CardContent>
  </Card>
}
