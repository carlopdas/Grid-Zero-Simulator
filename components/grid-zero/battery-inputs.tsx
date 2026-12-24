"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { BatteryCatalogEntry, BatteryConfig, BatterySpec } from "@/lib/grid-zero-types"
import { effectiveMinSoc, socBelow, type BatteryLife } from "@/lib/finance"
import { fmtNum, fmtFixed } from "@/lib/format"
import { Battery, Upload, FileText, AlertCircle, Check, Zap, TrendingUp, RotateCcw, ChevronsUpDown, CheckIcon, Link2 } from "lucide-react"
import { BATTERY_CATALOG, readCustomBatteries, saveCustomBattery } from "@/lib/battery-catalog"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useEffect, useMemo, useRef, useState } from "react"
import { readNumber } from "@/lib/number-input"

interface BatteryInputsProps {
  battery: BatteryConfig
  onChange: (battery: BatteryConfig) => void
  initialSocCalculated?: number
  socIterations?: number
  /** Vida da bateria calculada pelo fluxo de caixa (lib/finance.ts): a mesma troca que entra na análise de investimento. */
  life?: BatteryLife
  /** Ponta da aba Tarifa: a descarga com compra da rede segue esse horário (item 11d). */
  peakHours?: { start: number; end: number }
}

export function BatteryInputs({ battery, onChange, initialSocCalculated, socIterations = 0, life, peakHours }: BatteryInputsProps) {
  const hourText = (hour: number) => Number.isInteger(hour) ? `${hour}h` : `${Math.floor(hour)}h${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`
  const peakText = peakHours ? `${hourText(peakHours.start)} às ${hourText(peakHours.end)}` : 'horário da ponta'
  const minimumEffectiveSoc = effectiveMinSoc(battery)
  // Pelo menos 1 unidade, como o motor (item 11).
  const totalCapacity = battery.capacity * Math.max(1, battery.quantity ?? 1)
  const usefulEnergy = totalCapacity * Math.max(0, (battery.maxSoc - minimumEffectiveSoc) / 100)
  const deliveredEnergy = usefulEnergy * Math.sqrt(Math.max(0, battery.efficiency / 100))
  const initialSocBelowMinimum = socBelow(battery.initialSoc, minimumEffectiveSoc)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [parsing, setParsing] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const [customEntries, setCustomEntries] = useState<BatteryCatalogEntry[]>([])
  const [selectedManufacturer, setSelectedManufacturer] = useState('')
  const [modelPickerOpen, setModelPickerOpen] = useState(false)
  const [saveDialogOpen, setSaveDialogOpen] = useState(false)
  const [newModelName, setNewModelName] = useState('')
  const [newManufacturer, setNewManufacturer] = useState('')
  const [newSuggestedSoc, setNewSuggestedSoc] = useState('')
  const [catalogBaseline, setCatalogBaseline] = useState<BatteryConfig | null>(null)
  useEffect(() => {
    const refresh = () => setCustomEntries(readCustomBatteries())
    refresh()
    window.addEventListener('gridzero:battery-catalog:updated', refresh)
    return () => window.removeEventListener('gridzero:battery-catalog:updated', refresh)
  }, [])
  const catalogEntries = useMemo(() => [...BATTERY_CATALOG, ...customEntries], [customEntries])
  const manufacturers = useMemo(() => [...new Set(catalogEntries.map((entry) => entry.manufacturer))].sort(), [catalogEntries])
  const availableModels = useMemo(() => catalogEntries.filter((entry) => entry.manufacturer === selectedManufacturer), [catalogEntries, selectedManufacturer])
  const catalogFields = (config: BatteryConfig) => JSON.stringify({ capacity: config.capacity, chargePower: config.chargePower, dischargePower: config.dischargePower, efficiency: config.efficiency, dod: config.dod, minSoc: config.minSoc, initialSoc: config.initialSoc, cRate: config.cRate, warrantyYears: config.warrantyYears, warrantedCycles: config.warrantedCycles, specs: config.specs })
  const catalogModified = !!catalogBaseline && catalogFields(battery) !== catalogFields(catalogBaseline)

  const applyCatalogEntry = (entry: BatteryCatalogEntry) => {
    const oldSpecs = battery.specs ?? {
      manufacturer: '', model: '', chemistry: '', nominalEnergy: 0, usableEnergy: 0, nominalVoltage: 48,
      voltageRange: { min: 44, max: 56 }, nominalChargeCurrent: 0, maxChargeCurrent: 0,
      nominalDischargeCurrent: 0, maxContinuousDischargeCurrent: 0, pulseDischargeCurrent: 0,
      maxPower: 0, efficiency: 95, dod: 80, cycles: 6000, maxExpansion: 16,
      communication: 'CAN/RS485', operatingTemperature: { min: -10, max: 55 },
    }
    const specs: BatterySpec = {
      ...oldSpecs,
      manufacturer: entry.manufacturer,
      model: entry.model,
      ...(entry.chemistry !== null ? { chemistry: entry.chemistry } : {}),
      ...(entry.nominalEnergy !== null ? { nominalEnergy: entry.nominalEnergy } : {}),
      ...(entry.usableEnergy !== null ? { usableEnergy: entry.usableEnergy } : {}),
      ...(entry.nominalVoltage !== null ? { nominalVoltage: entry.nominalVoltage } : {}),
      ...(entry.efficiency !== null ? { efficiency: entry.efficiency } : {}),
      ...(entry.dod !== null ? { dod: entry.dod } : {}),
      ...(entry.cycles !== null ? { cycles: entry.cycles } : {}),
      ...(entry.chargePower !== null || entry.dischargePower !== null ? { maxPower: Math.max(entry.chargePower ?? 0, entry.dischargePower ?? 0) } : {}),
    }
    const updated: BatteryConfig = {
      ...battery,
      specs,
      ...(entry.nominalEnergy !== null ? { capacity: entry.nominalEnergy } : {}),
      ...(entry.chargePower !== null ? { chargePower: entry.chargePower } : {}),
      ...(entry.dischargePower !== null ? { dischargePower: entry.dischargePower } : {}),
      ...(entry.efficiency !== null ? { efficiency: entry.efficiency } : {}),
      ...(entry.dod !== null ? { dod: entry.dod, minSoc: 100 - entry.dod } : {}),
      ...(entry.cRate !== null ? { cRate: entry.cRate } : {}),
      ...(entry.warrantyCycles !== null ? { warrantedCycles: entry.warrantyCycles } : {}),
      ...(entry.warrantyYears !== null ? { warrantyYears: entry.warrantyYears } : {}),
      ...(entry.suggestedSoc !== null ? { initialSoc: entry.suggestedSoc } : {}),
    }
    onChange(updated)
    setCatalogBaseline(updated)
    setSelectedManufacturer(entry.manufacturer)
    setModelPickerOpen(false)
  }

  const revertCatalogEntry = () => {
    if (!catalogBaseline) return
    onChange({ ...battery, capacity: catalogBaseline.capacity, chargePower: catalogBaseline.chargePower,
      dischargePower: catalogBaseline.dischargePower, efficiency: catalogBaseline.efficiency, dod: catalogBaseline.dod,
      minSoc: catalogBaseline.minSoc, initialSoc: catalogBaseline.initialSoc, cRate: catalogBaseline.cRate,
      warrantyYears: catalogBaseline.warrantyYears, warrantedCycles: catalogBaseline.warrantedCycles,
      specs: catalogBaseline.specs })
  }

  const handleSaveCatalogEntry = () => {
    const maker = newManufacturer.trim()
    const modelName = newModelName.trim()
    if (!maker || !modelName) return
    const specs = battery.specs
    const saved: BatteryCatalogEntry = {
      id: `custom-${crypto.randomUUID()}`, manufacturer: maker, model: modelName,
      chemistry: specs?.chemistry || null, nominalEnergy: specs?.nominalEnergy || battery.capacity || null,
      usableEnergy: specs?.usableEnergy || (usefulEnergy || null), nominalVoltage: specs?.nominalVoltage || null,
      chargePower: battery.chargePower || null, dischargePower: battery.dischargePower || null,
      cRate: battery.cRate ?? null, efficiency: battery.efficiency || null, dod: battery.dod || null,
      cycles: battery.warrantedCycles ?? specs?.cycles ?? null, warrantyCycles: battery.warrantedCycles ?? null,
      warrantyYears: battery.warrantyYears ?? null, suggestedSoc: newSuggestedSoc.trim() ? readNumber(newSuggestedSoc, { max: 100 }) : null,
      sourceName: null, sourceUrl: null, unverified: [
        ...(specs?.chemistry ? [] : ['química']), ...(specs?.nominalVoltage ? [] : ['tensão nominal']),
        ...(specs?.nominalEnergy || battery.capacity ? [] : ['capacidade nominal']), ...(specs?.usableEnergy || usefulEnergy ? [] : ['capacidade útil']),
        ...(battery.chargePower ? [] : ['potência de carga']), ...(battery.dischargePower ? [] : ['potência de descarga']),
        ...(battery.cRate != null ? [] : ['C-rate']), ...(battery.efficiency ? [] : ['eficiência']),
        ...(battery.dod ? [] : ['DOD']), ...(battery.warrantedCycles != null ? [] : ['ciclos']),
        ...(battery.warrantyYears != null || battery.warrantedCycles != null ? [] : ['garantia']), ...(newSuggestedSoc.trim() ? [] : ['SOC sugerido']),
      ],
    }
    const next = saveCustomBattery(saved)
    setCustomEntries(next)
    setSelectedManufacturer(maker)
    setNewModelName('')
    setSaveDialogOpen(false)
    applyCatalogEntry(saved)
  }

  const handleToggle = (enabled: boolean) => {
    onChange({ ...battery, enabled })
  }

  const handlePdfUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    
    setParsing(true)
    setParseError(null)
    
    // Simulate PDF parsing - in production, this would use a PDF parser library
    // For now, we'll show the manual input fields
    setTimeout(() => {
      setParsing(false)
      setParseError("Parser não encontrou dados automáticos. Preencha manualmente abaixo.")
    }, 1500)
  }

  const updateSpecs = (field: keyof BatterySpec, value: string | number) => {
    const currentSpecs = battery.specs || {
      manufacturer: '',
      model: '',
      chemistry: '',
      nominalEnergy: 0,
      usableEnergy: 0,
      nominalVoltage: 48,
      voltageRange: { min: 44, max: 56 },
      nominalChargeCurrent: 0,
      maxChargeCurrent: 0,
      nominalDischargeCurrent: 0,
      maxContinuousDischargeCurrent: 0,
      pulseDischargeCurrent: 0,
      maxPower: 0,
      efficiency: 95,
      dod: 80,
      cycles: 6000,
      maxExpansion: 16,
      communication: 'CAN/RS485',
      operatingTemperature: { min: -10, max: 55 }
    }
    
    onChange({
      ...battery,
      specs: { ...currentSpecs, [field]: value }
    })
  }

  return (
    <Card className="glass-card border-0 animate-fade-in-up">
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg text-foreground">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/20 to-emerald-600/20">
              <Battery className="h-4 w-4 text-emerald-400" />
            </div>
            Dados da Bateria
          </CardTitle>
          <Switch
            checked={battery.enabled}
            onCheckedChange={handleToggle}
          />
        </div>
        <CardDescription className="text-muted-foreground">
          Upload do datasheet PDF ou preencha manualmente
        </CardDescription>
      </CardHeader>
      
      {battery.enabled && (
        <CardContent className="space-y-6">
          {/* PDF Upload */}
          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              onChange={handlePdfUpload}
              className="hidden"
            />
            <Button
              onClick={() => fileInputRef.current?.click()}
              className="btn-gradient w-full rounded-xl"
              disabled={parsing}
            >
              {parsing ? (
                <>
                  <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  Analisando PDF...
                </>
              ) : (
                <>
                  <FileText className="mr-2 h-4 w-4" />
                  Upload Datasheet PDF
                </>
              )}
            </Button>
            
            {parseError && (
              <div className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm">
                <AlertCircle className="mt-0.5 h-4 w-4 text-muted-foreground" />
                <span className="text-muted-foreground">{parseError}</span>
              </div>
            )}
            
            {battery.specs?.manufacturer && (
              <div className="flex items-center gap-2 rounded-lg bg-battery/10 p-3">
                <Check className="h-4 w-4 text-battery" />
                <span className="text-sm font-medium">
                  {battery.specs.manufacturer} - {battery.specs.model}
                </span>
                <Badge variant="secondary" className="ml-auto">
                  {battery.specs.chemistry}
                </Badge>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1 space-y-2">
              <Label htmlFor="battery-manufacturer">Fabricante</Label>
              <Select value={selectedManufacturer} onValueChange={(value) => { setSelectedManufacturer(value); setModelPickerOpen(false) }}>
                <SelectTrigger id="battery-manufacturer" aria-label="Fabricante"><SelectValue placeholder="Selecione um fabricante" /></SelectTrigger>
                <SelectContent>{manufacturers.map((manufacturer) => <SelectItem key={manufacturer} value={manufacturer}>{manufacturer}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="min-w-48 flex-1 space-y-2">
              <Label htmlFor="battery-model">Modelo</Label>
              <Popover open={modelPickerOpen} onOpenChange={setModelPickerOpen}>
                <PopoverTrigger asChild><Button id="battery-model" type="button" variant="outline" role="combobox" aria-expanded={modelPickerOpen} aria-label="Modelo" disabled={!selectedManufacturer} className="w-full justify-between font-normal"><span className="truncate">{battery.specs?.model || 'Selecione um modelo'}</span><ChevronsUpDown aria-hidden="true" /></Button></PopoverTrigger>
                <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Buscar modelo..." aria-label="Buscar modelo" />
                    <CommandList><CommandEmpty>Nenhum modelo encontrado.</CommandEmpty>
                      <CommandGroup>{availableModels.map((entry) => <CommandItem key={entry.id} value={`${entry.model} ${entry.manufacturer}`} onSelect={() => applyCatalogEntry(entry)}>
                        <CheckIcon className={battery.specs?.model === entry.model && battery.specs?.manufacturer === entry.manufacturer ? 'opacity-100' : 'opacity-0'} aria-hidden="true" />
                        <span>{entry.model}</span>{entry.id.startsWith('custom-') && <Badge variant="secondary" className="ml-auto">meu</Badge>}{entry.unverified.length > 0 && <Badge variant="outline">a confirmar</Badge>}
                      </CommandItem>)}</CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
          </div>
          {availableModels.find((entry) => entry.model === battery.specs?.model && entry.manufacturer === battery.specs?.manufacturer)?.unverified.length ? <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">Campos sem confirmação: {availableModels.find((entry) => entry.model === battery.specs?.model && entry.manufacturer === battery.specs?.manufacturer)?.unverified.map((field) => <Badge key={field} variant="outline">{field}: a confirmar</Badge>)}</div> : null}
          {availableModels.find((entry) => entry.model === battery.specs?.model && entry.manufacturer === battery.specs?.manufacturer)?.suggestedSoc != null && <p className="text-xs text-muted-foreground">SOC inicial: sugestão do fabricante</p>}
          {selectedManufacturer === 'Personalizado' && <div className="grid grid-cols-2 gap-4 md:grid-cols-3"><div className="space-y-2"><Label htmlFor="manual-manufacturer">Fabricante manual</Label><Input id="manual-manufacturer" value={battery.specs?.manufacturer ?? ''} onChange={(event) => updateSpecs('manufacturer', event.target.value)} placeholder="Fabricante" /></div><div className="space-y-2"><Label htmlFor="manual-model">Modelo manual</Label><Input id="manual-model" value={battery.specs?.model ?? ''} onChange={(event) => updateSpecs('model', event.target.value)} placeholder="Nome do modelo" /></div><div className="space-y-2"><Label htmlFor="manual-chemistry">Química</Label><Input id="manual-chemistry" value={battery.specs?.chemistry ?? ''} onChange={(event) => updateSpecs('chemistry', event.target.value)} placeholder="Ex.: LFP" /></div><div className="space-y-2"><Label htmlFor="manual-voltage">Tensão nominal (V)</Label><Input id="manual-voltage" type="number" min={0} value={battery.specs?.nominalVoltage || ''} onChange={(event) => updateSpecs('nominalVoltage', readNumber(event.target.value))} /></div><div className="space-y-2"><Label htmlFor="manual-usable-energy">Capacidade útil (kWh)</Label><Input id="manual-usable-energy" type="number" min={0} step={0.1} value={battery.specs?.usableEnergy || ''} onChange={(event) => updateSpecs('usableEnergy', readNumber(event.target.value))} /></div></div>}
          {catalogBaseline && <div className="flex flex-wrap items-center gap-2">{catalogModified && <Badge variant="secondary">modificado</Badge>}<Button type="button" variant="ghost" size="sm" onClick={revertCatalogEntry}><RotateCcw data-icon="inline-start" />voltar ao catálogo</Button></div>}
          <div className="flex justify-end"><Button type="button" variant="outline" size="sm" onClick={() => { setNewManufacturer(battery.specs?.manufacturer ?? ''); setSaveDialogOpen(true) }}>Salvar como novo modelo</Button></div>
          <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
            <DialogContent>
              <DialogHeader><DialogTitle>Salvar como novo modelo</DialogTitle><DialogDescription>Os dados atuais serão salvos neste navegador e incluídos ao exportar o projeto.</DialogDescription></DialogHeader>
              <div className="grid gap-4 py-2"><div className="space-y-2"><Label htmlFor="catalog-new-manufacturer">Fabricante</Label><Input id="catalog-new-manufacturer" value={newManufacturer} onChange={(event) => setNewManufacturer(event.target.value)} /></div><div className="space-y-2"><Label htmlFor="catalog-new-model">Nome do modelo</Label><Input id="catalog-new-model" value={newModelName} onChange={(event) => setNewModelName(event.target.value)} /></div><div className="space-y-2"><Label htmlFor="catalog-new-soc">SOC sugerido pelo fabricante (%)</Label><Input id="catalog-new-soc" type="number" min={0} max={100} value={newSuggestedSoc} onChange={(event) => setNewSuggestedSoc(event.target.value)} placeholder="Opcional" /></div></div>
              <DialogFooter><Button type="button" onClick={handleSaveCatalogEntry} disabled={!newManufacturer.trim() || !newModelName.trim()}>Salvar modelo</Button></DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Energy */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="capacity">Capacidade/Energia (kWh)</Label>
              <Input
                id="capacity"
                type="number"
                min={0}
                step={0.1}
                value={battery.capacity || ''}
                onChange={(e) => onChange({ ...battery, capacity: readNumber(e.target.value) })}
                placeholder="0.00"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="quantity">Quantidade de Baterias</Label>
              <Input
                id="quantity"
                type="number"
                min={1}
                step={1}
                value={battery.quantity ?? 1}
                onChange={(e) => onChange({ ...battery, quantity: readNumber(e.target.value, { integer: true }) })}
                placeholder="1"
              />
            </div>
          </div>
          
          {/* Power */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="chargePower">Potência de Carga (kW)</Label>
              <Input
                id="chargePower"
                type="number"
                min={0}
                step={0.1}
                value={battery.chargePower || ''}
                onChange={(e) => onChange({ ...battery, chargePower: readNumber(e.target.value) })}
                placeholder="0.00"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dischargePower">Potência de Descarga (kW)</Label>
              <Input
                id="dischargePower"
                type="number"
                min={0}
                step={0.1}
                value={battery.dischargePower || ''}
                onChange={(e) => onChange({ ...battery, dischargePower: readNumber(e.target.value) })}
                placeholder="0.00"
              />
            </div>
          </div>
          
          {/* Efficiency & DOD */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="efficiency">Eficiência (%)</Label>
              <Input
                id="efficiency"
                type="number"
                min={0}
                max={100}
                step={0.1}
                value={battery.efficiency || ''}
                onChange={(e) => onChange({ ...battery, efficiency: readNumber(e.target.value, { max: 100 }) })}
                placeholder="95"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dod" className="flex items-center gap-2">DOD - Profundidade de Descarga (%) <Link2 className="size-4 text-muted-foreground" aria-hidden="true" /></Label>
              <Input
                id="dod"
                type="number"
                min={0}
                max={100}
                step={1}
                value={battery.dod || ''}
                onChange={(e) => { const value = readNumber(e.target.value, { max: 100 }); onChange({ ...battery, dod: value, minSoc: 100 - value }) }}
                placeholder="80"
              />
            </div>
          </div>
          
          {/* SOC Limits */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-secondary/30 p-4">
            <Label className="font-medium">SOC inicial</Label>
            <ToggleGroup type="single" value={battery.socMode ?? 'auto'} onValueChange={(value) => value && onChange({ ...battery, socMode: value as 'auto' | 'manual' })} aria-label="Modo do SOC inicial">
              <ToggleGroupItem value="auto" aria-pressed={(battery.socMode ?? 'auto') === 'auto'}>Automático (ciclo estável)</ToggleGroupItem>
              <ToggleGroupItem value="manual" aria-pressed={battery.socMode === 'manual'}>Manual</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              {battery.socMode === 'manual' ? <>
                <Label htmlFor="initialSoc">SOC Inicial manual (%)</Label>
                <Input id="initialSoc" type="number" min={minimumEffectiveSoc} max={battery.maxSoc} step={1} value={battery.initialSoc ?? ''} aria-invalid={initialSocBelowMinimum || battery.initialSoc > battery.maxSoc} className={initialSocBelowMinimum ? 'border-amber-500' : ''} onChange={(e) => onChange({ ...battery, initialSoc: readNumber(e.target.value, { max: 100 }) })} />
                {initialSocBelowMinimum && <p className="text-xs text-amber-700 dark:text-amber-300">SOC inicial {fmtNum(battery.initialSoc, 2)}% abaixo do mínimo efetivo {fmtNum(minimumEffectiveSoc, 2)}%: usando {fmtNum(minimumEffectiveSoc, 2)}%.</p>}
              </> : <div className="rounded-lg bg-secondary p-3"><p className="text-sm font-medium">SOC inicial calculado: {Number.isFinite(initialSocCalculated) ? `${fmtFixed(initialSocCalculated, 1)}%` : 'calculando…'}</p><p className="text-xs text-muted-foreground">{socIterations} iterações até ciclo estável</p></div>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="minSoc">SOC Mínimo (%)</Label>
              <Input
                id="minSoc"
                type="number"
                min={0}
                max={100}
                step={1}
                value={battery.minSoc || ''}
                onChange={(e) => { const value = readNumber(e.target.value, { max: 100 }); onChange({ ...battery, minSoc: value, dod: 100 - value }) }}
                placeholder="20"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="maxSoc">SOC Máximo (%)</Label>
              <Input
                id="maxSoc"
                type="number"
                min={0}
                max={100}
                step={1}
                value={battery.maxSoc ?? 100}
                onChange={(e) => onChange({ ...battery, maxSoc: readNumber(e.target.value, { max: 100 }) })}
                placeholder="100"
              />
            </div>
          </div>

          {/* Summary Card */}
          <div className="rounded-2xl bg-secondary p-4 backdrop-blur-sm">
            <p className="mb-2 text-sm font-medium text-foreground">Capacidade Total do Sistema</p>
            <p className="gradient-value text-2xl font-bold">
              {fmtFixed(((battery.capacity || 0) * (battery.quantity || 1)), 1)} kWh
            </p>
            <p className="text-xs text-muted-foreground">
              {battery.quantity || 1} x {fmtNum(battery.capacity || 0, 2)} kWh = {fmtFixed(((battery.capacity || 0) * (battery.quantity || 1)), 1)} kWh total
            </p>
          </div>

          <div className="grid gap-3 rounded-xl border border-border bg-secondary/30 p-4 sm:grid-cols-3">
            <div><p className="text-xs text-muted-foreground">Energia útil</p><p className="font-semibold">{Number.isFinite(usefulEnergy) ? `${fmtFixed(usefulEnergy, 1)} kWh` : '—'}</p></div>
            <div><p className="text-xs text-muted-foreground">Energia entregue</p><p className="font-semibold">{Number.isFinite(deliveredEnergy) ? `${fmtFixed(deliveredEnergy, 1)} kWh` : '—'}</p></div>
            <div><p className="text-xs text-muted-foreground">Total instalado</p><p className="font-semibold">Total: {fmtFixed(((battery.specs?.usableEnergy ?? battery.capacity * Math.max(0, (battery.maxSoc - minimumEffectiveSoc) / 100)) * Math.max(1, battery.quantity ?? 1)), 1)} kWh · {fmtFixed((battery.chargePower * Math.max(1, battery.quantity ?? 1)), 1)} kW</p></div>
          </div>

          <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="battery-life-title">
            <p id="battery-life-title" className="text-sm font-medium text-muted-foreground">Vida útil e custo</p>
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-2"><Label htmlFor="warrantedCycles">Ciclos garantidos</Label><Input id="warrantedCycles" type="number" min={1} value={battery.warrantedCycles ?? 6000} onChange={(event) => onChange({ ...battery, warrantedCycles: readNumber(event.target.value, { integer: true }) })} /></div>
              <div className="space-y-2"><Label htmlFor="warrantyYears">Garantia (anos)</Label><Input id="warrantyYears" type="number" min={0} value={battery.warrantyYears ?? ''} onChange={(event) => onChange({ ...battery, warrantyYears: event.target.value ? readNumber(event.target.value) : undefined })} /></div>
              <div className="space-y-2"><Label htmlFor="endOfLifeCapacity">Capacidade no fim da vida (%)</Label><Input id="endOfLifeCapacity" type="number" min={1} max={100} value={battery.endOfLifeCapacity ?? 70} onChange={(event) => onChange({ ...battery, endOfLifeCapacity: readNumber(event.target.value, { max: 100 }) })} /></div>
              <div className="space-y-2"><Label htmlFor="cRate">C-rate</Label><Input id="cRate" type="number" min={0} step="0.1" value={battery.cRate ?? 0.5} onChange={(event) => onChange({ ...battery, cRate: readNumber(event.target.value) })} /></div>
            </div>
            {/* Item 11d: garantia e C-rate não entram no cálculo; o texto diz para que servem. */}
            <p className="text-xs text-muted-foreground">Garantia (anos) e C-rate são dados do fabricante. A troca da bateria segue os ciclos garantidos e o modo de troca, e a simulação usa as potências de carga e de descarga informadas; o C-rate só serve para conferir essas potências.</p>
            <div className="flex flex-wrap items-center justify-between gap-3"><Label>Modo de troca</Label><ToggleGroup type="single" value={battery.replacementMode ?? 'cycles'} onValueChange={(value) => value && onChange({ ...battery, replacementMode: value as 'cycles' | 'fixed' })} aria-label="Modo de troca da bateria"><ToggleGroupItem value="cycles" aria-pressed={(battery.replacementMode ?? 'cycles') === 'cycles'}>Por ciclos</ToggleGroupItem><ToggleGroupItem value="fixed" aria-pressed={battery.replacementMode === 'fixed'}>Intervalo fixo</ToggleGroupItem></ToggleGroup></div>
            <div className="rounded-lg bg-secondary p-3 text-sm">Ciclos/ano estimados: {life && usefulEnergy > 0 ? fmtNum(life.cyclesPerYear, 1) : '—'} · perda: {life && usefulEnergy > 0 ? fmtNum(life.lossPercentPerYear, 2) : '—'}%/ano · vida: {life ? `${fmtNum(life.lifeYears, 1)} anos (${life.limitedBy === 'cycles' ? 'pelos ciclos garantidos' : life.limitedBy === 'fixed' ? 'intervalo fixo, na aba Econômico' : 'pela vida máxima, na aba Econômico'})` : '—'}. Os anos de troca e o valor residual estão na análise de investimento.</div>
          </section>

          {/* Item 11e (M2): sem compra da rede, a bateria pode guardar o sol para a ponta. Desligado por padrão. */}
          {!(battery.arbitrageEnabled && (battery.arbitrageStrategy || 'auto_optimization') !== 'solar_only') && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-border p-4">
              <div className="space-y-1">
                <Label htmlFor="solarForPeak" className="text-sm font-medium">Guardar o sol para a ponta</Label>
                <p className="text-xs text-muted-foreground">Nos dias com ponta ({peakText}), a bateria guarda a sobra solar e só descarrega na ponta. Nos dias sem ponta, descarrega sempre que a carga precisa. Sem tarifa ligada não há ponta, e a opção não muda nada. Compare com a opção desligada: em parte dos casos a fatura sobe, porque a bateria deixa de atender a noite e a manhã dos dias com ponta, porque o gerador cobre fora da ponta o que ela guarda, ou porque ela fica cheia e corta sol.</p>
              </div>
              <Switch id="solarForPeak" checked={battery.solarForPeak ?? false} onCheckedChange={(checked) => onChange({ ...battery, solarForPeak: checked })} />
            </div>
          )}

          {/* Arbitrage Section */}
          <div className="space-y-4 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-900/20 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <Label className="text-base font-semibold text-foreground">Arbitragem de Tarifa</Label>
              </div>
              <Switch
                checked={battery.arbitrageEnabled || false}
                onCheckedChange={(enabled) => onChange({ ...battery, arbitrageEnabled: enabled })}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Comprar energia da rede fora ponta (tarifa baixa) e descarregar na ponta (tarifa alta)
            </p>
            
            {battery.arbitrageEnabled && (
              <div className="space-y-4 pt-2">
                <div className="space-y-3">
                  <Label className="font-semibold">Estratégia de Operação da Bateria</Label>
                  <RadioGroup
                    value={battery.arbitrageStrategy || 'auto_optimization'}
                    onValueChange={(v) => onChange({ ...battery, arbitrageStrategy: v as 'auto_optimization' | 'solar_only' | 'arbitrage_only' })}
                    className="space-y-3"
                  >
                    <div className="flex items-start space-x-3 rounded-lg border border-green-200 dark:border-green-900/50 bg-green-50 dark:bg-green-900/20 p-3">
                      <RadioGroupItem value="auto_optimization" id="auto_optimization" className="mt-1" />
                      <div>
                        <Label htmlFor="auto_optimization" className="text-sm font-medium cursor-pointer text-green-700 dark:text-green-400">
                          Otimização Automática (Recomendado)
                        </Label>
                        <p className="text-xs text-muted-foreground mt-1">
                          Bateria carrega fora ponta (comprando da rede) e descarrega na ponta. 
                          Também armazena excesso solar. Maximiza economia financeira.
                        </p>
                      </div>
                    </div>
                    
                    <div className="flex items-start space-x-3 rounded-lg border border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-900/20 p-3">
                      <RadioGroupItem value="solar_only" id="solar_only" className="mt-1" />
                      <div>
                        <Label htmlFor="solar_only" className="text-sm font-medium cursor-pointer text-blue-700 dark:text-blue-400">
                          Apenas Autoconsumo Solar
                        </Label>
                        <p className="text-xs text-muted-foreground mt-1">
                          Bateria carrega APENAS com excesso de geração solar. 
                          Descarrega para autoconsumo a qualquer hora. Não compra da rede.
                        </p>
                      </div>
                    </div>
                    
                    <div className="flex items-start space-x-3 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-900/20 p-3">
                      <RadioGroupItem value="arbitrage_only" id="arbitrage_only" className="mt-1" />
                      <div>
                        <Label htmlFor="arbitrage_only" className="text-sm font-medium cursor-pointer text-amber-700 dark:text-amber-400">
                          Apenas Arbitragem
                        </Label>
                        <p className="text-xs text-muted-foreground mt-1">
                          Bateria carrega da rede fora ponta e descarrega integralmente na ponta. 
                          Ignora autoconsumo. Não recomendado com FV.
                        </p>
                      </div>
                    </div>
                  </RadioGroup>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="arbitrageMinSoc">SOC Mínimo Reservado para Emergências (%)</Label>
                  <Input
                    id="arbitrageMinSoc"
                    type="number"
                    min={0}
                    max={50}
                    step={1}
                    value={battery.arbitrageMinSoc ?? 10}
                    onChange={(e) => onChange({ ...battery, arbitrageMinSoc: readNumber(e.target.value, { max: 100 }) })}
                    placeholder="10"
                  />
                  <p className="text-xs text-muted-foreground">
                    Reserva de emergência: com a arbitragem ligada, a bateria não descarrega abaixo deste nível.
                  </p>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="arbitrageDailyLimit">Limite de Compra da Rede por Dia (kWh)</Label>
                  <Input
                    id="arbitrageDailyLimit"
                    type="number"
                    min={0}
                    step={10}
                    value={battery.arbitrageDailyLimit ?? 0}
                    onChange={(e) => onChange({ ...battery, arbitrageDailyLimit: readNumber(e.target.value) })}
                    placeholder="0 = sem limite"
                  />
                  <p className="text-xs text-muted-foreground">
                    0 = sem limite. Limita quanta energia pode ser comprada da rede para carregar a bateria por dia.
                  </p>
                </div>
                
                {/* Charge/Discharge Windows */}
                <div className="space-y-4 rounded-lg border border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-900/20 p-4">
                  <p className="font-semibold text-blue-700 dark:text-blue-400">Janelas de Operação</p>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="chargeWindowStart">Início Carregamento (Fora Ponta)</Label>
                      <Input
                        id="chargeWindowStart"
                        type="number"
                        min={0}
                        max={24}
                        step={0.5}
                        value={battery.chargeWindowStart ?? 21}
                        onChange={(e) => onChange({ ...battery, chargeWindowStart: readNumber(e.target.value, { max: 24 }) })}
                        placeholder="21"
                      />
                      <p className="text-xs text-muted-foreground">
                        Ex: 21.5 = 21:30
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="chargeWindowEnd">Fim Carregamento</Label>
                      <Input
                        id="chargeWindowEnd"
                        type="number"
                        min={0}
                        max={24}
                        step={0.5}
                        value={battery.chargeWindowEnd ?? 18}
                        onChange={(e) => onChange({ ...battery, chargeWindowEnd: readNumber(e.target.value, { max: 24 }) })}
                        placeholder="18"
                      />
                      <p className="text-xs text-muted-foreground">
                        Ex: 17.5 = 17:30
                      </p>
                    </div>
                  </div>
                  
                  {/* Item 11d: a janela de descarga não entrava no motor, que descarrega na ponta da tarifa. Os campos saíram;
                      fica dito qual horário vale. */}
                  <p className="text-sm text-muted-foreground">
                    Descarga: na ponta da aba Tarifa ({peakText}, nos dias úteis). Em Apenas Autoconsumo Solar, a bateria descarrega sempre que a carga precisa.
                  </p>
                  
                  <div className="space-y-2">
                    <Label htmlFor="targetSocAtPeakStart">SOC Alvo no Início da Ponta (%)</Label>
                    <Input
                      id="targetSocAtPeakStart"
                      type="number"
                      min={50}
                      max={100}
                      step={5}
                      value={battery.targetSocAtPeakStart ?? 95}
                      onChange={(e) => onChange({ ...battery, targetSocAtPeakStart: readNumber(e.target.value, { max: 100 }) })}
                      placeholder="95"
                    />
                    <p className="text-xs text-muted-foreground">
                      A bateria tenta chegar a este SOC antes do início da ponta.
                    </p>
                  </div>
                </div>
                
                {/* Cost per kWh for marginal analysis */}
                <div className="space-y-2">
                  <Label htmlFor="costPerKwh">Custo por kWh de Bateria (R$/kWh)</Label>
                  <Input
                    id="costPerKwh"
                    type="number"
                    min={0}
                    step={100}
                    value={battery.costPerKwh ?? 1500}
                    onChange={(e) => onChange({ ...battery, costPerKwh: readNumber(e.target.value) })}
                    placeholder="1500"
                  />
                  <p className="text-xs text-muted-foreground">
                    Custo unitário da bateria para cálculo de retorno marginal
                  </p>
                </div>
                
                {/* Strategy explanation */}
                <div className="rounded-lg bg-secondary p-3 text-xs text-muted-foreground">
                  <p className="font-medium text-foreground mb-2">Como funciona:</p>
                  <ul className="space-y-1 list-disc list-inside">
                    <li><strong>Janela de carga ({hourText(battery.chargeWindowStart ?? 21)} às {hourText(battery.chargeWindowEnd ?? 18)}):</strong> a bateria carrega da rede fora da ponta, exceto em Apenas Autoconsumo Solar.</li>
                    <li><strong>Ponta ({peakText}, dias úteis):</strong> a bateria descarrega e evita a tarifa de ponta.</li>
                    <li><strong>Solar:</strong> a sobra é guardada na bateria, exceto em Apenas Arbitragem.</li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      )}
    </Card>
  )
}
