"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { TariffConfig, GDType, GD_COMPENSATION_TABLE, ConsumptionProfile, MonthAgg } from "@/lib/grid-zero-types"
import { buildYear } from "@/lib/calendar"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useState } from "react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { getFinalTariffRate } from "@/lib/simulation-engine"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { DollarSign, Clock, Info, Scale, AlertTriangle, Receipt } from "lucide-react"

interface TariffInputsProps {
  tariff: TariffConfig
  onChange: (tariff: TariffConfig) => void
  gridExport?: number
  months?: MonthAgg[]
}

// Time options for half-hour intervals
const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const hours = Math.floor(i / 2)
  const minutes = (i % 2) * 30
  return {
    value: hours + minutes / 60,
    label: `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`
  }
})

export function TariffInputs({ tariff, onChange, gridExport = 0, months = [] }: TariffInputsProps) {
  const [holidayDraft, setHolidayDraft] = useState('')
  const referenceYear = tariff.referenceYear ?? new Date().getFullYear()
  const businessDaysCount = buildYear(referenceYear, tariff, {} as ConsumptionProfile).filter((day) => day.isBusinessDay).length
  const calculateWithTaxes = tariff.calculateWithTaxes ?? false
  const totalTaxPercent = (tariff.icmsPercent ?? 0) + (tariff.pisPercent ?? 0) + (tariff.cofinsPercent ?? 0)
  const hasInjection = gridExport > 0
  const peakFinalRate = getFinalTariffRate(tariff.peakRate, tariff)
  const offPeakFinalRate = getFinalTariffRate(tariff.offPeakRate, tariff)
  const minimumMonthlyBillCost = tariff.minimumMonthlyBillCost ?? 0
  const monthlySavingsCeiling = Math.max(0, tariff.currentMonthlyBill - minimumMonthlyBillCost)
  const referenceMonth = tariff.billReferenceMonth == null ? null : months[tariff.billReferenceMonth - 1]
  const estimatedBill = referenceMonth?.billBefore.total ?? (months.length ? months.reduce((sum, month) => sum + month.billBefore.total, 0) / months.length : null)
  const billDifference = estimatedBill !== null && tariff.currentMonthlyBill > 0 ? (estimatedBill - tariff.currentMonthlyBill) / tariff.currentMonthlyBill * 100 : null
  const handleToggle = (enabled: boolean) => {
    onChange({ ...tariff, enabled })
  }

  const handleGDTypeChange = (gdType: GDType) => {
    const currentYear = new Date().getFullYear()
    const yearKey = Math.min(Math.max(currentYear, 2023), 2031) as keyof typeof GD_COMPENSATION_TABLE.GD1
    const compensationPercent = GD_COMPENSATION_TABLE[gdType][yearKey] || 0
    const compensationFactor = 1 - (compensationPercent / 100)
    
    onChange({ ...tariff, gdType, compensationFactor })
  }

  const handleDateChange = (dateStr: string) => {
    if (!dateStr) {
      onChange({ ...tariff, accessRequestDate: undefined })
      return
    }
    
    const date = new Date(dateStr)
    const gd1Deadline = new Date('2022-01-07')
    const gd2Deadline = new Date('2023-01-07')
    
    let gdType: GDType = 'GD3'
    if (date <= gd1Deadline) {
      gdType = 'GD1'
    } else if (date <= gd2Deadline) {
      gdType = 'GD2'
    }
    
    const currentYear = new Date().getFullYear()
    const yearKey = Math.min(Math.max(currentYear, 2023), 2031) as keyof typeof GD_COMPENSATION_TABLE.GD1
    const compensationPercent = GD_COMPENSATION_TABLE[gdType][yearKey] || 0
    const compensationFactor = 1 - (compensationPercent / 100)
    
    onChange({ ...tariff, accessRequestDate: dateStr, gdType, compensationFactor })
  }

  const formatTime = (value: number) => {
    const hours = Math.floor(value)
    const minutes = Math.round((value - hours) * 60)
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`
  }

  return (
    <Card className="glass-card section-blue animate-fade-in-up">
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-900/30">
              <DollarSign className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            Tarifas
          </CardTitle>
          <Switch
            checked={tariff.enabled}
            onCheckedChange={handleToggle}
          />
        </div>
        <CardDescription className="text-muted-foreground">
          Configure as tarifas para analise economica realista
        </CardDescription>
      </CardHeader>
      
      {tariff.enabled && (
        <CardContent className="space-y-6">
          <section className="space-y-4 rounded-xl border border-border bg-secondary/40 p-4" aria-labelledby="tariff-period-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Label id="tariff-period-title" className="text-base font-semibold">Postos tarifários</Label>
              <ToggleGroup type="single" value={tariff.businessDaysMode ?? 'calendar'} onValueChange={(value) => value && onChange({ ...tariff, businessDaysMode: value as 'calendar' | 'fixed' })} aria-label="Modo de dias úteis">
                <ToggleGroupItem value="calendar" aria-pressed={(tariff.businessDaysMode ?? 'calendar') === 'calendar'}>Calendário</ToggleGroupItem>
                <ToggleGroupItem value="fixed" aria-pressed={tariff.businessDaysMode === 'fixed'}>Fixo</ToggleGroupItem>
              </ToggleGroup>
            </div>
            {tariff.businessDaysMode === 'fixed' ? (
              <div className="max-w-xs space-y-2">
                <Label htmlFor="businessDaysPerMonth">Dias úteis por mês</Label>
                <Input id="businessDaysPerMonth" type="number" min={0} max={31} value={tariff.businessDaysPerMonth ?? 21} onChange={(event) => onChange({ ...tariff, businessDaysPerMonth: Number(event.target.value) })} />
              </div>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">Dias úteis em {referenceYear}: {businessDaysCount}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor="holidayDate">Feriados personalizados (MM-DD)</Label>
                  <Input id="holidayDate" type="date" value={holidayDraft} onChange={(event) => setHolidayDraft(event.target.value)} className="w-44" />
                  <Button type="button" variant="outline" size="sm" disabled={!holidayDraft} onClick={() => { const key = holidayDraft.slice(5); if (key && !(tariff.holidays ?? []).includes(key)) onChange({ ...tariff, holidays: [...(tariff.holidays ?? []), key] }); setHolidayDraft('') }}>Adicionar feriado</Button>
                </div>
                <div className="flex flex-wrap gap-2">{(tariff.holidays ?? []).map((holiday) => <Badge key={holiday} variant="secondary" className="gap-2">{holiday}<button type="button" aria-label={`Remover feriado ${holiday}`} onClick={() => onChange({ ...tariff, holidays: (tariff.holidays ?? []).filter((item) => item !== holiday) })}>×</button></Badge>)}</div>
                <div className="flex items-center gap-2">
                  <Switch id="includeMovableHolidays" checked={tariff.includeMovableHolidays ?? false} onCheckedChange={(checked) => onChange({ ...tariff, includeMovableHolidays: checked })} />
                  <Label htmlFor="includeMovableHolidays">Incluir Carnaval, Sexta-feira Santa e Corpus Christi</Label>
                  <Tooltip><TooltipTrigger asChild><Info className="size-4 cursor-help text-muted-foreground" /></TooltipTrigger><TooltipContent>Conferir com a distribuidora.</TooltipContent></Tooltip>
                </div>
              </>
            )}
          </section>
          {/* REQUIRED: Current Monthly Bill - HIGHLIGHTED */}
          <div className="space-y-4 rounded-xl border-2 border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-900/20 p-4">
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              <Label className="text-base font-semibold text-foreground">Fatura Atual (OBRIGATORIO)</Label>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Info className="h-4 w-4 text-muted-foreground cursor-help" />
                </TooltipTrigger>
                <TooltipContent className="max-w-sm">
                  <p className="font-semibold mb-1">Trava de segurança</p>
                  <p className="text-xs">Limita economia mensal à fatura atual menos o custo fixo mínimo; um corte grande indica erro nos dados.</p>
                </TooltipContent>
              </Tooltip>
            </div>
            
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="currentBill" className="font-semibold">Valor da última fatura (R$/mês)</Label>
                <Input id="currentBill" type="number" min={0} step={0.01} value={tariff.currentMonthlyBill || ''} onChange={(event) => onChange({ ...tariff, currentMonthlyBill: Number.parseFloat(event.target.value) || 0 })} placeholder="Informe o valor" className="text-lg font-semibold" />
                <p className="text-xs text-muted-foreground">Base para o teto de economia mensal.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="minimumMonthlyBillCost">Custo fixo mínimo da fatura (R$/mês)</Label>
                <Input id="minimumMonthlyBillCost" type="number" min={0} step={0.01} value={tariff.minimumMonthlyBillCost ?? 0} onChange={(event) => onChange({ ...tariff, minimumMonthlyBillCost: Number.parseFloat(event.target.value) || 0 })} />
                <p className="text-xs text-muted-foreground">Disponibilidade no grupo B ou demanda mínima faturada no grupo A. Teto atual: R$ {monthlySavingsCeiling.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}.</p>
              </div>
            </div>
            
            {!tariff.currentMonthlyBill && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-100 dark:bg-amber-800/30 p-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4" />
                <span>Informe a fatura atual para calculos realistas de economia</span>
              </div>
            )}
          </div>

          {/* Consumption by Time Period */}
          <div className="space-y-4 rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-900/20 p-4">
            <Label className="text-base font-semibold text-foreground">Consumo por Posto Tarifario (Opcional)</Label>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="peakConsumption">Consumo Ponta (kWh/mes)</Label>
                <Input
                  id="peakConsumption"
                  type="number"
                  min={0}
                  step={1}
                  value={tariff.monthlyPeakConsumption || ''}
                  onChange={(e) => onChange({ ...tariff, monthlyPeakConsumption: parseFloat(e.target.value) || 0 })}
                  placeholder="5546"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="offPeakConsumption">Consumo Fora Ponta (kWh/mes)</Label>
                <Input
                  id="offPeakConsumption"
                  type="number"
                  min={0}
                  step={1}
                  value={tariff.monthlyOffPeakConsumption || ''}
                  onChange={(e) => onChange({ ...tariff, monthlyOffPeakConsumption: parseFloat(e.target.value) || 0 })}
                  placeholder="36692"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Total informado: {((tariff.monthlyPeakConsumption || 0) + (tariff.monthlyOffPeakConsumption || 0)).toLocaleString()} kWh/mes
            </p>
          </div>

          {/* Peak/Off-Peak Rates - REQUIRED */}
          <div className="space-y-4">
            <Label className="flex items-center gap-2 text-base font-semibold">
              <Clock className="h-4 w-4" />
              Tarifas de Energia (OBRIGATORIO)
            </Label>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="peakRate">{calculateWithTaxes ? 'Base ponta (TE + TUSD, R$/kWh)' : 'Tarifa ponta final, com impostos (R$/kWh)'}</Label>
                <Input
                  id="peakRate"
                  type="number"
                  min={0}
                  step={0.01}
                  value={tariff.peakRate || ''}
                  onChange={(e) => onChange({ ...tariff, peakRate: parseFloat(e.target.value) || 0 })}
                  placeholder="0,00"
                  className={!tariff.peakRate ? 'border-amber-400' : ''}
                />
                <p className="text-xs text-muted-foreground">{calculateWithTaxes ? 'Informe a soma TE + TUSD antes dos tributos.' : 'Tarifa final faturada, incluindo impostos e encargos.'}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="offPeakRate">{calculateWithTaxes ? 'Base fora ponta (TE + TUSD, R$/kWh)' : 'Tarifa fora ponta final, com impostos (R$/kWh)'}</Label>
                <Input
                  id="offPeakRate"
                  type="number"
                  min={0}
                  step={0.01}
                  value={tariff.offPeakRate || ''}
                  onChange={(e) => onChange({ ...tariff, offPeakRate: parseFloat(e.target.value) || 0 })}
                  placeholder="0,00"
                  className={!tariff.offPeakRate ? 'border-amber-400' : ''}
                />
                <p className="text-xs text-muted-foreground">{calculateWithTaxes ? 'Informe a soma TE + TUSD antes dos tributos.' : 'Tarifa final faturada, incluindo impostos e encargos.'}</p>
              </div>
            </div>
            <div className="space-y-3 rounded-xl border border-border bg-secondary/40 p-4">
              <div className="flex items-center gap-3">
                <Switch
                  id="calculateWithTaxes"
                  checked={calculateWithTaxes}
                  onCheckedChange={(enabled) => onChange({ ...tariff, calculateWithTaxes: enabled })}
                />
                <div>
                  <Label htmlFor="calculateWithTaxes">Calcular com impostos</Label>
                  <p className="text-xs text-muted-foreground">{calculateWithTaxes ? 'Informe TE + TUSD antes dos tributos em cada posto.' : 'As tarifas informadas são finais, com impostos.'}</p>
                </div>
              </div>
              {calculateWithTaxes && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="icmsPercent">ICMS (%)</Label>
                      <Input id="icmsPercent" type="number" min={0} max={99} step={0.1} value={tariff.icmsPercent ?? 0} onChange={(event) => onChange({ ...tariff, icmsPercent: Number.parseFloat(event.target.value) || 0 })} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="pisPercent">PIS (%)</Label>
                      <Input id="pisPercent" type="number" min={0} max={99} step={0.01} value={tariff.pisPercent ?? 0} onChange={(event) => onChange({ ...tariff, pisPercent: Number.parseFloat(event.target.value) || 0 })} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="cofinsPercent">COFINS (%)</Label>
                      <Input id="cofinsPercent" type="number" min={0} max={99} step={0.01} value={tariff.cofinsPercent ?? 0} onChange={(event) => onChange({ ...tariff, cofinsPercent: Number.parseFloat(event.target.value) || 0 })} />
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">Tarifa final = (TE + TUSD) ÷ (1 − (ICMS + PIS + COFINS)). Ponta: R$ {peakFinalRate.toFixed(5)}/kWh; fora ponta: R$ {offPeakFinalRate.toFixed(5)}/kWh.</p>
                  {totalTaxPercent >= 100 && <p role="alert" className="text-xs text-destructive">A soma dos impostos precisa ser menor que 100%.</p>}
                </div>
              )}
            </div>
          </div>

          {/* Demand Rate */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="demandRate">Tarifa de Demanda (R$/kW)</Label>
              <Input
                id="demandRate"
                type="number"
                min={0}
                step={0.01}
                value={tariff.demandRate || ''}
                onChange={(e) => onChange({ ...tariff, demandRate: parseFloat(e.target.value) || 0 })}
                placeholder="25.00"
              />
              <p className="text-xs text-muted-foreground">Custo por kW de demanda contratada</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="demand">Demanda Contratada (kW)</Label>
              <Input
                id="demand"
                type="number"
                min={0}
                step={1}
                value={tariff.contractedDemand || ''}
                onChange={(e) => onChange({ ...tariff, contractedDemand: parseFloat(e.target.value) || 0 })}
                placeholder="0"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="cipMonthly">CIP (R$/mês)</Label><Input id="cipMonthly" type="number" min={0} value={tariff.cipMonthly ?? 0} onChange={(event) => onChange({ ...tariff, cipMonthly: Number(event.target.value) })} /></div>
            <div className="space-y-2"><Label htmlFor="otherFixedMonthly">Outros fixos (R$/mês)</Label><Input id="otherFixedMonthly" type="number" min={0} value={tariff.otherFixedMonthly ?? 0} onChange={(event) => onChange({ ...tariff, otherFixedMonthly: Number(event.target.value) })} /></div>
            <div className="space-y-2"><Label htmlFor="fioBRate">TUSD Fio B (R$/kWh)</Label><Input id="fioBRate" type="number" min={0} step="0.0001" value={tariff.fioBRate ?? 0} onChange={(event) => onChange({ ...tariff, fioBRate: Number(event.target.value) })} /></div>
          </div>
          <Collapsible defaultOpen={false}>
            <div className="rounded-xl border border-border bg-secondary/30 p-3">
              <CollapsibleTrigger asChild><Button type="button" variant="ghost" className="w-full justify-start">Avançado da fatura</Button></CollapsibleTrigger>
              <CollapsibleContent className="grid gap-4 pt-3 md:grid-cols-3">
                <div className="space-y-2"><Label htmlFor="demandTolerancePercent">Tolerância de demanda (%)</Label><Input id="demandTolerancePercent" type="number" min={0} value={tariff.demandTolerancePercent ?? 5} onChange={(event) => onChange({ ...tariff, demandTolerancePercent: Number(event.target.value) })} /></div>
                <div className="space-y-2"><Label htmlFor="demandOverrunMultiplier">Multiplicador de ultrapassagem</Label><Input id="demandOverrunMultiplier" type="number" min={0} step="0.1" value={tariff.demandOverrunMultiplier ?? 2} onChange={(event) => onChange({ ...tariff, demandOverrunMultiplier: Number(event.target.value) })} /></div>
                <div className="space-y-2"><Label htmlFor="billReferenceMonth">Mês de referência (1–12; vazio = média)</Label><Input id="billReferenceMonth" type="number" min={1} max={12} value={tariff.billReferenceMonth ?? ''} onChange={(event) => onChange({ ...tariff, billReferenceMonth: event.target.value ? Number(event.target.value) : null })} /></div>
              </CollapsibleContent>
            </div>
          </Collapsible>

          <section className="space-y-3 rounded-xl border border-border p-4" aria-labelledby="bill-review-title">
            <div className="flex items-center justify-between gap-3"><Label id="bill-review-title" className="text-base font-semibold">Conferência da fatura</Label><span className={`text-sm font-medium ${billDifference === null ? 'text-muted-foreground' : Math.abs(billDifference) <= 10 ? 'text-primary' : 'text-amber-600'}`}>{billDifference === null ? '—' : `${billDifference > 0 ? '+' : ''}${billDifference.toFixed(1)}%`}</span></div>
            <div className="grid gap-3 sm:grid-cols-2"><p className="rounded-lg bg-secondary p-3 text-sm">Estimada sem o sistema: <strong>{estimatedBill === null ? '—' : `R$ ${estimatedBill.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`}</strong></p><p className="rounded-lg bg-secondary p-3 text-sm">Informada: <strong>R$ {tariff.currentMonthlyBill.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</strong></p></div>
            {Math.abs(billDifference ?? 0) > 10 && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">A fatura estimada diverge mais de 10% da informada. Confira tarifas e consumo.</p>}
            {referenceMonth && <div className="grid gap-2 text-sm sm:grid-cols-2">{referenceMonth.billBefore.lines.map((line) => <div key={line.key} className="flex justify-between gap-2 border-b border-border py-1"><span>{line.label}</span><span>R$ {line.value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</span></div>)}</div>}
          </section>

          {/* Peak Hours with half-hour support */}
          <div className="space-y-4">
            <Label className="text-base font-semibold">Horario de Ponta</Label>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="peakStart">Inicio</Label>
                <select
                  id="peakStart"
                  value={tariff.peakHours.start}
                  onChange={(e) => onChange({ 
                    ...tariff, 
                    peakHours: { ...tariff.peakHours, start: parseFloat(e.target.value) }
                  })}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {TIME_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="peakEnd">Fim</Label>
                <select
                  id="peakEnd"
                  value={tariff.peakHours.end}
                  onChange={(e) => onChange({ 
                    ...tariff, 
                    peakHours: { ...tariff.peakHours, end: parseFloat(e.target.value) }
                  })}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {TIME_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Ponta: {formatTime(tariff.peakHours.start)} - {formatTime(tariff.peakHours.end)} | 
              Fora Ponta: {formatTime(tariff.peakHours.end)} - {formatTime(tariff.peakHours.start)}
            </p>
          </div>

          {/* TE and TUSD (optional detail) */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="te">TE - Tarifa de Energia (R$/kWh)</Label>
              <Input
                id="te"
                type="number"
                min={0}
                step={0.01}
                value={tariff.te || ''}
                onChange={(e) => onChange({ ...tariff, te: parseFloat(e.target.value) || 0 })}
                placeholder="0.45"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tusd">TUSD (R$/kWh)</Label>
              <Input
                id="tusd"
                type="number"
                min={0}
                step={0.01}
                value={tariff.tusd || ''}
                onChange={(e) => onChange({ ...tariff, tusd: parseFloat(e.target.value) || 0 })}
                placeholder="0.40"
              />
            </div>
          </div>

          {/* Lei 14.300/2022 - GD Type */}
          <div className="space-y-4 rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-900/20 p-4">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <Label className="text-base font-semibold text-foreground">Lei 14.300/2022 - Marco Legal GD</Label>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Info className="h-4 w-4 text-muted-foreground cursor-help" />
                </TooltipTrigger>
                <TooltipContent className="max-w-sm">
                  <p className="font-semibold mb-1">Marco Legal da Geracao Distribuida</p>
                  <p className="text-xs">GD I: Pedido de acesso ate 07/01/2022 - 100% compensacao</p>
                  <p className="text-xs">GD II: Entre 07/01/2022 e 12 meses da lei - Transicao</p>
                  <p className="text-xs">GD III: Apos 12 meses da lei - Nova regra</p>
                </TooltipContent>
              </Tooltip>
            </div>
            
            <RadioGroup
              value={tariff.gdType}
              onValueChange={(v) => handleGDTypeChange(v as GDType)}
              className="grid grid-cols-3 gap-3"
            >
              {(['GD1', 'GD2', 'GD3'] as const).map((gd) => (
                <Label
                  key={gd}
                  htmlFor={gd}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 p-3 text-center transition-all ${
                    tariff.gdType === gd
                      ? 'border-blue-500 bg-blue-100 dark:bg-blue-900/30'
                      : 'border-border bg-card hover:border-blue-300'
                  }`}
                >
                  <RadioGroupItem value={gd} id={gd} className="sr-only" />
                  <span className="font-semibold text-foreground">{gd === 'GD1' ? 'GD I' : gd === 'GD2' ? 'GD II' : 'GD III'}</span>
                  <span className="text-xs text-muted-foreground">
                    {gd === 'GD1' ? '100% compensacao' : `${GD_COMPENSATION_TABLE[gd][2026]}% desconto`}
                  </span>
                </Label>
              ))}
            </RadioGroup>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="accessDate">Data do Pedido de Acesso</Label>
                <Input
                  id="accessDate"
                  type="date"
                  value={tariff.accessRequestDate || ''}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="text-sm"
                />
                <p className="text-xs text-muted-foreground">Define automaticamente GD I, II ou III</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="compensationFactor">Fator de compensação da Lei 14.300 / Fio B</Label>
                <Input
                  id="compensationFactor"
                  type="number"
                  min={0}
                  max={100}
                  step={0.1}
                  disabled={!hasInjection}
                  value={((tariff.compensationFactor ?? 1) * 100).toFixed(1)}
                  onChange={(event) => onChange({ ...tariff, compensationFactor: (Number.parseFloat(event.target.value) || 0) / 100 })}
                />
                {!hasInjection && <p className="text-xs text-muted-foreground">não se aplica sem injeção na rede</p>}
              </div>
            </div>
          </div>

          {/* Summary */}
          <div className="rounded-xl bg-green-50 dark:bg-green-900/20 p-4">
            <p className="mb-2 text-sm font-semibold text-foreground">Resumo Tarifario</p>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <span className="text-muted-foreground">Fatura Atual: </span>
                <span className="font-bold text-foreground">
                  R$ {(tariff.currentMonthlyBill || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Teto de economia: </span>
                <span className="font-bold text-green-600 dark:text-green-400">
                  R$ {monthlySavingsCeiling.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Tarifa Ponta: </span>
                <span className="font-medium text-foreground">R$ {peakFinalRate.toFixed(5)}/kWh</span>
              </div>
              <div>
                <span className="text-muted-foreground">Tarifa Fora Ponta: </span>
                <span className="font-medium text-foreground">R$ {offPeakFinalRate.toFixed(5)}/kWh</span>
              </div>
              <div>
                <span className="text-muted-foreground">Diferenca Ponta/FP: </span>
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  R$ {((tariff.peakRate || 0) - (tariff.offPeakRate || 0)).toFixed(2)}/kWh
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Horario Ponta: </span>
                <span className="font-medium text-foreground">
                  {formatTime(tariff.peakHours.start)} - {formatTime(tariff.peakHours.end)}
                </span>
              </div>
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  )
}
