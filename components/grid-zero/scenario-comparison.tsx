"use client"

import { BatteryConfig, GenerationData, InvestmentConfig, SimulationResults, AnalysisMode } from "@/lib/grid-zero-types"
import { buildScenarioFinance } from "@/lib/finance"
import { fmtBRL, fmtNum } from "@/lib/format"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

interface Props { results: SimulationResults; battery: BatteryConfig; generation: GenerationData; investment: InvestmentConfig; analysisMode: AnalysisMode }

export function ScenarioComparison({ results, battery, generation, investment, analysisMode }: Props) {
  if (!results.scenarios) return null
  // Mesmo fluxo da análise de investimento (lib/finance.ts); o ganho da bateria entra com sinal.
  const finance = buildScenarioFinance({ scenarios: results.scenarios, battery, generation, investment })
  const scenarios = [
    { key: 'none', label: 'Sem sistema', scenario: results.scenarios.none, finance: null },
    { key: 'pvOnly', label: results.scenarios.pvOnly.label || 'Só FV', scenario: results.scenarios.pvOnly, finance: finance.pvOnly },
    { key: 'pvBess', label: results.scenarios.pvBess.label || 'FV + bateria', scenario: results.scenarios.pvBess, finance: finance.pvBess },
  ]
  const financeScenarios = scenarios.flatMap((entry) => (entry.finance && Number.isFinite(entry.finance.npv) ? [entry.finance] : []))
  const bestNpv = financeScenarios.length ? Math.max(...financeScenarios.map((entry) => entry.npv)) : Number.NEGATIVE_INFINITY
  const batteryMonthlyIncrement = results.scenarios.pvBess.monthlySavings - results.scenarios.pvOnly.monthlySavings
  return <Card className="glass-card section-blue animate-fade-in-up">
    <CardHeader><CardTitle className="text-lg">Três cenários</CardTitle><CardDescription>Comparação anual de fatura e indicadores financeiros.</CardDescription></CardHeader>
    <CardContent className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-3">{scenarios.map((entry) => <div key={entry.key} className="rounded-xl border border-border bg-card p-4">
        <div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-semibold">{entry.label}</h3>{entry.finance && Number.isFinite(entry.finance.npv) && entry.finance.npv === bestNpv && <Badge>Melhor VPL</Badge>}</div>
        <dl className="flex flex-col gap-2 text-sm"><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Fatura mensal</dt><dd className="font-medium">{fmtBRL(entry.scenario.annualBillAfter / 12, true)}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Economia mensal</dt><dd className="font-medium">{fmtBRL(entry.scenario.monthlySavings, true)}</dd></div>
        {analysisMode !== 'load-only' && entry.finance && <><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Investimento</dt><dd>{fmtBRL(entry.finance.investment, true)}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Payback</dt><dd>{entry.finance.paybackYear === null ? 'Não se paga no período' : `${fmtNum(entry.finance.paybackYear)} anos`}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">TIR</dt><dd>{entry.finance.irr === null ? '—' : `${fmtNum(entry.finance.irr * 100)}%`}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">VPL</dt><dd>{fmtBRL(entry.finance.npv, true)}</dd></div></>}</dl>
      </div>)}</div>
      {battery.enabled && <p className="text-sm text-muted-foreground">{batteryMonthlyIncrement > 0.005 ? `A bateria acrescenta ${fmtBRL(batteryMonthlyIncrement, true)}/mês.` : batteryMonthlyIncrement < -0.005 ? `A bateria reduz a economia em ${fmtBRL(-batteryMonthlyIncrement, true)}/mês neste cenário.` : 'A bateria não muda a economia neste cenário.'}</p>}
    </CardContent>
  </Card>
}
