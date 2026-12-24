"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { BatteryConfig, EconomicResults, InvestmentConfig, GenerationData, AnalysisMode, ScenarioResult } from "@/lib/grid-zero-types"
import { buildScenarioFinance, FINANCE_DEFAULTS, financeForMode, resolveInvestment } from "@/lib/finance"
import { fmtNum } from "@/lib/format"
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  ResponsiveContainer, 
  Tooltip, 
  ReferenceLine,
  Area,
  ComposedChart
} from "recharts"
import { Calculator, TrendingUp, DollarSign, Clock, Target, Percent, ChevronDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

interface InvestmentAnalysisProps {
  economic: EconomicResults
  battery: BatteryConfig
  investment: InvestmentConfig
  onInvestmentChange: (investment: InvestmentConfig) => void
  generation: GenerationData
  analysisMode: AnalysisMode
  scenarios?: { pvOnly: ScenarioResult; pvBess: ScenarioResult }
}

function formatCurrency(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
}

const SCENARIO_NAME: Record<AnalysisMode, string> = { 'load-only': 'Sem sistema (sem economia)', 'pv-only': 'Só FV', 'pv-bess': 'FV + bateria' }

export function InvestmentAnalysis({ economic, battery, investment, onInvestmentChange, generation, analysisMode, scenarios }: InvestmentAnalysisProps) {
  // Um fluxo só (lib/finance.ts): os indicadores, o gráfico e a tabela leem a mesma série que a comparação de cenários.
  const annualSavings = economic.annualSavings ?? 0
  const resolved = resolveInvestment(investment)
  const financeInput = {
    scenarios: scenarios ?? { pvOnly: { label: '', annualSavings: 0, monthlySavings: 0, annualBillBefore: 0, annualBillAfter: 0 }, pvBess: { label: '', annualSavings: 0, monthlySavings: 0, annualBillBefore: 0, annualBillAfter: 0 } },
    battery, generation, investment,
  }
  const finance = financeForMode(analysisMode, buildScenarioFinance(financeInput), financeInput)
  const scenarioName = analysisMode === 'pv-bess' && !battery.enabled ? 'Só FV (bateria desligada)' : SCENARIO_NAME[analysisMode]
  const simplePayback = finance.paybackYear
  const discountedPayback = finance.discountedPaybackYear
  const irr = finance.irr === null ? null : finance.irr * 100
  const npv = finance.npv
  const roi = finance.roi
  const profitabilityIndex = finance.profitabilityIndex
  const chartData = finance.rows.map((row) => ({
    ano: row.year,
    'Fluxo Acumulado': Math.round(row.cumulative),
    'Fluxo Descontado': Math.round(row.discountedCumulative),
  }))
  const lifeText = finance.batteryLifeYears === null ? null
    : `Bateria: vida de ${fmtNum(finance.batteryLifeYears, 1)} anos (${finance.batteryLifeLimitedBy === 'cycles' ? 'pelos ciclos garantidos' : finance.batteryLifeLimitedBy === 'fixed' ? 'intervalo fixo' : 'pela vida máxima'}, ${fmtNum(finance.annualBatteryCycles, 0)} ciclos/ano)`
      + (finance.batteryReplacementYears.length ? `, troca nos anos ${finance.batteryReplacementYears.join(', ')}` : ', sem troca no período')
      + `; valor residual no ano ${resolved.systemLifespan}: ${formatCurrency(finance.residualValue)}. Trocas corrigidas pela inflação geral; residual sobre o preço pago pelo banco em serviço.`
  const replacementLabel = battery.replacementMode === 'fixed' ? 'Intervalo de troca da bateria (anos)' : 'Vida máxima da bateria (anos)'
  
  return (
    <Card className="glass-card section-purple animate-fade-in-up">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-100 dark:bg-purple-900/30">
            <Calculator className="h-4 w-4 text-purple-600 dark:text-purple-400" />
          </div>
          Análise de Investimento
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          Calcule payback, TIR, VPL e ROI do seu sistema. Cenário: {scenarioName}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Input Fields */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
          <div className="space-y-2">
            <Label htmlFor="totalInvestment">Investimento Total (R$)</Label>
            <Input id="totalInvestment" type="number" min={0} step={1000} value={investment.totalInvestment ?? ''} onChange={(event) => onInvestmentChange({ ...investment, totalInvestment: Number.parseFloat(event.target.value) || 0 })} placeholder="500000" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="maintenanceCost">Manutenção anual (R$)</Label>
            <Input id="maintenanceCost" type="number" min={0} step={100} value={investment.annualMaintenanceCost ?? ''} onChange={(event) => onInvestmentChange({ ...investment, annualMaintenanceCost: Number.parseFloat(event.target.value) || 0 })} placeholder="5000" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="interestRate">Juros (% a.a.)</Label>
            <Input id="interestRate" type="number" min={0} max={30} step={0.5} value={investment.annualInterestRate ?? FINANCE_DEFAULTS.annualInterestRate} onChange={(event) => onInvestmentChange({ ...investment, annualInterestRate: Number.parseFloat(event.target.value) || 0 })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lifespan">Vida útil do sistema (anos)</Label>
            <Input id="lifespan" type="number" min={1} max={40} step={1} value={investment.systemLifespan ?? FINANCE_DEFAULTS.systemLifespan} onChange={(event) => onInvestmentChange({ ...investment, systemLifespan: Number.parseInt(event.target.value, 10) || FINANCE_DEFAULTS.systemLifespan })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="batteryReplacementInterval">{replacementLabel}</Label>
            <Input id="batteryReplacementInterval" type="number" min={1} max={30} step={1} value={investment.batteryReplacementInterval ?? FINANCE_DEFAULTS.batteryReplacementInterval} onChange={(event) => onInvestmentChange({ ...investment, batteryReplacementInterval: Math.max(1, Number.parseInt(event.target.value, 10) || FINANCE_DEFAULTS.batteryReplacementInterval) })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="inflation">Reajuste da tarifa (% a.a.)</Label>
            <Input id="inflation" type="number" min={0} max={20} step={0.5} value={investment.tariffInflation ?? FINANCE_DEFAULTS.tariffInflation} onChange={(event) => onInvestmentChange({ ...investment, tariffInflation: Number.parseFloat(event.target.value) || 0 })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="generalInflation">Inflação geral IPCA (% a.a.)</Label>
            <Input id="generalInflation" type="number" min={0} max={30} step={0.5} value={investment.generalInflation ?? FINANCE_DEFAULTS.generalInflation} onChange={(event) => onInvestmentChange({ ...investment, generalInflation: Number.parseFloat(event.target.value) || 0 })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="inverterReplacementYear">Ano da troca do inversor</Label>
            <Input id="inverterReplacementYear" type="number" min={0} max={40} step={1} value={investment.inverterReplacementYear ?? FINANCE_DEFAULTS.inverterReplacementYear} onChange={(event) => onInvestmentChange({ ...investment, inverterReplacementYear: Number.parseInt(event.target.value, 10) || 0 })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="inverterReplacementCost">Custo da troca (R$)</Label>
            <Input id="inverterReplacementCost" type="number" min={0} step={1000} value={investment.inverterReplacementCost ?? resolved.inverterReplacementCost} onChange={(event) => onInvestmentChange({ ...investment, inverterReplacementCost: Number.parseFloat(event.target.value) || 0 })} />
          </div>
        </div>
        {lifeText && <p className="text-xs text-muted-foreground">{lifeText}</p>}

        {/* Results Cards */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 p-4 text-center">
            <Clock className="mx-auto mb-1 h-5 w-5 text-amber-600 dark:text-amber-400" />
            <p className="text-xs text-muted-foreground">Payback Simples</p>
            <p className="text-xl font-bold text-amber-600 dark:text-amber-400">
              {simplePayback === null ? 'Não se paga' : `${simplePayback.toFixed(1)} anos`}
            </p>
          </div>
          
          <div className="rounded-xl bg-blue-50 dark:bg-blue-900/20 p-4 text-center">
            <Target className="mx-auto mb-1 h-5 w-5 text-blue-600 dark:text-blue-400" />
            <p className="text-xs text-muted-foreground">Payback Descontado</p>
            <p className="text-xl font-bold text-blue-600 dark:text-blue-400">
              {discountedPayback === null ? 'Não se paga' : `${discountedPayback.toFixed(1)} anos`}
            </p>
          </div>
          
          <div className="rounded-xl bg-green-50 dark:bg-green-900/20 p-4 text-center">
            <Percent className="mx-auto mb-1 h-5 w-5 text-green-600 dark:text-green-400" />
            <p className="text-xs text-muted-foreground">TIR</p>
            <p className="text-xl font-bold text-green-600 dark:text-green-400">
              {irr !== null ? `${irr.toFixed(1)}%` : '-'}
            </p>
          </div>
          
          <div className="rounded-xl bg-purple-50 dark:bg-purple-900/20 p-4 text-center">
            <DollarSign className="mx-auto mb-1 h-5 w-5 text-purple-600 dark:text-purple-400" />
            <p className="text-xs text-muted-foreground">VPL</p>
            <p className={`text-xl font-bold ${npv >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
              R$ {npv >= 0 ? '' : '-'}{Math.abs(npv / 1000).toFixed(0)}k
            </p>
          </div>
          
          <div className="rounded-xl bg-teal-50 dark:bg-teal-900/20 p-4 text-center">
            <TrendingUp className="mx-auto mb-1 h-5 w-5 text-teal-600 dark:text-teal-400" />
            <p className="text-xs text-muted-foreground">ROI</p>
            <p className="text-xl font-bold text-teal-600 dark:text-teal-400">
              {roi === null ? '-' : `${roi.toFixed(0)}%`}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Índice de lucratividade (VPL/investimento): {profitabilityIndex === null ? '-' : `${profitabilityIndex.toFixed(2)}x`}
            </p>
          </div>
        </div>
        
        {/* Cash Flow Chart */}
        {finance.investment > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-foreground">Fluxo de Caixa Acumulado</h4>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 30, left: 10, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border/30" />
                  <XAxis 
                    dataKey="ano" 
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    label={{ value: 'Anos', position: 'insideBottom', offset: -5 }}
                  />
                  <YAxis 
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(value) => `R$${(value / 1000).toFixed(0)}k`}
                  />
                  <Tooltip 
                    contentStyle={{
                      backgroundColor: 'var(--card)',
                      border: '1px solid var(--border)',
                      borderRadius: '8px',
                      color: 'var(--card-foreground)'
                    }}
                    formatter={(value: number) => [`R$ ${value.toLocaleString('pt-BR')}`, '']}
                    labelFormatter={(label) => `Ano ${label}`}
                  />
                  <ReferenceLine y={0} stroke="#888" strokeDasharray="3 3" />
                  <Area
                    type="monotone"
                    dataKey="Fluxo Acumulado"
                    fill="#22c55e"
                    fillOpacity={0.2}
                    stroke="#22c55e"
                    strokeWidth={2}
                  />
                  <Line
                    type="monotone"
                    dataKey="Fluxo Descontado"
                    stroke="#8b5cf6"
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <div className="flex justify-center gap-6 text-xs">
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded bg-green-500" />
                <span className="text-muted-foreground">Fluxo Acumulado</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-0.5 w-6 border-t-2 border-dashed border-purple-500" />
                <span className="text-muted-foreground">Fluxo Descontado (VPL)</span>
              </div>
            </div>
          </div>
        )}
        
        <Collapsible defaultOpen={false}>
          <div className="rounded-xl border border-border bg-card p-3">
            <CollapsibleTrigger asChild>
              <Button variant="ghost" className="flex w-full items-center justify-between px-2 text-left">
                <span className="font-semibold text-foreground">Fluxo de caixa ano a ano</span>
                <ChevronDown data-icon="inline-end" aria-hidden="true" />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="mt-3 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ano</TableHead>
                      <TableHead className="text-right">Economia</TableHead>
                      <TableHead className="text-right">O&amp;M</TableHead>
                      <TableHead className="text-right">Trocas</TableHead>
                      <TableHead className="text-right">Valor residual</TableHead>
                      <TableHead className="text-right">Fluxo</TableHead>
                      <TableHead className="text-right">Acumulado</TableHead>
                      <TableHead className="text-right">Acumulado descontado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {finance.rows.map((row) => (
                      <TableRow key={row.year}>
                        <TableCell>{row.year}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.savings)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.maintenance)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.replacements)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.residual)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.flow)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.cumulative)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.discountedCumulative)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CollapsibleContent>
          </div>
        </Collapsible>

        {/* Summary */}
        <div className="rounded-xl bg-secondary p-4">
          <p className="mb-2 text-sm font-semibold text-foreground">Resumo do Investimento</p>
          <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
            <div>
              <span className="text-muted-foreground">Economia do ano simulado: </span>
              <span className="font-medium text-foreground">R$ {annualSavings.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Economia Total: </span>
              <span className="font-medium text-foreground">R$ {finance.totalSavings.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Investimento: </span>
              <span className="font-medium text-foreground">R$ {finance.investment.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Viabilidade: </span>
              <span className={`font-bold ${npv >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                {npv >= 0 ? 'Viável' : 'Inviável'}
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
