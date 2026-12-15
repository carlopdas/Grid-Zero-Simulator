"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { TariffConfig, GDType, GD_COMPENSATION_TABLE } from "@/lib/grid-zero-types"
import { getFinalTariffRate } from "@/lib/simulation-engine"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { DollarSign, Clock, Info, Scale, AlertTriangle, Receipt } from "lucide-react"

interface TariffInputsProps {
  tariff: TariffConfig
  onChange: (tariff: TariffConfig) => void
  gridExport?: number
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

export function TariffInputs({ tariff, onChange, gridExport = 0 }: TariffInputsProps) {
  const calculateWithTaxes = tariff.calculateWithTaxes ?? false
  const totalTaxPercent = (tariff.icmsPercent ?? 0) + (tariff.pisPercent ?? 0) + (tariff.cofinsPercent ?? 0)
  const hasInjection = gridExport > 0
  const peakFinalRate = getFinalTariffRate(tariff.peakRate, tariff)
  const offPeakFinalRate = getFinalTariffRate(tariff.offPeakRate, tariff)
  const minimumMonthlyBillCost = tariff.minimumMonthlyBillCost ?? 0
  const monthlySavingsCeiling = Math.max(0, tariff.currentMonthlyBill - minimumMonthlyBillCost)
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
                  <p className="font-semibold mb-1">Teto de Economia</p>
                  <p className="text-xs">O teto mensal de economia é a fatura atual menos o custo fixo mínimo informado.</p>
                </TooltipContent>
              </Tooltip>
            </div>
            
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="currentBill" className="font-semibold">Valor da última fatura (R$/mês)</Label>
                <Input id="currentBill" type="number" min={0} step={0.01} value={tariff.currentMonthlyBill || ''} onChange={(event) => onChange({ ...tariff, currentMonthlyBill: Number.parseFloat(event.target.value) || 0 })} placeholder="40625.60" className="text-lg font-semibold" />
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
                  placeholder="2.74733"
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
                  placeholder="0.52568"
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
                placeholder="135"
              />
            </div>
          </div>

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
