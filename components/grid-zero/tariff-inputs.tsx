"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { TariffConfig, GDType, GridMode, ConsumptionProfile, MonthAgg, MONTH_NAMES } from "@/lib/grid-zero-types"
import { fioBSharePercent, lawFioBSharePercent, postoConsumptionCheck, POSTO_CHECK_TOLERANCE_PERCENT } from "@/lib/bill"
import { fmtNum, fmtFixed } from "@/lib/format"
import { buildYear } from "@/lib/calendar"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useState } from "react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { getFinalTariffRate } from "@/lib/simulation-engine"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { DollarSign, Clock, Info, Scale, AlertTriangle, Receipt } from "lucide-react"
import { readNumber } from "@/lib/number-input"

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
  const gridMode: GridMode = tariff.gridMode === 'net-metering' ? 'net-metering' : 'zero-export'
  const injection = gridMode === 'net-metering'
  const lawShare = lawFioBSharePercent(tariff.gdType ?? 'GD1', referenceYear)
  const appliedShare = fioBSharePercent(tariff, referenceYear)
  const peakFinalRate = getFinalTariffRate(tariff.peakRate, tariff)
  const offPeakFinalRate = getFinalTariffRate(tariff.offPeakRate, tariff)
  const minimumMonthlyBillCost = tariff.minimumMonthlyBillCost ?? 0
  const monthlySavingsCeiling = Math.max(0, tariff.currentMonthlyBill - minimumMonthlyBillCost)
  const referenceMonth = tariff.billReferenceMonth == null ? null : months[tariff.billReferenceMonth - 1]
  const postoCheck = postoConsumptionCheck(tariff, months)
  const estimatedBill = referenceMonth?.billBefore.total ?? (months.length ? months.reduce((sum, month) => sum + month.billBefore.total, 0) / months.length : null)
  const billDifference = estimatedBill !== null && tariff.currentMonthlyBill > 0 ? (estimatedBill - tariff.currentMonthlyBill) / tariff.currentMonthlyBill * 100 : null
  const handleToggle = (enabled: boolean) => {
    onChange({ ...tariff, enabled })
  }

  const handleGDTypeChange = (gdType: GDType) => {
    onChange({ ...tariff, gdType })
  }

  const handleDateChange = (dateStr: string) => {
    if (!dateStr) {
      onChange({ ...tariff, accessRequestDate: undefined })
      return
    }
    
    // Lei 14.300, art. 26: pedido de acesso em até 12 meses da publicação (07/01/2022) fica na regra antiga (GD I).
    // Depois disso, GD II. GD III não depende da data (minigeração acima de 500 kW em autoconsumo remoto ou
    // geração compartilhada) e fica como estava se já estiver escolhido.
    const gdType: GDType = dateStr <= '2023-01-07' ? 'GD1' : tariff.gdType === 'GD3' ? 'GD3' : 'GD2'
    onChange({ ...tariff, accessRequestDate: dateStr, gdType })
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
          Configure as tarifas para análise econômica realista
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
                <Input id="businessDaysPerMonth" type="number" min={0} max={31} value={tariff.businessDaysPerMonth ?? 21} onChange={(event) => onChange({ ...tariff, businessDaysPerMonth: readNumber(event.target.value) })} />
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
                <p className="text-xs text-muted-foreground">Fora da ponta, além de sábados, domingos e dos feriados nacionais da lista da ANEEL: terça-feira de Carnaval, Sexta-feira da Paixão e Corpus Christi (REN ANEEL 1.000/2021). Feriado municipal ou estadual não tira a ponta pela regra da ANEEL; inclua acima só se a distribuidora confirmar.</p>
              </>
            )}
          </section>
          {/* REQUIRED: Current Monthly Bill - HIGHLIGHTED */}
          <div className="space-y-4 rounded-xl border-2 border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-900/20 p-4">
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              <Label className="text-base font-semibold text-foreground">Fatura Atual (OBRIGATÓRIO)</Label>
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
                <Input id="currentBill" type="number" min={0} step={0.01} value={tariff.currentMonthlyBill || ''} onChange={(event) => onChange({ ...tariff, currentMonthlyBill: readNumber(event.target.value) })} placeholder="Informe o valor" className="text-lg font-semibold" />
                <p className="text-xs text-muted-foreground">Base para o teto de economia mensal.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="minimumMonthlyBillCost">Custo fixo mínimo da fatura (R$/mês)</Label>
                <Input id="minimumMonthlyBillCost" type="number" min={0} step={0.01} value={tariff.minimumMonthlyBillCost ?? 0} onChange={(event) => onChange({ ...tariff, minimumMonthlyBillCost: readNumber(event.target.value) })} />
                <p className="text-xs text-muted-foreground">Disponibilidade no grupo B ou demanda mínima faturada no grupo A. Teto atual: R$ {monthlySavingsCeiling.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}.</p>
              </div>
            </div>
            
            {!tariff.currentMonthlyBill && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-100 dark:bg-amber-800/30 p-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4" />
                <span>Informe a fatura atual para cálculos realistas de economia</span>
              </div>
            )}
          </div>

          {/* Consumption by Time Period */}
          <div className="space-y-4 rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-900/20 p-4">
            <Label className="text-base font-semibold text-foreground">Consumo por posto na fatura (opcional, para conferir a carga)</Label>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="peakConsumption">Consumo Ponta (kWh/mês)</Label>
                <Input
                  id="peakConsumption"
                  type="number"
                  min={0}
                  step={1}
                  value={tariff.monthlyPeakConsumption || ''}
                  onChange={(e) => onChange({ ...tariff, monthlyPeakConsumption: readNumber(e.target.value) })}
                  placeholder="5546"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="offPeakConsumption">Consumo Fora Ponta (kWh/mês)</Label>
                <Input
                  id="offPeakConsumption"
                  type="number"
                  min={0}
                  step={1}
                  value={tariff.monthlyOffPeakConsumption || ''}
                  onChange={(e) => onChange({ ...tariff, monthlyOffPeakConsumption: readNumber(e.target.value) })}
                  placeholder="36692"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Total informado: {((tariff.monthlyPeakConsumption || 0) + (tariff.monthlyOffPeakConsumption || 0)).toLocaleString()} kWh/mês
            </p>
            {/* Item 11d: estes dois campos não entram na simulação; a tela compara com a carga simulada. */}
            <p className="text-xs text-muted-foreground">
              Estes valores não mudam a simulação: servem para conferir se a carga da aba Consumo bate com a fatura.
              {postoCheck && ` Carga simulada ${postoCheck.basis === 'reference' && postoCheck.month !== undefined ? `em ${MONTH_NAMES[postoCheck.month]}` : 'na média dos meses'}: ${fmtNum(postoCheck.simulatedPeak, 0)} kWh na ponta e ${fmtNum(postoCheck.simulatedOffPeak, 0)} kWh fora da ponta.`}
            </p>
            {postoCheck && ([['na ponta', postoCheck.peakDiffPercent], ['fora da ponta', postoCheck.offPeakDiffPercent]] as const).map(([posto, diff]) => diff !== null && Math.abs(diff) > POSTO_CHECK_TOLERANCE_PERCENT && (
              <p key={posto} className="text-xs text-amber-600 dark:text-amber-400">
                {`A carga simulada ${posto} fica ${fmtNum(Math.abs(diff), 0)}% ${diff > 0 ? 'acima' : 'abaixo'} da fatura: confira o perfil de carga na aba Consumo.`}
              </p>
            ))}
          </div>

          {/* Peak/Off-Peak Rates - REQUIRED */}
          <div className="space-y-4">
            <Label className="flex items-center gap-2 text-base font-semibold">
              <Clock className="h-4 w-4" />
              Tarifas de Energia (OBRIGATÓRIO)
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
                  onChange={(e) => onChange({ ...tariff, peakRate: readNumber(e.target.value) })}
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
                  onChange={(e) => onChange({ ...tariff, offPeakRate: readNumber(e.target.value) })}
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
                      <Input id="icmsPercent" type="number" min={0} max={99} step={0.1} value={tariff.icmsPercent ?? 0} onChange={(event) => onChange({ ...tariff, icmsPercent: readNumber(event.target.value, { max: 100 }) })} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="pisPercent">PIS (%)</Label>
                      <Input id="pisPercent" type="number" min={0} max={99} step={0.01} value={tariff.pisPercent ?? 0} onChange={(event) => onChange({ ...tariff, pisPercent: readNumber(event.target.value, { max: 100 }) })} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="cofinsPercent">COFINS (%)</Label>
                      <Input id="cofinsPercent" type="number" min={0} max={99} step={0.01} value={tariff.cofinsPercent ?? 0} onChange={(event) => onChange({ ...tariff, cofinsPercent: readNumber(event.target.value, { max: 100 }) })} />
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">Tarifa final = (TE + TUSD) ÷ (1 − (ICMS + PIS + COFINS)). Ponta: R$ {fmtFixed(peakFinalRate, 5)}/kWh; fora ponta: R$ {fmtFixed(offPeakFinalRate, 5)}/kWh.</p>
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
                onChange={(e) => onChange({ ...tariff, demandRate: readNumber(e.target.value) })}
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
                onChange={(e) => onChange({ ...tariff, contractedDemand: readNumber(e.target.value) })}
                placeholder="0"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="cipMonthly">CIP (R$/mês)</Label><Input id="cipMonthly" type="number" min={0} value={tariff.cipMonthly ?? 0} onChange={(event) => onChange({ ...tariff, cipMonthly: readNumber(event.target.value) })} /></div>
            <div className="space-y-2"><Label htmlFor="otherFixedMonthly">Outros fixos (R$/mês)</Label><Input id="otherFixedMonthly" type="number" min={0} value={tariff.otherFixedMonthly ?? 0} onChange={(event) => onChange({ ...tariff, otherFixedMonthly: readNumber(event.target.value) })} /></div>
          </div>
          <Collapsible defaultOpen={false}>
            <div className="rounded-xl border border-border bg-secondary/30 p-3">
              <CollapsibleTrigger asChild><Button type="button" variant="ghost" className="w-full justify-start">Avançado da fatura</Button></CollapsibleTrigger>
              <CollapsibleContent className="grid gap-4 pt-3 md:grid-cols-3">
                <div className="space-y-2"><Label htmlFor="demandTolerancePercent">Tolerância de demanda (%)</Label><Input id="demandTolerancePercent" type="number" min={0} value={tariff.demandTolerancePercent ?? 5} onChange={(event) => onChange({ ...tariff, demandTolerancePercent: readNumber(event.target.value) })} /></div>
                <div className="space-y-2"><Label htmlFor="demandOverrunMultiplier">Multiplicador de ultrapassagem</Label><Input id="demandOverrunMultiplier" type="number" min={0} step="0.1" value={tariff.demandOverrunMultiplier ?? 2} onChange={(event) => onChange({ ...tariff, demandOverrunMultiplier: readNumber(event.target.value) })} /></div>
                <div className="space-y-2"><Label htmlFor="billReferenceMonth">Mês de referência (1–12; vazio = média)</Label><Input id="billReferenceMonth" type="number" min={1} max={12} value={tariff.billReferenceMonth ?? ''} onChange={(event) => onChange({ ...tariff, billReferenceMonth: event.target.value ? readNumber(event.target.value, { max: 12, integer: true }) || null : null })} /></div>
              </CollapsibleContent>
            </div>
          </Collapsible>

          <section className="space-y-3 rounded-xl border border-border p-4" aria-labelledby="bill-review-title">
            <div className="flex items-center justify-between gap-3"><Label id="bill-review-title" className="text-base font-semibold">Conferência da fatura</Label><span className={`text-sm font-medium ${billDifference === null ? 'text-muted-foreground' : Math.abs(billDifference) <= 10 ? 'text-primary' : 'text-amber-600'}`}>{billDifference === null ? '—' : `${billDifference > 0 ? '+' : ''}${fmtFixed(billDifference, 1)}%`}</span></div>
            <div className="grid gap-3 sm:grid-cols-2"><p className="rounded-lg bg-secondary p-3 text-sm">Estimada sem o sistema: <strong>{estimatedBill === null ? '—' : `R$ ${estimatedBill.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`}</strong></p><p className="rounded-lg bg-secondary p-3 text-sm">Informada: <strong>R$ {tariff.currentMonthlyBill.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</strong></p></div>
            {Math.abs(billDifference ?? 0) > 10 && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">A fatura estimada diverge mais de 10% da informada. Confira tarifas e consumo.</p>}
            {referenceMonth && <div className="grid gap-2 text-sm sm:grid-cols-2">{referenceMonth.billBefore.lines.map((line) => <div key={line.key} className="flex justify-between gap-2 border-b border-border py-1"><span>{line.label}</span><span>R$ {line.value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</span></div>)}</div>}
          </section>

          {/* Peak Hours with half-hour support */}
          <div className="space-y-4">
            <Label className="text-base font-semibold">Horário de Ponta</Label>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="peakStart">Início</Label>
                <select
                  id="peakStart"
                  value={tariff.peakHours.start}
                  onChange={(e) => onChange({ 
                    ...tariff, 
                    peakHours: { ...tariff.peakHours, start: readNumber(e.target.value, { max: 24 }) }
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
                    peakHours: { ...tariff.peakHours, end: readNumber(e.target.value, { max: 24 }) }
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
              Ponta: {formatTime(tariff.peakHours.start)} - {formatTime(tariff.peakHours.end)} ({fmtNum((((tariff.peakHours.end - tariff.peakHours.start) % 24) + 24) % 24, 1)} h{Math.abs((((tariff.peakHours.end - tariff.peakHours.start) % 24) + 24) % 24 - 3) > 1e-9 ? '; a ANEEL prevê 3 h' : ''}) | 
              Fora Ponta: {formatTime(tariff.peakHours.end)} - {formatTime(tariff.peakHours.start)}
            </p>
          </div>

          {/* Item 11d: os campos TE e TUSD saíram; não entravam no cálculo. A energia usa as tarifas de ponta e fora
              ponta acima, e o crédito de um posto no outro usa a TE de cada posto, na parte de injeção. */}

          {/* Operação com a rede e Lei 14.300/2022 (item 5) */}
          <div className="space-y-4 rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-900/20 p-4">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <Label className="text-base font-semibold text-foreground">Operação com a rede</Label>
            </div>
            <ToggleGroup type="single" value={gridMode} onValueChange={(value) => value && onChange({ ...tariff, gridMode: value as GridMode })} aria-label="Operação com a rede" className="justify-start">
              <ToggleGroupItem value="zero-export" aria-pressed={gridMode === 'zero-export'}>Grid Zero (sem injeção)</ToggleGroupItem>
              <ToggleGroupItem value="net-metering" aria-pressed={gridMode === 'net-metering'}>Com injeção na rede</ToggleGroupItem>
            </ToggleGroup>
            <p className="text-xs text-muted-foreground">
              {injection
                ? 'A sobra solar que a bateria não guarda vai para a rede e vira crédito: abate o consumo do mesmo posto no mês e, se sobrar, o do outro posto e os meses seguintes (créditos valem 60 meses).'
                : 'A sobra solar que a bateria não guarda é cortada pelo inversor: não há injeção, crédito nem Fio B.'}
            </p>
            {injection && gridExport > 0 && <p className="text-xs text-muted-foreground">Injeção no ano simulado: {fmtNum(gridExport / 1000, 1)} MWh.</p>}

            {injection && <>
              <div className="flex items-center gap-2 pt-2">
                <Label className="text-sm font-semibold text-foreground">Lei 14.300/2022</Label>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info className="h-4 w-4 text-muted-foreground cursor-help" />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-sm">
                    <p className="font-semibold mb-1">Fio B sobre a energia compensada</p>
                    <p className="text-xs">GD I: existente ou com pedido de acesso até 07/01/2023. Sem Fio B até 2045.</p>
                    <p className="text-xs">GD II: pedido de acesso depois disso. Paga 15% do Fio B em 2023, 30% em 2024, 45% em 2025, 60% em 2026, 75% em 2027 e 90% em 2028.</p>
                    <p className="text-xs">GD III: minigeração acima de 500 kW em autoconsumo remoto ou geração compartilhada com titular de 25% ou mais. Paga 100% do Fio B, 40% do Fio A e os encargos P&amp;D, EE e TFSEE até 2028; a conta inclui só o Fio B.</p>
                    <p className="text-xs">De 2029 em diante vale a regra da ANEEL, ainda sem valor; o simulador usa 100% do Fio B.</p>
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
                      {gd === 'GD1' ? 'sem Fio B até 2045' : gd === 'GD2' ? `Fio B ${lawFioBSharePercent('GD2', referenceYear)}% em ${referenceYear}` : 'Fio B 100% e Fio A 40%'}
                    </span>
                  </Label>
                ))}
              </RadioGroup>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="accessDate">Data do Pedido de Acesso</Label>
                  <Input
                    id="accessDate"
                    type="date"
                    value={tariff.accessRequestDate || ''}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="text-sm"
                  />
                  <p className="text-xs text-muted-foreground">Até 07/01/2023 é GD I; depois, GD II. GD III é escolhido à mão.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="fioBSharePercent">Fio B pago sobre a energia compensada (%)</Label>
                  <Input
                    id="fioBSharePercent"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={tariff.fioBSharePercent ?? ''}
                    placeholder={String(lawShare)}
                    onChange={(event) => onChange({ ...tariff, fioBSharePercent: event.target.value === '' ? null : readNumber(event.target.value, { max: 100 }) })}
                  />
                  <p className="text-xs text-muted-foreground">Vazio usa a lei: {fmtNum(lawShare, 0)}% em {referenceYear}. Na conta: {fmtNum(appliedShare, 0)}%.</p>
                </div>
                <div className="space-y-2"><Label htmlFor="fioBRate">TUSD Fio B fora ponta (R$/kWh)</Label><Input id="fioBRate" type="number" min={0} step="0.0001" value={tariff.fioBRate ?? 0} onChange={(event) => onChange({ ...tariff, fioBRate: readNumber(event.target.value) })} /></div>
                <div className="space-y-2"><Label htmlFor="fioBRatePeak">TUSD Fio B ponta (R$/kWh)</Label><Input id="fioBRatePeak" type="number" min={0} step="0.0001" value={tariff.fioBRatePeak ?? ''} placeholder={String(tariff.fioBRate ?? 0)} onChange={(event) => onChange({ ...tariff, fioBRatePeak: event.target.value === '' ? undefined : readNumber(event.target.value) })} /><p className="text-xs text-muted-foreground">Vazio usa a de fora ponta.</p></div>
                <div className="space-y-2"><Label htmlFor="teOffPeak">TE fora ponta (R$/kWh)</Label><Input id="teOffPeak" type="number" min={0} step="0.0001" value={tariff.teOffPeak ?? ''} onChange={(event) => onChange({ ...tariff, teOffPeak: event.target.value === '' ? undefined : readNumber(event.target.value) })} /></div>
                <div className="space-y-2"><Label htmlFor="tePeak">TE ponta (R$/kWh)</Label><Input id="tePeak" type="number" min={0} step="0.0001" value={tariff.tePeak ?? ''} onChange={(event) => onChange({ ...tariff, tePeak: event.target.value === '' ? undefined : readNumber(event.target.value) })} /><p className="text-xs text-muted-foreground">As TE dos dois postos levam o crédito de um posto para o outro (art. 12, § 3º).</p></div>
              </div>
            </>}
          </div>

          {/* Summary */}
          <div className="rounded-xl bg-green-50 dark:bg-green-900/20 p-4">
            <p className="mb-2 text-sm font-semibold text-foreground">Resumo Tarifário</p>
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
                <span className="font-medium text-foreground">R$ {fmtFixed(peakFinalRate, 5)}/kWh</span>
              </div>
              <div>
                <span className="text-muted-foreground">Tarifa Fora Ponta: </span>
                <span className="font-medium text-foreground">R$ {fmtFixed(offPeakFinalRate, 5)}/kWh</span>
              </div>
              <div>
                <span className="text-muted-foreground">Diferença Ponta/FP: </span>
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  R$ {fmtFixed(((tariff.peakRate || 0) - (tariff.offPeakRate || 0)), 2)}/kWh
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Horário Ponta: </span>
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
