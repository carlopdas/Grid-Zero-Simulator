"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { AnalysisMode, SimulationResults, TariffConfig, MONTH_NAMES } from "@/lib/grid-zero-types"
import { fmtBRL, fmtNum, fmtFixed } from "@/lib/format"
import { getFinalTariffRate } from "@/lib/simulation-engine"
import { 
  BarChart,
  ComposedChart,
  Line,
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  ResponsiveContainer, 
  Tooltip as RechartsTooltip, 
  Legend,
  Cell
} from "recharts"
import { TrendingUp, DollarSign, Calendar, AlertCircle, Info, Zap, Battery, Calculator, Sun, ArrowUpDown, ChevronDown, ChevronUp } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"

interface EconomicAnalysisProps {
  results: SimulationResults
  tariff: TariffConfig
  analysisMode: AnalysisMode
}

export function EconomicAnalysis({ results, tariff, analysisMode }: EconomicAnalysisProps) {
  const [showDetails, setShowDetails] = useState(false)
  
  if (!tariff.enabled) {
    return (
      <Card className="glass-card section-blue animate-fade-in-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-900/30">
              <TrendingUp className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            Análise Econômica
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <AlertCircle className="mb-4 h-12 w-12 text-muted-foreground" />
            <p className="text-lg font-medium text-foreground">
              Tarifa desligada
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              A tarifa está desligada, então o simulador não calcula fatura, economia nem retorno. Ligue a tarifa na aba Tarifas.
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  const economic = results.economic
  const peakFinalRate = getFinalTariffRate(tariff.peakRate, tariff)
  const offPeakFinalRate = getFinalTariffRate(tariff.offPeakRate, tariff)
  const minimumMonthlyBillCost = tariff.minimumMonthlyBillCost ?? 0
  const monthlySavingsCeiling = Math.max(0, economic.currentMonthlyBill - minimumMonthlyBillCost)
  const chosenScenario = results.scenarios?.[analysisMode === 'pv-bess' ? 'pvBess' : analysisMode === 'pv-only' ? 'pvOnly' : 'none']
  const currentBill = (results.scenarios?.none.annualBillAfter ?? economic.currentMonthlyBill * 12) / 12
  const newBill = (chosenScenario?.annualBillAfter ?? currentBill * 12) / 12
  
  const hasCompensation = (economic.compensationSavings || 0) > 0 || (economic.fioBCostMonthly || 0) > 0
  const compensationNet = (economic.compensationSavings || 0) - (economic.fioBCostMonthly || 0)
  // Component breakdown data for waterfall chart
  const componentData = [
    { 
      name: 'Solar Direto', 
      value: economic.solarDirectSavings || 0, 
      fill: 'var(--chart-solar)',
      percent: economic.monthlySavings > 0 ? ((economic.solarDirectSavings || 0) / economic.monthlySavings * 100) : 0
    },
    { 
      name: 'Bateria Solar', 
      value: economic.batterySolarSavings || 0, 
      fill: 'var(--chart-storage)',
      percent: economic.monthlySavings > 0 ? ((economic.batterySolarSavings || 0) / economic.monthlySavings * 100) : 0
    },
    { 
      name: 'Redução de demanda', 
      value: economic.peakShavingSavings || 0, 
      fill: 'var(--chart-grid-charge)',
      percent: economic.monthlySavings > 0 ? ((economic.peakShavingSavings || 0) / economic.monthlySavings * 100) : 0
    },
    { 
      name: 'Arbitragem', 
      value: economic.arbitrageNetSavings || 0, 
      fill: 'var(--chart-discharge)',
      percent: economic.monthlySavings > 0 ? ((economic.arbitrageNetSavings || 0) / economic.monthlySavings * 100) : 0
    },
    // Energia da rede que o gerador evitou: entra na fatura. O diesel não entra na fatura e fica fora da cascata.
    { 
      name: 'Gerador', 
      value: economic.generatorEnergySavings || 0, 
      fill: 'var(--generator)',
      percent: economic.monthlySavings > 0 ? ((economic.generatorEnergySavings || 0) / economic.monthlySavings * 100) : 0
    },
    // Com injeção (item 5): consumo abatido pelos créditos, já descontado o Fio B, que entra na fatura.
    { 
      name: 'Créditos', 
      value: compensationNet, 
      fill: 'var(--chart-export)',
      percent: economic.monthlySavings > 0 ? (compensationNet / economic.monthlySavings * 100) : 0
    },
  ].filter(d => d.value > 0)
  const waterfallData: { name: string; base: number; amount: number; fill: string }[] = [{ name: 'Atual', base: 0, amount: currentBill, fill: 'var(--chart-import)' }]
  let runningBill = currentBill
  componentData.forEach((part) => {
    const amount = Math.min(Math.max(0, part.value), Math.max(0, runningBill))
    runningBill -= amount
    waterfallData.push({ name: part.name, base: runningBill, amount, fill: part.fill })
  })
  waterfallData.push({ name: 'Nova', base: 0, amount: newBill, fill: 'var(--primary)' })

  const savingsData = results.months?.map((month) => ({ name: MONTH_NAMES[month.month].slice(0, 3), valor: month.savings, geracao: month.generationOriginal, fill: 'var(--primary)' })) ?? []

  return (
    <div className="space-y-6">
      <Badge variant="outline" className="w-fit">Modo: {analysisMode === 'pv-bess' ? 'FV + bateria' : analysisMode === 'pv-only' ? 'Somente FV' : 'Somente carga'}{analysisMode !== 'load-only' && (results.generatorEnergy || 0) > 0 ? ' + gerador' : ''}</Badge>
      {/* Main customer bill summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="glass-card section-blue animate-fade-in-up"><CardContent className="p-6 text-center"><p className="text-xs uppercase tracking-wide text-muted-foreground">Fatura atual</p><p className="kpi-value mt-2 text-3xl font-bold text-foreground">{fmtBRL(currentBill, true)}</p></CardContent></Card>
        <Card className="glass-card section-purple animate-fade-in-up-delay-1"><CardContent className="p-6 text-center"><p className="text-xs uppercase tracking-wide text-muted-foreground">Fatura nova</p><p className="kpi-value mt-2 text-3xl font-bold text-foreground">{fmtBRL(newBill, true)}</p></CardContent></Card>
        <Card className="glass-card section-green animate-fade-in-up-delay-2"><CardContent className="p-6 text-center"><p className="text-xs uppercase tracking-wide text-muted-foreground">Economia</p><p className="kpi-value mt-2 text-3xl font-bold text-foreground">{fmtBRL(economic.monthlySavings, true)}</p><p className="mt-1 text-sm text-muted-foreground">{fmtNum(currentBill > 0 ? economic.monthlySavings / currentBill * 100 : 0)}% · {fmtBRL(economic.dailySavings, true)}/dia · {fmtBRL(economic.annualSavings, true)}/ano</p>{(economic.generatorFuelCostMonthly ?? 0) > 0 && <p className="mt-1 text-xs text-muted-foreground">Já desconta o diesel do gerador: {fmtBRL(economic.generatorFuelCostMonthly, true)}/mês</p>}</CardContent></Card>
      </div>

      {/* Cap Warning/Info */}
      {economic.currentMonthlyBill > 0 && (
        <Card className={`animate-fade-in-up ${economic.savingsCapApplied ? 'border-2 border-amber-400 dark:border-amber-600' : 'border border-green-200 dark:border-green-800'}`}>
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${economic.savingsCapApplied ? 'bg-amber-100 dark:bg-amber-900/30' : 'bg-green-100 dark:bg-green-900/30'}`}>
                {economic.savingsCapApplied ? (
                  <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                ) : (
                  <Info className="h-5 w-5 text-green-600 dark:text-green-400" />
                )}
              </div>
              <div className="flex-1">
                <p className={`font-semibold ${economic.savingsCapApplied ? 'text-amber-700 dark:text-amber-400' : 'text-green-700 dark:text-green-400'}`}>
                  {economic.savingsCapApplied 
                    ? 'Teto de economia aplicado (fatura menos custo fixo mínimo)' 
                    : 'Economia dentro do limite realista'}
                </p>
                <div className="mt-2 grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
                  <div>
                    <span className="text-muted-foreground">Fatura informada:</span>
                    <p className="font-semibold text-foreground">R$ {economic.currentMonthlyBill.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Teto (fatura − custo fixo):</span>
                    <p className="font-semibold text-foreground">R$ {monthlySavingsCeiling.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Economia bruta:</span>
                    <p className={`font-semibold ${economic.savingsCapApplied ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'}`}>
                      R$ {(economic.grossMonthlySavings || economic.monthlySavings).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">% da fatura:</span>
                    <p className={`font-semibold ${(economic.savingsCapPercent || 0) > 90 ? 'text-amber-600 dark:text-amber-400' : 'text-green-600 dark:text-green-400'}`}>
                      {fmtFixed((economic.savingsCapPercent || (economic.monthlySavings / economic.currentMonthlyBill * 100)), 1)}%
                    </p>
                  </div>
                </div>
                {economic.savingsCapApplied && (
                  <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                    A economia bruta foi limitada à fatura informada menos o custo fixo mínimo informado. A parte cortada volta para a fatura nova, como ajuste da trava: a fatura sem o sistema (cartão Fatura atual) menos a fatura nova dá a economia na fatura.
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Demand Reduction Info */}
      {(economic.demandReductionKw || 0) > 0 && (
        <Card className="glass-card section-purple animate-fade-in-up">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 dark:bg-purple-900/30">
                  <Zap className="h-5 w-5 text-purple-600 dark:text-purple-400" />
                </div>
                <div>
                  <p className="font-semibold text-foreground">Redução de demanda</p>
                  <p className="text-xs text-muted-foreground">Demanda máxima reduzida de {fmtFixed((economic.originalPeakDemandKw || 0), 1)} kW para {fmtFixed((economic.reducedPeakDemandKw || 0), 1)} kW</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold text-purple-600 dark:text-purple-400">
                  -{fmtFixed((economic.demandReductionKw || 0), 1)} kW
                </p>
                <p className="text-xs text-muted-foreground">
                  x R$ {fmtFixed((tariff.demandRate || 0), 2)}/kW = R$ {fmtFixed((economic.peakShavingSavings || 0), 2)}/mês
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Economy by Component */}
      <Card className="glass-card border-0 animate-fade-in-up">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Calculator className="h-5 w-5 text-muted-foreground" />
            Economia por Componente
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            Detalhamento das fontes de economia mensal
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="h-72" role="img" aria-label="Cascata da fatura atual até a fatura nova, detalhada por fonte de economia">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={waterfallData} margin={{ top: 16, right: 12, left: 12, bottom: 8 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border/30" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-18} textAnchor="end" height={56} />
                  <YAxis tickFormatter={(value: number) => fmtBRL(value)} tick={{ fontSize: 10 }} />
                  <RechartsTooltip formatter={(value: number) => [fmtBRL(value, true), 'Valor']} contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)', borderRadius: '8px', color: 'var(--card-foreground)' }} />
                  <Bar dataKey="base" stackId="waterfall" fill="transparent" stroke="transparent" />
                  <Bar dataKey="amount" stackId="waterfall" name="R$" radius={[4, 4, 0, 0]}>{waterfallData.map((entry) => <Cell key={entry.name} fill={entry.fill} />)}</Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Component Table */}
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 rounded-lg bg-green-50 dark:bg-green-900/20">
                <div className="flex items-center gap-2">
                  <Sun className="h-4 w-4 text-green-600 dark:text-green-400" />
                  <span className="text-sm font-medium text-foreground">Solar Direto</span>
                </div>
                <div className="text-right">
                  <p className="font-bold text-foreground">R$ {fmtFixed((economic.solarDirectSavings || 0), 2)}</p>
                  <p className="text-xs text-muted-foreground">{fmtFixed((economic.dailySolarDirectKwh || 0), 0)} kWh/dia</p>
                </div>
              </div>
              
              <div className="flex items-center justify-between p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20">
                <div className="flex items-center gap-2">
                  <Battery className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span className="text-sm font-medium text-foreground">Bateria (Solar)</span>
                </div>
                <div className="text-right">
                  <p className="font-bold text-foreground">R$ {fmtFixed((economic.batterySolarSavings || 0), 2)}</p>
                  <p className="text-xs text-muted-foreground">{fmtFixed((economic.dailyBatterySolarKwh || 0), 0)} kWh/dia</p>
                </div>
              </div>
              
              <div className="flex items-center justify-between p-3 rounded-lg bg-purple-50 dark:bg-purple-900/20">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                  <span className="text-sm font-medium text-foreground">Redução de demanda</span>
                </div>
                <div className="text-right">
                  <p className="font-bold text-foreground">R$ {fmtFixed((economic.peakShavingSavings || 0), 2)}</p>
                  <p className="text-xs text-muted-foreground">Demanda faturada e ultrapassagem</p>
                </div>
              </div>
              
              <div className="flex items-center justify-between p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20">
                <div className="flex items-center gap-2">
                  <ArrowUpDown className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <span className="text-sm font-medium text-foreground">Arbitragem</span>
                </div>
                <div className="text-right">
                  <p className="font-bold text-foreground">R$ {fmtFixed((economic.arbitrageNetSavings || 0), 2)}</p>
                  <p className="text-xs text-muted-foreground">{fmtFixed((economic.dailyArbitrageDischargeKwh || 0), 0)} kWh/dia</p>
                </div>
              </div>

              {((economic.generatorFuelCostMonthly || 0) > 0 || (economic.generatorEnergySavings || 0) > 0) && (
                <div className="flex items-center justify-between p-3 rounded-lg bg-red-50 dark:bg-red-900/20">
                  <div className="flex items-center gap-2">
                    <Zap className="h-4 w-4 text-red-600 dark:text-red-400" />
                    <span className="text-sm font-medium text-foreground">Gerador</span>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-foreground">R$ {fmtFixed(((economic.generatorEnergySavings || 0) - (economic.generatorFuelCostMonthly || 0)), 2)}</p>
                    <p className="text-xs text-muted-foreground">Energia evitada R$ {fmtFixed((economic.generatorEnergySavings || 0), 2)} − diesel R$ {fmtFixed((economic.generatorFuelCostMonthly || 0), 2)}</p>
                  </div>
                </div>
              )}
              
              {hasCompensation && (
                <div className="flex items-center justify-between p-3 rounded-lg bg-sky-50 dark:bg-sky-900/20">
                  <div className="flex items-center gap-2">
                    <Zap className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    <span className="text-sm font-medium text-foreground">Créditos da injeção</span>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-foreground">R$ {fmtFixed(compensationNet, 2)}</p>
                    <p className="text-xs text-muted-foreground">Consumo abatido R$ {fmtFixed((economic.compensationSavings || 0), 2)} − Fio B R$ {fmtFixed((economic.fioBCostMonthly || 0), 2)}</p>
                  </div>
                </div>
              )}
              
              <div className="flex items-center justify-between p-3 rounded-lg bg-gradient-to-r from-green-100 to-blue-100 dark:from-green-900/30 dark:to-blue-900/30 border-2 border-green-200 dark:border-green-800">
                <span className="text-sm font-bold text-foreground">TOTAL MENSAL</span>
                <p className="text-xl font-bold text-green-600 dark:text-green-400">R$ {fmtFixed(economic.monthlySavings, 2)}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Arbitrage Details Card */}
      {(economic.arbitrageNetSavings || 0) !== 0 && (
        <Card className="glass-card section-amber animate-fade-in-up">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/30">
                <ArrowUpDown className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </div>
              Detalhamento da Arbitragem de Tarifa
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              Compra na tarifa fora ponta, consumo na tarifa ponta
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-3 p-4 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/50">
                <p className="text-sm font-semibold text-red-700 dark:text-red-400">Custo da Compra (Fora Ponta)</p>
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Energia comprada:</span>
                    <span className="font-medium text-foreground">{fmtFixed(((economic.dailyArbitrageChargeKwh || 0) * (365 / 12)), 0)} kWh/mês</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Tarifa fora ponta:</span>
                    <span className="font-medium text-foreground">R$ {fmtFixed(offPeakFinalRate, 2)}/kWh</span>
                  </div>
                  <div className="flex justify-between border-t border-red-200 dark:border-red-800 pt-1 mt-2">
                    <span className="font-semibold text-foreground">Custo total:</span>
                    <span className="font-bold text-red-600 dark:text-red-400">R$ {fmtFixed((economic.arbitrageCost || 0), 2)}/mês</span>
                  </div>
                </div>
              </div>
              
              <div className="space-y-3 p-4 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-900/50">
                <p className="text-sm font-semibold text-green-700 dark:text-green-400">Benefício da Descarga (Ponta)</p>
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Energia descarregada:</span>
                    <span className="font-medium text-foreground">{fmtFixed(((economic.dailyArbitrageDischargeKwh || 0) * (365 / 12)), 0)} kWh/mês</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Tarifa ponta:</span>
                    <span className="font-medium text-foreground">R$ {fmtFixed(peakFinalRate, 2)}/kWh</span>
                  </div>
                  <div className="flex justify-between border-t border-green-200 dark:border-green-800 pt-1 mt-2">
                    <span className="font-semibold text-foreground">Benefício total:</span>
                    <span className="font-bold text-green-600 dark:text-green-400">R$ {fmtFixed((economic.arbitrageBenefit || 0), 2)}/mês</span>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="p-4 rounded-lg bg-gradient-to-r from-amber-100 to-green-100 dark:from-amber-900/30 dark:to-green-900/30">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-foreground">Lucro Líquido da Arbitragem</p>
                  <p className="text-xs text-muted-foreground">Benefício - Custo = Lucro</p>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-bold text-green-600 dark:text-green-400">
                    R$ {fmtFixed((economic.arbitrageNetSavings || 0), 2)}/mês
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {fmtFixed(((economic.arbitrageBenefit || 0) / (economic.arbitrageCost || 1) * 100 - 100), 0)}% de retorno sobre custo
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Formula Expandable */}
      <Collapsible open={showDetails} onOpenChange={setShowDetails}>
        <Card className="glass-card border-0 animate-fade-in-up">
          <CardHeader className="pb-4">
            <CollapsibleTrigger asChild>
              <Button variant="ghost" className="w-full justify-between p-0 h-auto hover:bg-transparent">
                <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
                  <Calculator className="h-5 w-5 text-muted-foreground" />
                  Ver Detalhamento do Cálculo
                </CardTitle>
                {showDetails ? (
                  <ChevronUp className="h-5 w-5 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-5 w-5 text-muted-foreground" />
                )}
              </Button>
            </CollapsibleTrigger>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="space-y-4 pt-0">
              <div className="rounded-xl bg-secondary p-4 font-mono text-sm">
                <p className="text-foreground leading-relaxed">
                  <span className="font-bold text-amber-600 dark:text-amber-400">Economia Mensal</span> = 
                  <span className="text-green-600 dark:text-green-400"> Eco_Solar_Direto</span> +
                  <span className="text-blue-600 dark:text-blue-400"> Eco_Bateria_Solar</span> +
                  <span className="text-purple-600 dark:text-purple-400"> Eco_Redução_Demanda</span> +
                  <span className="text-amber-600 dark:text-amber-400"> Eco_Arbitragem</span>
                </p>
              </div>
              
              <div className="space-y-2 text-sm rounded-lg bg-secondary/50 p-4">
                <p className="font-semibold text-foreground mb-3">Cálculo com valores atuais:</p>
                
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-green-600 dark:text-green-400">Eco_Solar_Direto</span>
                  <span className="text-foreground">
                    ({fmtFixed(economic.solarDirectPeakKwh, 1)} kWh ponta × R${fmtFixed(peakFinalRate, 2)} + {fmtFixed(economic.solarDirectOffPeakKwh, 1)} kWh fora ponta × R${fmtFixed(offPeakFinalRate, 2)}) × 365/12 = 
                    <strong> R$ {fmtFixed((economic.solarDirectSavings || 0), 2)}</strong>
                  </span>
                </div>
                
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-blue-600 dark:text-blue-400">Eco_Bateria_Solar</span>
                  <span className="text-foreground">
                    ({fmtFixed(economic.batterySolarPeakKwh, 1)} kWh ponta × R${fmtFixed(peakFinalRate, 2)} + {fmtFixed(economic.batterySolarOffPeakKwh, 1)} kWh fora ponta × R${fmtFixed(offPeakFinalRate, 2)}) × 365/12 = 
                    <strong> R$ {fmtFixed((economic.batterySolarSavings || 0), 2)}</strong>
                  </span>
                </div>
                
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-purple-600 dark:text-purple-400">Eco_Redução_Demanda</span>
                  <span className="text-foreground">
                    <strong>R$ {fmtFixed((economic.peakShavingSavings || 0), 2)}</strong>
                  </span>
                </div>
                
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-amber-600 dark:text-amber-400">Eco_Arbitragem</span>
                  <span className="text-foreground">
                    R$ {fmtFixed((economic.arbitrageBenefit || 0), 2)} - R$ {fmtFixed((economic.arbitrageCost || 0), 2)} = 
                    <strong> R$ {fmtFixed((economic.arbitrageNetSavings || 0), 2)}</strong>
                  </span>
                </div>

                {((economic.generatorFuelCostMonthly || 0) > 0 || (economic.generatorEnergySavings || 0) > 0) && (
                  <div className="flex justify-between py-1 border-b border-border/50">
                    <span className="text-red-600 dark:text-red-400">Eco_Gerador</span>
                    <span className="text-foreground">
                      R$ {fmtFixed((economic.generatorEnergySavings || 0), 2)} - R$ {fmtFixed((economic.generatorFuelCostMonthly || 0), 2)} (diesel) = 
                      <strong> R$ {fmtFixed(((economic.generatorEnergySavings || 0) - (economic.generatorFuelCostMonthly || 0)), 2)}</strong>
                    </span>
                  </div>
                )}
                
                {hasCompensation && (
                  <div className="flex justify-between py-1 border-b border-border/50">
                    <span className="text-sky-600 dark:text-sky-400">Eco_Créditos</span>
                    <span className="text-foreground">
                      R$ {fmtFixed((economic.compensationSavings || 0), 2)} - R$ {fmtFixed((economic.fioBCostMonthly || 0), 2)} (Fio B) = 
                      <strong> R$ {fmtFixed(compensationNet, 2)}</strong>
                    </span>
                  </div>
                )}
                
                <div className="flex justify-between py-2 mt-2 rounded bg-gradient-to-r from-green-100 to-blue-100 dark:from-green-900/30 dark:to-blue-900/30 px-2">
                  <span className="font-bold text-foreground">TOTAL</span>
                  <span className="font-bold text-green-600 dark:text-green-400">
                    R$ {fmtFixed(economic.monthlySavings, 2)}/mês
                  </span>
                </div>
              </div>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Savings Chart */}
      <Card className="glass-card border-0 animate-fade-in-up">
        <CardHeader className="pb-4"><CardTitle className="text-lg text-foreground">Economia mês a mês</CardTitle><CardDescription className="text-muted-foreground">Economia faturária mensal e geração FV no mesmo calendário anual.</CardDescription></CardHeader>
        <CardContent><div className="h-72 w-full" role="img" aria-label="Economia mensal em barras e geração fotovoltaica mensal em linha">
          <ResponsiveContainer width="100%" height="100%"><ComposedChart data={savingsData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border/30" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis yAxisId="savings" tickFormatter={(value) => fmtBRL(value)} tick={{ fontSize: 10 }} /><YAxis yAxisId="generation" orientation="right" tickFormatter={(value) => fmtNum(value)} unit=" kWh" tick={{ fontSize: 10 }} />
            <RechartsTooltip contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)', borderRadius: '8px', color: 'var(--card-foreground)' }} formatter={(value: number, name: string) => [name.includes('geração') ? `${fmtNum(value)} kWh` : fmtBRL(value, true), name]} /><Legend />
            <Bar yAxisId="savings" dataKey="valor" name="Economia (R$)" fill="var(--primary)" radius={[4, 4, 0, 0]} />
            <Line yAxisId="generation" type="monotone" dataKey="geracao" name="Geração FV (kWh)" stroke="var(--chart-solar)" strokeWidth={2} dot={false} />
          </ComposedChart></ResponsiveContainer>
        </div></CardContent>
      </Card>
    </div>
  )
}
