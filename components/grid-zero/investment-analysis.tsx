"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { BatteryConfig, EconomicResults, InvestmentConfig } from "@/lib/grid-zero-types"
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
}

function calculateNetPresentValueAtRate(cashFlows: number[], rate: number): number {
  return cashFlows.reduce((npv, flow, year) => npv + flow / Math.pow(1 + rate, year), 0)
}

function calculateIRR(cashFlows: number[], guess = 0.1, maxIterations = 100, tolerance = 0.0001): number | null {
  const hasPositiveFlow = cashFlows.some((flow) => flow > 0)
  const hasNegativeFlow = cashFlows.some((flow) => flow < 0)
  if (!hasPositiveFlow || !hasNegativeFlow) return null

  let rate = guess

  for (let iteration = 0; iteration < maxIterations; iteration++) {
    const npv = calculateNetPresentValueAtRate(cashFlows, rate)
    if (Math.abs(npv) < tolerance) return rate * 100

    const derivative = cashFlows.reduce((sum, flow, year) =>
      year === 0 ? sum : sum - year * flow / Math.pow(1 + rate, year + 1), 0)
    if (!Number.isFinite(derivative) || Math.abs(derivative) < Number.EPSILON) break

    const nextRate = rate - npv / derivative
    if (!Number.isFinite(nextRate) || nextRate <= -0.99 || nextRate >= 1) break
    rate = nextRate
  }

  let low = -0.99
  let high = 1
  let lowNpv = calculateNetPresentValueAtRate(cashFlows, low)
  const highNpv = calculateNetPresentValueAtRate(cashFlows, high)
  if (!Number.isFinite(lowNpv) || !Number.isFinite(highNpv) || lowNpv * highNpv > 0) return null
  if (Math.abs(lowNpv) < tolerance) return low * 100
  if (Math.abs(highNpv) < tolerance) return high * 100

  for (let iteration = 0; iteration < 200; iteration++) {
    const middle = (low + high) / 2
    const middleNpv = calculateNetPresentValueAtRate(cashFlows, middle)
    if (Math.abs(middleNpv) < tolerance) return middle * 100
    if (lowNpv * middleNpv <= 0) {
      high = middle
    } else {
      low = middle
      lowNpv = middleNpv
    }
  }

  return ((low + high) / 2) * 100
}

function findPaybackYear(cumulativeFlows: number[]): number | null {
  if (cumulativeFlows[0] >= 0) return 0

  for (let year = 1; year < cumulativeFlows.length; year++) {
    const previous = cumulativeFlows[year - 1]
    const current = cumulativeFlows[year]
    if (previous < 0 && current >= 0) {
      return year - 1 + (-previous / (current - previous))
    }
  }

  return null
}

function calculateNPV(cashFlows: number[], discountRate: number): number {
  return cashFlows.reduce((npv, flow, year) => npv + flow / Math.pow(1 + discountRate / 100, year), 0)
}

function formatCurrency(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
}

export function InvestmentAnalysis({ economic, battery, investment, onInvestmentChange }: InvestmentAnalysisProps) {
  const annualSavings = economic.annualSavings ?? 0
  const totalInvestment = investment.totalInvestment ?? 0
  const maintenanceCost = investment.annualMaintenanceCost ?? 0
  const interestRate = investment.annualInterestRate ?? 8
  const lifespan = Math.max(1, investment.systemLifespan ?? 25)
  const tariffInflation = investment.tariffInflation ?? 3
  const generalInflation = investment.generalInflation ?? 4
  const batteryReplacementInterval = Math.max(1, investment.batteryReplacementInterval ?? 12)
  const inverterReplacementYear = investment.inverterReplacementYear ?? 12
  const inverterReplacementCost = investment.inverterReplacementCost ?? totalInvestment * 0.1
  const batteryReplacementCost = battery.capacity * battery.costPerKwh * battery.quantity
  const batteryAnnualSavings = economic.annualBatterySavings ?? (economic.batterySolarSavings + economic.arbitrageNetSavings + economic.peakShavingSavings) * 12
  const moduleAnnualSavings = economic.annualSolarSavings ?? annualSavings - batteryAnnualSavings
  const scheduledBatteryReplacementYears = battery.enabled
    ? Array.from({ length: Math.floor(lifespan / batteryReplacementInterval) }, (_, index) => (index + 1) * batteryReplacementInterval)
    : []
  const actualBatteryReplacementYears = scheduledBatteryReplacementYears.filter((year) => lifespan - year >= 3)
  const skippedBatteryReplacementYears = scheduledBatteryReplacementYears.filter((year) => lifespan - year < 3)
  const lastSkippedBatteryReplacementYear = skippedBatteryReplacementYears[skippedBatteryReplacementYears.length - 1] ?? null
  const residualBatteryValue = lastSkippedBatteryReplacementYear === null
    ? 0
    : batteryReplacementCost * Math.max(0, lifespan - lastSkippedBatteryReplacementYear) / batteryReplacementInterval

  type CashFlowRow = {
    year: number
    savings: number
    maintenance: number
    replacements: number
    residual: number
    cashFlow: number
    cumulative: number
    discountedCumulative: number
  }

  const cashFlowRows: CashFlowRow[] = [{
    year: 0,
    savings: 0,
    maintenance: 0,
    replacements: 0,
    residual: 0,
    cashFlow: -totalInvestment,
    cumulative: -totalInvestment,
    discountedCumulative: -totalInvestment,
  }]
  const cashFlows = [-totalInvestment]
  const discountedCumulativeCashFlow = [-totalInvestment]

  for (let year = 1; year <= lifespan; year++) {
    const priorBatteryReplacementYears = actualBatteryReplacementYears.filter((replacementYear) => replacementYear < year)
    const lastBatteryReplacementYear = priorBatteryReplacementYears.length > 0
      ? priorBatteryReplacementYears[priorBatteryReplacementYears.length - 1]
      : 0
    const yearsSinceBatteryReplacement = year - lastBatteryReplacementYear - 1
    const moduleSavings = moduleAnnualSavings * Math.pow(1 - 0.005, year - 1)
    const batterySavingsForYear = batteryAnnualSavings * Math.pow(1 - 0.02, yearsSinceBatteryReplacement)
    const savings = (moduleSavings + batterySavingsForYear) * Math.pow(1 + tariffInflation / 100, year - 1)
    const maintenance = maintenanceCost * Math.pow(1 + generalInflation / 100, year - 1)
    const batteryReplacement = actualBatteryReplacementYears.includes(year) ? batteryReplacementCost : 0
    const inverterReplacement = inverterReplacementYear > 0 && year === inverterReplacementYear ? inverterReplacementCost : 0
    const replacements = batteryReplacement + inverterReplacement
    const residual = year === lifespan ? residualBatteryValue : 0
    const cashFlow = savings - maintenance - replacements + residual
    const cumulative = cashFlowRows[year - 1].cumulative + cashFlow
    const discountedCumulative = discountedCumulativeCashFlow[year - 1] + cashFlow / Math.pow(1 + interestRate / 100, year)

    cashFlows.push(cashFlow)
    discountedCumulativeCashFlow.push(discountedCumulative)
    cashFlowRows.push({ year, savings, maintenance, replacements, residual, cashFlow, cumulative, discountedCumulative })
  }

  const simplePayback = totalInvestment > 0 ? findPaybackYear(cashFlowRows.map((row) => row.cumulative)) : null
  const discountedPayback = totalInvestment > 0 ? findPaybackYear(discountedCumulativeCashFlow) : null
  const irr = calculateIRR(cashFlows)
  const npv = calculateNPV(cashFlows, interestRate)
  const totalSavings = cashFlows.slice(1).reduce((sum, flow) => sum + flow, 0)
  const roi = totalInvestment > 0 ? ((totalSavings - totalInvestment) / totalInvestment) * 100 : 0
  const profitabilityIndex = totalInvestment > 0 ? npv / totalInvestment : 0
  const chartData = cashFlowRows.map((row) => ({
    ano: row.year,
    'Fluxo Acumulado': Math.round(row.cumulative),
    'Fluxo Descontado': Math.round(row.discountedCumulative),
  }))
  
  return (
    <Card className="glass-card section-purple animate-fade-in-up">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-100 dark:bg-purple-900/30">
            <Calculator className="h-4 w-4 text-purple-600 dark:text-purple-400" />
          </div>
          Analise de Investimento
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          Calcule payback, TIR, VPL e ROI do seu sistema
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
            <Input id="interestRate" type="number" min={0} max={30} step={0.5} value={investment.annualInterestRate ?? 8} onChange={(event) => onInvestmentChange({ ...investment, annualInterestRate: Number.parseFloat(event.target.value) || 0 })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lifespan">Vida útil do sistema (anos)</Label>
            <Input id="lifespan" type="number" min={1} max={40} step={1} value={investment.systemLifespan ?? 25} onChange={(event) => onInvestmentChange({ ...investment, systemLifespan: Number.parseInt(event.target.value, 10) || 25 })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="batteryReplacementInterval">Intervalo de troca da bateria (anos)</Label>
            <Input id="batteryReplacementInterval" type="number" min={1} max={30} step={1} value={investment.batteryReplacementInterval ?? 12} onChange={(event) => onInvestmentChange({ ...investment, batteryReplacementInterval: Math.max(1, Number.parseInt(event.target.value, 10) || 12) })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="inflation">Reajuste da tarifa (% a.a.)</Label>
            <Input id="inflation" type="number" min={0} max={20} step={0.5} value={investment.tariffInflation ?? 3} onChange={(event) => onInvestmentChange({ ...investment, tariffInflation: Number.parseFloat(event.target.value) || 0 })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="generalInflation">Inflação geral IPCA (% a.a.)</Label>
            <Input id="generalInflation" type="number" min={0} max={30} step={0.5} value={investment.generalInflation ?? 4} onChange={(event) => onInvestmentChange({ ...investment, generalInflation: Number.parseFloat(event.target.value) || 0 })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="inverterReplacementYear">Ano da troca do inversor</Label>
            <Input id="inverterReplacementYear" type="number" min={0} max={40} step={1} value={investment.inverterReplacementYear ?? 12} onChange={(event) => onInvestmentChange({ ...investment, inverterReplacementYear: Number.parseInt(event.target.value, 10) || 0 })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="inverterReplacementCost">Custo da troca (R$)</Label>
            <Input id="inverterReplacementCost" type="number" min={0} step={1000} value={investment.inverterReplacementCost ?? totalInvestment * 0.1} onChange={(event) => onInvestmentChange({ ...investment, inverterReplacementCost: Number.parseFloat(event.target.value) || 0 })} />
          </div>
        </div>
        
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
              {roi > 0 ? roi.toFixed(0) : '-'}%
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Índice de lucratividade (VPL/investimento): {profitabilityIndex.toFixed(2)}x
            </p>
          </div>
        </div>
        
        {/* Cash Flow Chart */}
        {totalInvestment > 0 && (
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
                    {cashFlowRows.map((row) => (
                      <TableRow key={row.year}>
                        <TableCell>{row.year}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.savings)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.maintenance)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.replacements)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.residual)}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.cashFlow)}</TableCell>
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
              <span className="text-muted-foreground">Economia Anual: </span>
              <span className="font-medium text-foreground">R$ {annualSavings.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Economia Total: </span>
              <span className="font-medium text-foreground">R$ {totalSavings.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Investimento: </span>
              <span className="font-medium text-foreground">R$ {totalInvestment.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Viabilidade: </span>
              <span className={`font-bold ${npv >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                {npv >= 0 ? 'Viavel' : 'Inviavel'}
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
