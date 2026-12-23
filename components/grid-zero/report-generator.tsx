"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { 
  SimulationResults, 
  ConsumptionProfile, 
  GenerationData, 
  BatteryConfig, 
  TariffConfig,
  AnalysisMode 
} from "@/lib/grid-zero-types"
import { buildInsights } from "@/lib/insights"
import { FileText, Download, Printer, CheckCircle2 } from "lucide-react"

interface ReportGeneratorProps {
  results: SimulationResults
  consumption: ConsumptionProfile
  generation: GenerationData
  battery: BatteryConfig
  tariff: TariffConfig
  analysisMode: AnalysisMode
  projectName?: string
}

export function ReportGenerator({ 
  results, 
  consumption, 
  generation, 
  battery, 
  tariff,
  analysisMode,
  projectName = '',
}: ReportGeneratorProps) {
  const handlePrint = () => {
    window.print()
  }

  const handleExport = () => {
    const reportData = {
      dataEmissao: new Date().toLocaleDateString('pt-BR'),
      nomeDoProjeto: projectName,
      modoAnalise: analysisMode,
      consumo: {
        perfil: consumption.type,
        diario: consumption.dailyConsumption,
        mensal: consumption.monthlyConsumption,
        anual: consumption.annualConsumption
      },
      geracao: {
        potenciaInstalada: generation.installedPower,
        performanceRatio: generation.performanceRatio,
        irradianciaMedia: generation.irradiance.annualAverage,
        geracaoDiaria: generation.hourlyGeneration.reduce((a, b) => a + b, 0)
      },
      bateria: battery.enabled ? {
        capacidade: battery.capacity,
        quantidade: battery.quantity,
        capacidadeTotal: battery.capacity * battery.quantity,
        eficiencia: battery.efficiency,
        dod: battery.dod
      } : null,
      resultados: {
        energiaGerada: results.totalGenerated,
        energiaConsumida: results.totalConsumed,
        autoconsumo: results.selfConsumptionPercent,
        energiaCurtailed: results.curtailedEnergy,
        operacaoRede: results.gridMode === 'net-metering' ? 'com injeção' : 'Grid Zero',
        energiaInjetada: results.gridExport,
        energiaCompensada: results.compensatedEnergy ?? 0,
        fioBAnual: results.fioBCost ?? 0,
        corteInversor: results.clippingLoss,
        independenciaEnergetica: results.energyIndependence,
        energiaArmazenada: results.storedEnergy,
        energiaDescarregada: results.dischargedEnergy
      },
      economico: tariff.enabled ? {
        economiaMensal: results.economic.monthlySavings,
        economiaAnual: results.economic.annualSavings,
        peakShaving: results.economic.peakShavingSavings,
        dieselMensal: results.economic.generatorFuelCostMonthly ?? 0,
        dieselLitrosAno: results.generatorFuelLiters ?? 0
      } : null,
      dimensionamento: results.sizing
    }

    const blob = new Blob([JSON.stringify(reportData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `relatorio-bess-${new Date().toISOString().split('T')[0]}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const analysisModeLabels = {
    'load-only': 'Apenas Carga',
    'pv-only': 'Somente Fotovoltaico',
    'pv-bess': 'Fotovoltaico + BESS'
  }

  const optimizationWarnings = (results.warnings ?? []).filter((warning) => warning.id !== 'bill-divergence')
  const insights = buildInsights(results, tariff, battery, battery.enabled && analysisMode === 'pv-bess')

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card className="glass-card border-0 animate-fade-in-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-foreground">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#3b82f6]/20 to-[#8b5cf6]/20">
              <FileText className="h-4 w-4 text-blue-400" />
            </div>
            Relatório Técnico
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            Resumo completo da simulação BESS
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-3">
          <Button onClick={handlePrint} variant="outline" className="rounded-xl print:hidden">
            <Printer className="mr-2 h-4 w-4" />
            Imprimir / Exportar relatório final em PDF
          </Button>
          <Button onClick={handleExport} className="btn-gradient rounded-xl">
            <Download className="mr-2 h-4 w-4" />
            Exportar JSON
          </Button>
        </CardContent>
      </Card>

      {/* Report Content */}
      <div className="print:p-8" id="report-content">
        {/* Header Info */}
        <Card className="glass-card border-0 print:border print:shadow-none">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-2xl text-foreground">Grid-Zero</CardTitle>
                {projectName && <p className="text-sm text-muted-foreground">Projeto: {projectName}</p>}
                <CardDescription className="text-base text-muted-foreground">
                  Relatório de Dimensionamento e Análise
                </CardDescription>
              </div>
              <Badge variant="outline" className="text-sm">
                {new Date().toLocaleDateString('pt-BR')}
              </Badge>
            </div>
          </CardHeader>
        </Card>

        {/* Configuration */}
        <Card className="glass-card border-0 mt-4 print:border print:shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg text-foreground">Configuração do Sistema</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <div>
                <p className="text-sm text-muted-foreground">Modo de Análise</p>
                <p className="font-medium text-foreground">{analysisModeLabels[analysisMode]}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Perfil de Carga</p>
                <p className="font-medium capitalize text-foreground">{consumption.type}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Potência FV</p>
                <p className="font-medium text-foreground">{generation.installedPower} kWp</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Bateria</p>
                <p className="font-medium text-foreground">
                  {battery.enabled 
                    ? `${battery.quantity}x ${battery.capacity} kWh` 
                    : 'Desabilitada'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Results Summary */}
        <Card className="glass-card border-0 mt-4 print:border print:shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg text-foreground">Resultados da Simulação · {analysisModeLabels[analysisMode]}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
              <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <p className="text-sm text-muted-foreground">Geração anual</p>
                </div>
                <p className="gradient-value mt-1 text-2xl font-bold">{results.totalGenerated.toFixed(1)} kWh/dia</p>
              </div>
              <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-blue-400" />
                  <p className="text-sm text-muted-foreground">Consumo anual</p>
                </div>
                <p className="gradient-value mt-1 text-2xl font-bold">{results.totalConsumed.toFixed(1)} kWh/dia</p>
              </div>
              <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-amber-400" />
                  <p className="text-sm text-muted-foreground">Autoconsumo</p>
                </div>
                <p className="gradient-value mt-1 text-2xl font-bold">{results.selfConsumptionPercent.toFixed(1)}%</p>
              </div>
              <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-red-400" />
                  <p className="text-sm text-muted-foreground">{results.gridMode === 'net-metering' ? 'Injeção na rede' : 'Energia Curtailed'}</p>
                </div>
                <p className="gradient-value mt-1 text-2xl font-bold">{(results.gridMode === 'net-metering' ? results.gridExport : results.curtailedEnergy).toFixed(1)} kWh</p>
              </div>
              <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-blue-400" />
                  <p className="text-sm text-muted-foreground">Independência</p>
                </div>
                <p className="gradient-value mt-1 text-2xl font-bold">{results.energyIndependence.toFixed(1)}%</p>
              </div>
              {battery.enabled && (
                <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <p className="text-sm text-muted-foreground">Bateria Utilizada</p>
                  </div>
                  <p className="gradient-value mt-1 text-2xl font-bold">{results.dischargedEnergy.toFixed(1)} kWh</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Sizing Results */}
        {battery.enabled && (
          <Card className="glass-card border-0 mt-4 print:border print:shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg text-foreground">Dimensionamento BESS</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <div>
                  <p className="text-sm text-muted-foreground">Energia Requerida</p>
                  <p className="gradient-value text-xl font-bold">{results.sizing.requiredEnergy.toFixed(1)} kWh</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Energia Corrigida</p>
                  <p className="gradient-value text-xl font-bold">{results.sizing.correctedEnergy.toFixed(1)} kWh</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Capacidade Total</p>
                  <p className="gradient-value text-xl font-bold">{results.sizing.totalCapacity.toFixed(1)} kWh</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Potência Requerida</p>
                  <p className="gradient-value text-xl font-bold">{results.sizing.requiredPower.toFixed(1)} kW</p>
                </div>
              </div>
              
              {/* Optimization Analysis - replaces old warnings */}
              <div className={`mt-4 rounded-2xl p-4 ${
                results.economic.isOptimallySized 
                  ? 'bg-green-500/10' 
                  : 'bg-amber-500/10'
              }`}>
                <div className="flex items-start gap-3">
                  {results.economic.isOptimallySized ? (
                    <>
                      <CheckCircle2 className="h-5 w-5 text-green-400 mt-0.5" />
                      <div>
                        <p className="font-medium text-green-400">Sistema Otimizado Economicamente</p>
                        <p className="text-sm text-muted-foreground mt-1">
                          A bateria atual atende {results.economic.peakCoveragePercent?.toFixed(1) || 0}% da demanda no horario ponta.
                          {results.economic.peakDeficitKwh > 0 && (
                            <span> O deficit restante ({results.economic.peakDeficitKwh?.toFixed(1)} kWh/dia) nao justifica investimento adicional.</span>
                          )}
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <Badge variant="outline" className="bg-amber-500/20 text-amber-400 border-amber-500/30">
                        Analise
                      </Badge>
                      <div>
                        <p className="font-medium text-amber-400">Oportunidade de Otimizacao</p>
                        <p className="text-sm text-muted-foreground mt-1">
                          Cobertura atual na ponta: {results.economic.peakCoveragePercent?.toFixed(1) || 0}%.
                          Adicionar bateria traria economia marginal de R$ {results.economic.marginalSavingsPerBattery?.toFixed(2) || 0}/mes
                          com payback de {results.economic.marginalPaybackYears === Infinity ? '∞' : results.economic.marginalPaybackYears?.toFixed(1) || '∞'} anos.
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Economic Analysis */}
        {tariff.enabled && (
          <Card className="glass-card border-0 mt-4 print:border print:shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg text-foreground">Análise Econômica</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                <div>
                  <p className="text-sm text-muted-foreground">Economia Mensal</p>
                  <p className="gradient-value text-xl font-bold">
                    R$ {results.economic.monthlySavings.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Economia Anual</p>
                  <p className="gradient-value text-xl font-bold">
                    R$ {results.economic.annualSavings.toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Peak Shaving</p>
                  <p className="gradient-value text-xl font-bold">
                    R$ {results.economic.peakShavingSavings.toFixed(2)}/mês
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <section className="mt-4 grid gap-4 md:grid-cols-2 print:break-before-page" aria-label="Resumo de melhorias e otimizações">
          <Card className="glass-card"><CardHeader><CardTitle className="text-lg">O que o sistema melhorou</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground"><p>Redução estimada da fatura: R$ {Number.isFinite(results.economic.monthlySavings) ? (results.economic.monthlySavings + (results.economic.generatorFuelCostMonthly ?? 0)).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '—'}/mês.</p>{(results.economic.generatorFuelCostMonthly ?? 0) > 0 && <p>Diesel do gerador: R$ {(results.economic.generatorFuelCostMonthly ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}/mês ({(results.generatorFuelLiters ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} L/ano), já descontado da economia.</p>}<p>Autoconsumo estimado: {Number.isFinite(results.selfConsumptionPercent) ? `${results.selfConsumptionPercent.toFixed(1)}%` : '—'}.</p><p>Energia anual evitada da rede: {Number.isFinite(results.totalConsumed - results.gridImport) ? `${(results.totalConsumed - results.gridImport).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kWh` : '—'}.</p></CardContent></Card>
          <Card className="glass-card"><CardHeader><CardTitle className="text-lg">O que pode ser otimizado</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground"><ul className="list-disc space-y-1 pl-5">{optimizationWarnings.map((warning) => <li key={warning.id}>{warning.message}</li>)}{insights.map((insight) => <li key={`insight-${insight.id}`}><span className="font-medium text-foreground">{insight.title}:</span> {insight.value}</li>)}{optimizationWarnings.length === 0 && insights.length === 0 && <li>Não foram identificados avisos com os dados atuais.</li>}</ul></CardContent></Card>
        </section>

        {/* Footer */}
        <div className="mt-8 border-t border-border pt-4 text-center text-sm text-muted-foreground print:mt-12">
          <p>BESS Sizing Platform - Relatório gerado automaticamente</p>
          <p>{new Date().toLocaleString('pt-BR')}</p>
        </div>
      </div>
    </div>
  )
}
