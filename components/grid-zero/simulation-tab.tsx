"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ScrollArea } from "@/components/ui/scroll-area"
import { DayResult, HourlySimulationResult, MonthAgg, SimulationInputs, TariffConfig } from "@/lib/grid-zero-types"
import { DaySelector } from "./day-selector"
import { EnergyChart } from "./energy-chart"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Play, Clock, Download, AlertTriangle } from "lucide-react"
import { fmtBRL, fmtNum } from "@/lib/format"
import { toast } from "sonner"
import { EXPORT_ERROR_TEXT, exportFileSlug } from "@/lib/export-file"
import { cn } from "@/lib/utils"
import { projectSeries } from "@/lib/energy-chart-series"
import { useStoredValue } from "@/lib/use-chart-prefs"

// Tabela ou gráfico, salvo no navegador. Lido só no cliente, sem aviso de hidratação (item 12).
const SIMULATION_VIEW_KEY = 'gridzero:ui:simulation-view'
const parseSimulationView = (raw: string | null): 'table' | 'chart' => raw === 'chart' ? 'chart' : 'table'
const serializeSimulationView = (view: 'table' | 'chart') => view

interface SimulationTabProps {
  data: HourlySimulationResult[]
  isRunning: boolean
  tariff: TariffConfig
  months?: MonthAgg[]
  inputs?: SimulationInputs
  projectName?: string
  gridChargeShortfallKwh?: number
  days?: DayResult[]
  selectedDate?: string
  onSelectDate?: (date: string) => void
}

export function SimulationTab({ data, isRunning, tariff, months = [], inputs, projectName = 'projeto', gridChargeShortfallKwh = 0, days = [], selectedDate = '', onSelectDate = () => {} }: SimulationTabProps) {
  const [exporting, setExporting] = useState(false)
  const [view, setView] = useStoredValue(SIMULATION_VIEW_KEY, parseSimulationView, serializeSimulationView)
  const changeView = (next: string) => {
    if (next !== 'table' && next !== 'chart') return
    setView(next)
  }
  const defaultDay = days.find((day) => day.day.month === new Date().getMonth() && day.day.weekday === 3 && day.day.isBusinessDay)
    ?? days.find((day) => day.day.month === new Date().getMonth() && day.day.isBusinessDay)
    ?? days.find((day) => day.day.isBusinessDay)
    ?? days[0]
  const selectedDay = days.find((day) => day.day.date === selectedDate) ?? defaultDay
  const exportData = selectedDay?.hourlyData ?? data
  const totals = data.reduce((acc, row) => ({
    generation: acc.generation + row.originalGeneration,
    useful: acc.useful + row.usefulGeneration,
    load: acc.load + row.load,
    curtailed: acc.curtailed + row.curtailed,
    chargeSolar: acc.chargeSolar + row.batteryChargeSolar,
    chargeGrid: acc.chargeGrid + row.batteryChargeGrid,
    discharge: acc.discharge + row.batteryDischarge,
    generator: acc.generator + row.generatorOutput,
    gridImport: acc.gridImport + row.gridImport,
    gridExport: acc.gridExport + row.gridExport,
    cost: acc.cost + row.gridImport * (row.isPeakHour ? tariff.peakRate : tariff.offPeakRate),
  }), { generation: 0, useful: 0, load: 0, curtailed: 0, chargeSolar: 0, chargeGrid: 0, discharge: 0, generator: 0, gridImport: 0, gridExport: 0, cost: 0 })
  // Gerador e injeção só aparecem na tabela quando o projeto tem (os mesmos botões do gráfico).
  const columns = projectSeries(inputs, data)
  const showGenerator = columns.includes('generator')
  const showExport = columns.includes('gridExport')
  const exportTotals = exportData.reduce((acc, row) => ({
    generation: acc.generation + row.originalGeneration,
    useful: acc.useful + row.usefulGeneration,
    load: acc.load + row.load,
    curtailed: acc.curtailed + row.curtailed,
    chargeSolar: acc.chargeSolar + row.batteryChargeSolar,
    chargeGrid: acc.chargeGrid + row.batteryChargeGrid,
    discharge: acc.discharge + row.batteryDischarge,
    generator: acc.generator + row.generatorOutput,
    gridImport: acc.gridImport + row.gridImport,
    gridExport: acc.gridExport + row.gridExport,
    cost: acc.cost + row.gridImport * (row.isPeakHour ? tariff.peakRate : tariff.offPeakRate),
  }), { generation: 0, useful: 0, load: 0, curtailed: 0, chargeSolar: 0, chargeGrid: 0, discharge: 0, generator: 0, gridImport: 0, gridExport: 0, cost: 0 })

  // Sem tarifa a tabela e o Excel não mostram tarifa nem custo (item 13c): os valores da aba Tarifas são de exemplo até alguém ligar a tarifa.
  const priced = tariff.enabled

  const exportExcel = async () => {
    setExporting(true)
    try {
      const ExcelJS = await import('exceljs')
      const workbook = new ExcelJS.Workbook()
      const addSheet = (name: string, rows: Record<string, string | number>[]) => {
        const sheet = workbook.addWorksheet(name)
        const headers = Object.keys(rows[0] ?? {})
        sheet.addRow(headers)
        rows.forEach((row) => sheet.addRow(headers.map((header) => row[header] ?? '')))
        sheet.views = [{ state: 'frozen', ySplit: 1 }]
        sheet.getRow(1).font = { bold: true }
        sheet.columns = headers.map((header, index) => ({ width: Math.max(header.length + 2, ...rows.map((row) => String(row[header] ?? '').length + 2), 12), style: { numFmt: header.includes('(R$') || header.includes('(R$/') ? 'R$ #,##0.00' : header.includes('(kWh)') ? '#,##0.0' : 'General' }, ...(index === 0 ? {} : {}) }))
        return sheet
      }
      const hourlyRows: Record<string, string | number>[] = exportData.map((row) => {
        const rate = row.isPeakHour ? tariff.peakRate : tariff.offPeakRate
        return { Hora: `${String(row.hour).padStart(2, '0')}:00`, Posto: row.isPeakHour ? 'P' : 'FP', 'Carga (kWh)': row.load, 'Solar original (kWh)': row.originalGeneration, 'Solar útil (kWh)': row.usefulGeneration, 'Sobra cortada (kWh)': row.curtailed, 'Carga bateria solar (kWh)': row.batteryChargeSolar, 'Carga bateria rede (kWh)': row.batteryChargeGrid, 'Descarga (kWh)': row.batteryDischarge, 'Gerador (kWh)': row.generatorOutput, 'SOC (%)': row.soc, 'Importação (kWh)': row.gridImport, 'Injeção (kWh)': row.gridExport, ...(priced ? { 'Tarifa (R$/kWh)': rate, 'Custo (R$)': row.gridImport * rate } : {}) }
      })
      hourlyRows.push({ Hora: 'TOTAL', Posto: '', 'Carga (kWh)': exportTotals.load, 'Solar original (kWh)': exportTotals.generation, 'Solar útil (kWh)': exportTotals.useful, 'Sobra cortada (kWh)': exportTotals.curtailed, 'Carga bateria solar (kWh)': exportTotals.chargeSolar, 'Carga bateria rede (kWh)': exportTotals.chargeGrid, 'Descarga (kWh)': exportTotals.discharge, 'Gerador (kWh)': exportTotals.generator, 'SOC (%)': '', 'Importação (kWh)': exportTotals.gridImport, 'Injeção (kWh)': exportTotals.gridExport, ...(priced ? { 'Tarifa (R$/kWh)': '', 'Custo (R$)': exportTotals.cost } : {}) })
      const dayLabel = selectedDay?.day.date ? selectedDay.day.date.slice(8, 10) + '-' + selectedDay.day.date.slice(5, 7) : new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }).replace('/', '-')
      addSheet(`Dia ${dayLabel}`, hourlyRows)
      addSheet('Resumo mensal', months.map((month) => ({ Mês: month.month + 1, Dias: month.days, 'Dias úteis': month.businessDays, 'Carga (kWh)': month.load, 'Geração FV (kWh)': month.generationOriginal, 'Importação ponta (kWh)': month.importPeak, 'Importação fora ponta (kWh)': month.importOffPeak, ...(priced ? { 'Fatura antes (R$)': month.billBefore.total, 'Fatura depois (R$)': month.billAfter.total, 'Economia na fatura (R$)': month.billSavings } : {}), 'Gerador (kWh)': month.generatorKwh, 'Diesel (L)': month.generatorFuelLiters, 'Diesel (R$)': month.generatorFuelCost, ...(priced ? { 'Economia (R$)': month.savings } : {}) })))
      addSheet('Entradas', inputs ? [{ Projeto: projectName, 'Modo de análise': inputs.analysisMode, Consumo: inputs.consumption.annualConsumption, 'Potência FV (kWp)': inputs.generation.installedPower, 'Bateria (kWh)': inputs.battery.enabled ? inputs.battery.capacity * Math.max(1, inputs.battery.quantity ?? 1) : 0, Tarifa: priced ? 'ligada' : 'desligada', ...(priced ? { 'Tarifa ponta': tariff.peakRate, 'Tarifa fora ponta': tariff.offPeakRate } : {}) }] : [])
      const buffer = await workbook.xlsx.writeBuffer()
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `gridzero-${exportFileSlug(projectName)}-${new Date().toISOString().slice(0, 10)}.xlsx`
      link.click()
      // Libera o endereço depois que o navegador começou o download (soltar na hora pode cancelar em alguns navegadores).
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      // Item 13f: antes, um erro aqui só destravava o botão, sem nenhum aviso.
      console.error('Erro ao gerar a planilha do Excel', error)
      toast.error(EXPORT_ERROR_TEXT)
    } finally { setExporting(false) }
  }

  return (
    <Card className="glass-card section-blue animate-fade-in-up">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <div className="flex size-8 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-900/30"><Play className="size-4 text-blue-600 dark:text-blue-400" /></div>
          Simulação temporal
          {isRunning && <Badge variant="outline" className="animate-pulse">Processando…</Badge>}
        </CardTitle>
        <CardDescription>{priced ? 'Valores horários; custo calculado pela tarifa de cada posto.' : 'Valores horários. A tarifa está desligada, então a tabela não mostra tarifa nem custo.'}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {isRunning ? <div className="flex flex-col gap-3"><Skeleton className="h-12 w-full" /><Skeleton className="h-64 w-full" /></div> : data.length === 0 ? <p className="text-sm text-muted-foreground">Preencha consumo e tarifas para visualizar a simulação horária.</p> : <>
          {days.length > 0 && <DaySelector days={days} selectedDate={selectedDate} onSelectDate={onSelectDate} />}
          <ToggleGroup type="single" value={view} onValueChange={changeView} aria-label="Visualização da simulação"><ToggleGroupItem value="table" aria-pressed={view === 'table'}>Tabela temporal</ToggleGroupItem><ToggleGroupItem value="chart" aria-pressed={view === 'chart'}>Gráfico</ToggleGroupItem></ToggleGroup>
          {view === 'chart' ? <EnergyChart data={data} contractedDemand={tariff.contractedDemand} inputs={inputs} date={selectedDay?.day.date} /> : <>
          {gridChargeShortfallKwh > 0.01 && <Alert><AlertTriangle className="size-4" /><AlertTitle>Bateria não chegou ao alvo</AlertTitle><AlertDescription>Faltaram {fmtNum(gridChargeShortfallKwh)} kWh pela demanda contratada ou pelo limite de compra.</AlertDescription></Alert>}
          <div className="flex justify-end"><Button variant="outline" size="sm" onClick={exportExcel} disabled={exporting}><Download data-icon="inline-start" />{exporting ? 'Preparando Excel…' : 'Exportar Excel'}</Button></div>
          <ScrollArea className="w-full rounded-xl border border-border">
            <Table className="min-w-[1380px]">
              <TableHeader className="sticky top-0 z-10 bg-secondary/90 backdrop-blur"><TableRow>
                {['Hora','Posto','Carga','Solar original','Solar útil','Sobra cortada','Carga bat. solar','Carga bat. rede','Descarga',...(showGenerator ? ['Gerador'] : []),'SOC %','Importação',...(showExport ? ['Injeção'] : []),...(priced ? ['Tarifa R$/kWh','Custo R$'] : [])].map((heading, index) => <TableHead key={heading} className={cn(index === 0 && 'sticky left-0 z-20 bg-secondary', index > 1 && 'text-right')}>{heading}</TableHead>)}
              </TableRow></TableHeader>
              <TableBody>
                {data.map((row) => {
                  const rate = row.isPeakHour ? tariff.peakRate : tariff.offPeakRate
                  return <TableRow key={row.hour} className={cn(row.isPeakHour && 'bg-muted/40')}>
                    <TableCell className="sticky left-0 bg-card font-medium">{String(row.hour).padStart(2, '0')}:00</TableCell>
                    <TableCell><Badge variant={row.isPeakHour ? 'default' : 'secondary'}>{row.isPeakHour ? 'P' : 'FP'}</Badge></TableCell>
                    <TableCell className="text-right">{fmtNum(row.load)}</TableCell><TableCell className="text-right">{fmtNum(row.originalGeneration)}</TableCell><TableCell className="text-right">{fmtNum(row.usefulGeneration)}</TableCell>
                    <TableCell className="text-right">{fmtNum(row.curtailed)}</TableCell><TableCell className="text-right">{fmtNum(row.batteryChargeSolar)}</TableCell><TableCell className="text-right">{fmtNum(row.batteryChargeGrid)}</TableCell><TableCell className="text-right">{fmtNum(row.batteryDischarge)}</TableCell>{showGenerator && <TableCell className="text-right">{fmtNum(row.generatorOutput)}</TableCell>}
                    <TableCell className="text-right">{row.soc > 0 ? `${fmtNum(row.soc)}%` : '—'}</TableCell><TableCell className="text-right">{fmtNum(row.gridImport)}</TableCell>{showExport && <TableCell className="text-right">{fmtNum(row.gridExport)}</TableCell>}{priced && <><TableCell className="text-right">{fmtNum(rate, 4)}</TableCell><TableCell className="text-right">{fmtBRL(row.gridImport * rate, true)}</TableCell></>}
                  </TableRow>
                })}
                <TableRow className="border-t-2 bg-secondary/50 font-semibold"><TableCell className="sticky left-0 bg-secondary">TOTAL</TableCell><TableCell>—</TableCell><TableCell className="text-right">{fmtNum(totals.load)}</TableCell><TableCell className="text-right">{fmtNum(totals.generation)}</TableCell><TableCell className="text-right">{fmtNum(totals.useful)}</TableCell><TableCell className="text-right">{fmtNum(totals.curtailed)}</TableCell><TableCell className="text-right">{fmtNum(totals.chargeSolar)}</TableCell><TableCell className="text-right">{fmtNum(totals.chargeGrid)}</TableCell><TableCell className="text-right">{fmtNum(totals.discharge)}</TableCell>{showGenerator && <TableCell className="text-right">{fmtNum(totals.generator)}</TableCell>}<TableCell className="text-right">{data[0]?.soc ? `${fmtNum(data[0].soc)}% → ${fmtNum(data[data.length - 1]?.soc)}%` : '—'}</TableCell><TableCell className="text-right">{fmtNum(totals.gridImport)}</TableCell>{showExport && <TableCell className="text-right">{fmtNum(totals.gridExport)}</TableCell>}{priced && <><TableCell className="text-right">—</TableCell><TableCell className="text-right">{fmtBRL(totals.cost, true)}</TableCell></>}</TableRow>
              </TableBody>
            </Table>
          </ScrollArea>
          </>}
        </>}
      </CardContent>
    </Card>
  )
}
