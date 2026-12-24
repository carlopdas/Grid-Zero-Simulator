"use client"

import { BatteryConfig, GenerationData, InvestmentConfig, SimulationResults, AnalysisMode } from "@/lib/grid-zero-types"
import { comparisonScreen } from "@/lib/finance-display"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

interface Props {
  results: SimulationResults; battery: BatteryConfig; generation: GenerationData; investment: InvestmentConfig; analysisMode: AnalysisMode
  /** Sem tarifa não há fatura nem economia: os valores dizem isso em vez de mostrar zero (item 13c). */
  tariffEnabled: boolean
  /** Na aba Econômico, entre a Análise Econômica e a Análise de Investimento, que explicam o que falta. */
  besideInvestment?: boolean
}

export function ScenarioComparison({ results, battery, generation, investment, analysisMode, tariffEnabled, besideInvestment = false }: Props) {
  if (!results.scenarios) return null
  // Mesmo fluxo da análise de investimento (lib/finance.ts); o ganho da bateria entra com sinal.
  // O que cada cartão mostra sai de lib/finance-display.ts (item 13c), que os testes conferem.
  const view = comparisonScreen({ scenarios: results.scenarios, battery, generation, investment, analysisMode, tariffEnabled, besideInvestment })
  return <Card className="glass-card section-blue animate-fade-in-up">
    <CardHeader><CardTitle className="text-lg">Três cenários</CardTitle><CardDescription>Comparação anual de fatura e indicadores financeiros.</CardDescription></CardHeader>
    <CardContent className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-3">{view.cards.map((card) => <div key={card.key} className="rounded-xl border border-border bg-card p-4">
        <div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-semibold">{card.label}</h3>{card.best && <Badge>Melhor VPL</Badge>}</div>
        <dl className="flex flex-col gap-2 text-sm"><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Fatura mensal</dt><dd className="font-medium">{card.bill}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Economia mensal</dt><dd className="font-medium">{card.savings}</dd></div>
        {card.finance && <><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Investimento</dt><dd>{card.finance.investment}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Payback</dt><dd>{card.finance.payback}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">TIR</dt><dd>{card.finance.irr}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">VPL</dt><dd>{card.finance.npv}</dd></div></>}</dl>
      </div>)}</div>
      {view.note && <p className="text-sm text-muted-foreground">{view.note}</p>}
      {view.batteryIncrement && <p className="text-sm text-muted-foreground">{view.batteryIncrement}</p>}
    </CardContent>
  </Card>
}
