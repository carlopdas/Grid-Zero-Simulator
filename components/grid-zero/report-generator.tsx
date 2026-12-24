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
import { buildReportJson, reportBattery, reportPeak } from "@/lib/report"
import { fmtBRL, fmtNum } from "@/lib/format"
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
    const reportData = buildReportJson({ results, consumption, generation, battery, tariff, analysisMode, projectName })

    const blob = new Blob([JSON.stringify(reportData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `relatorio-bess-${new Date().toISOString().split('T')[0]}.json`
    a.click()
    // Libera o endereço depois que o download começou (item 13f, como na planilha do Excel).
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const analysisModeLabels = {
    'load-only': 'Apenas Carga',
    'pv-only': 'Somente Fotovoltaico',
    'pv-bess': 'Fotovoltaico + BESS'
  }

  // Todos os avisos da simulação, também o da fatura que diverge da informada (as observações não repetem avisos).
  const optimizationWarnings = results.warnings ?? []
  const bank = reportBattery(results, battery, analysisMode)
  const peak = reportPeak(results, tariff)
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
                  Relatório de Simulação e Análise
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
                <p className="font-medium text-foreground">{fmtNum(generation.installedPower, 2)} kWp</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Bateria</p>
                <p className="font-medium text-foreground">
                  {battery.enabled 
                    ? `${Math.max(1, battery.quantity ?? 1)}x ${fmtNum(battery.capacity)} kWh${bank ? '' : ' (fora desta análise)'}` 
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
                <p className="gradient-value mt-1 text-2xl font-bold">{fmtNum(results.totalGenerated)} kWh/ano</p>
              </div>
              <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-blue-400" />
                  <p className="text-sm text-muted-foreground">Consumo anual</p>
                </div>
                <p className="gradient-value mt-1 text-2xl font-bold">{fmtNum(results.totalConsumed)} kWh/ano</p>
              </div>
              <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-amber-400" />
                  <p className="text-sm text-muted-foreground">Autoconsumo</p>
                </div>
                <p className="gradient-value mt-1 text-2xl font-bold">{fmtNum(results.selfConsumptionPercent)}%</p>
              </div>
              <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-red-400" />
                  <p className="text-sm text-muted-foreground">{results.gridMode === 'net-metering' ? 'Injeção na rede' : 'Energia cortada'}</p>
                </div>
                <p className="gradient-value mt-1 text-2xl font-bold">{fmtNum(results.gridMode === 'net-metering' ? results.gridExport : results.curtailedEnergy)} kWh/ano</p>
              </div>
              <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-blue-400" />
                  <p className="text-sm text-muted-foreground">Independência</p>
                </div>
                <p className="gradient-value mt-1 text-2xl font-bold">{fmtNum(results.energyIndependence)}%</p>
              </div>
              {bank && (
                <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <p className="text-sm text-muted-foreground">Energia da bateria</p>
                  </div>
                  <p className="gradient-value mt-1 text-2xl font-bold">{fmtNum(results.dischargedEnergy)} kWh/ano</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Bateria e ponta (item 7): valores da simulação, sem dimensionamento ou veredito inventados */}
        {(bank || peak) && (
          <Card className="glass-card border-0 mt-4 print:border print:shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg text-foreground">{bank ? 'Bateria e horário de ponta' : 'Horário de ponta'}</CardTitle>
            </CardHeader>
            <CardContent>
              {bank && (
                <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Capacidade do banco</p>
                    <p className="gradient-value text-xl font-bold">{fmtNum(bank.nominalKwh)} kWh</p>
                    <p className="text-xs text-muted-foreground">{bank.units} × {fmtNum(battery.capacity)} kWh · útil {fmtNum(bank.usableKwh)} kWh</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Potência de descarga</p>
                    <p className="gradient-value text-xl font-bold">{fmtNum(bank.dischargePowerKw)} kW</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Energia descarregada</p>
                    <p className="gradient-value text-xl font-bold">{fmtNum(bank.dischargedKwh)} kWh/ano</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Ciclos equivalentes</p>
                    <p className="gradient-value text-xl font-bold">{bank.equivalentCycles === null ? '—' : `${fmtNum(bank.equivalentCycles)} por ano`}</p>
                    <p className="text-xs text-muted-foreground">kWh descarregados ÷ capacidade útil</p>
                  </div>
                </div>
              )}
              <div className={`${bank ? 'mt-4 ' : ''}rounded-2xl bg-secondary p-4 text-sm text-muted-foreground`}>
                {peak ? (
                  <p>
                    No horário de ponta, o consumo foi de {fmtNum(peak.loadKwh)} kWh/ano, e {fmtNum(peak.coveragePercent)}% dele foi atendido sem a rede
                    {bank ? ' (sol, bateria e gerador, se houver)' : ' (sol e gerador, se houver)'}. A rede atendeu {fmtNum(peak.gridKwh)} kWh/ano na ponta.
                    {bank && results.economic.dailyArbitrageChargeKwh > 0 ? ' Parte da energia que a bateria entregou foi carregada da rede fora da ponta.' : ''}
                  </p>
                ) : (
                  <p>{tariff.enabled ? 'Não há consumo no horário de ponta com os dados atuais.' : 'Sem a tarifa ligada não há horário de ponta, então a cobertura da ponta não é calculada.'}</p>
                )}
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
                    {fmtBRL(results.economic.monthlySavings, true)}/mês
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Economia Anual</p>
                  <p className="gradient-value text-xl font-bold">
                    {fmtBRL(results.economic.annualSavings, true)}/ano
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Economia na demanda</p>
                  <p className="gradient-value text-xl font-bold">
                    {fmtBRL(results.economic.peakShavingSavings, true)}/mês
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <section className="mt-4 grid gap-4 md:grid-cols-2 print:break-before-page" aria-label="Resumo de melhorias e otimizações">
          <Card className="glass-card"><CardHeader><CardTitle className="text-lg">O que o sistema melhorou</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">{tariff.enabled ? <p>Redução estimada da fatura: {fmtBRL(results.economic.monthlySavings + (results.economic.generatorFuelCostMonthly ?? 0), true)}/mês.</p> : <p>Sem a tarifa ligada, a redução da fatura não é calculada.</p>}{tariff.enabled && (results.economic.generatorFuelCostMonthly ?? 0) > 0 && <p>Diesel do gerador: {fmtBRL(results.economic.generatorFuelCostMonthly ?? 0, true)}/mês ({(results.generatorFuelLiters ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} L/ano), já descontado da economia.</p>}<p>Autoconsumo estimado: {Number.isFinite(results.selfConsumptionPercent) ? `${fmtNum(results.selfConsumptionPercent)}%` : '—'}.</p><p>Energia anual evitada da rede: {Number.isFinite(results.totalConsumed - results.gridImport) ? `${(results.totalConsumed - results.gridImport).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kWh/ano` : '—'}.</p></CardContent></Card>
          <Card className="glass-card"><CardHeader><CardTitle className="text-lg">O que pode ser otimizado</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground"><ul className="list-disc space-y-1 pl-5">{optimizationWarnings.map((warning) => <li key={warning.id}>{warning.message}</li>)}{insights.map((insight) => <li key={`insight-${insight.id}`}><span className="font-medium text-foreground">{insight.title}:</span> {insight.value}</li>)}{optimizationWarnings.length === 0 && insights.length === 0 && <li>Não foram identificados avisos com os dados atuais.</li>}</ul></CardContent></Card>
        </section>

        {/* Footer */}
        <div className="mt-8 border-t border-border pt-4 text-center text-sm text-muted-foreground print:mt-12">
          <p>Grid-Zero Sizing Platform · Relatório gerado automaticamente</p>
          <p>{new Date().toLocaleString('pt-BR')}</p>
        </div>
      </div>
    </div>
  )
}
