"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { GenerationData, MONTH_NAMES, SOLAR_HOURS, DEFAULT_MONTHLY_IRRADIANCE } from "@/lib/grid-zero-types"
import { Sun, Upload, Edit3, Calendar, Sparkles } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import Papa from "papaparse"
import { readNumber } from "@/lib/number-input"
import { averageDayCurve, daysInMonths, DEFAULT_LATITUDE, parseGenerationRows, parseLatitude, resolveGeneration, withGenerationTotals } from "@/lib/generation"
import { isOldExcel, isXlsx, readXlsxRecords } from "@/lib/spreadsheet"
import { fmtFixed } from "@/lib/format"

interface GenerationInputsProps {
  generation: GenerationData
  onChange: (generation: GenerationData) => void
  // Ano simulado (fevereiro com 28 ou 29 dias), para a aba mostrar os mesmos totais que o motor usa.
  referenceYear?: number
}

export function GenerationInputs({ generation, onChange, referenceYear }: GenerationInputsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  // Toda mudança passa por aqui: os totais guardados (geração de cada mês, do ano e média) saem da mesma conta que o
  // motor usa (lib/generation.ts, item 11c). Assim, trocar o modo da geração recalcula tudo.
  const commit = (next: GenerationData) => onChange(withGenerationTotals(next, referenceYear))
  const resolved = resolveGeneration(generation, referenceYear)
  // Sem curva dada pelo usuário, o editor parte da curva média da geração calculada, não de uma curva guardada que a
  // tela gerava sozinha.
  const dayCurve = resolved.importedMissing ? averageDayCurve(resolved, referenceYear) : generation.hourlyGeneration
  const latitudeText = (value: number | undefined) => (value === undefined ? '' : String(value).replace('.', ','))
  const [latitudeDraft, setLatitudeDraft] = useState(latitudeText(generation.latitude))
  useEffect(() => {
    if (parseLatitude(latitudeDraft) !== generation.latitude) setLatitudeDraft(latitudeText(generation.latitude))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation.latitude])
  const changeLatitude = (text: string) => {
    setLatitudeDraft(text)
    const value = parseLatitude(text)
    if (value === undefined || Number.isFinite(value)) commit({ ...generation, latitude: value })
  }
  const [showManualTable, setShowManualTable] = useState(false)

  const defaultLosses = { temperature: 8, soiling: 2, dcCabling: 1.5, acCabling: 1, inverter: 2, mismatch: 1, shading: 0, availability: 0.5 }
  const losses = generation.losses ?? defaultLosses
  const detailedPR = Object.values(losses).reduce((value, loss) => value * (1 - loss / 100), 1) * 100
  const inputMode = generation.inputMode ?? (generation.mode === 'manual' ? 'imported' : 'calculated')
  const generationAnnual = resolved.annualKwh
  const specificYield = inputMode === 'manual' || generation.installedPower <= 0 ? null : generationAnnual / generation.installedPower

  // Os totais (geração de cada mês, do ano e média) não são calculados aqui: commit() os recalcula pela conta única.
  // Os modos calculado e manual também não mexem na curva de um dia (hourlyGeneration), que é da curva importada.
  const setLossMode = (mode: 'pr' | 'detailed') => {
    if (mode === 'pr') { commit({ ...generation, lossMode: mode }); return }
    commit({ ...generation, lossMode: mode, losses, performanceRatio: detailedPR })
  }

  const changeLoss = (key: keyof typeof defaultLosses, value: number) => {
    const nextLosses = { ...losses, [key]: Math.max(0, Math.min(100, value)) }
    const pr = Object.values(nextLosses).reduce((product, loss) => product * (1 - loss / 100), 1) * 100
    commit({ ...generation, lossMode: 'detailed', losses: nextLosses, performanceRatio: pr })
  }

  const updateManualGeneration = (month: number, value: number) => {
    const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    const source = generation.manualMode === 'daily' ? [...(generation.manualDailyKwh ?? Array(12).fill(0))] : [...(generation.manualMonthlyKwh ?? generation.monthlyGeneration)]
    source[month] = Math.max(0, value)
    const monthly = generation.manualMode === 'daily' ? source.map((daily, index) => daily * days[index]) : source
    commit({ ...generation, inputMode: 'manual', manualMonthlyKwh: generation.manualMode === 'monthly' ? source : monthly, manualDailyKwh: generation.manualMode === 'daily' ? source : generation.manualDailyKwh, monthlyGeneration: monthly, annualGeneration: monthly.reduce((sum, item) => sum + item, 0), monthlyAverage: monthly.reduce((sum, item) => sum + item, 0) / 12 })
  }

  const handleIrradianceModeChange = (mode: 'annual' | 'monthly') => {
    if (mode === 'monthly' && generation.irradiance.monthlyValues.every(v => v === generation.irradiance.annualAverage)) {
      // Começa com os valores sazonais padrão
      const monthlyVals = [...DEFAULT_MONTHLY_IRRADIANCE]
      const avg = monthlyVals.reduce((a, b) => a + b, 0) / 12
      commit({ ...generation, irradiance: { mode, annualAverage: avg, monthlyValues: monthlyVals } })
    } else {
      commit({ ...generation, irradiance: { ...generation.irradiance, mode } })
    }
  }

  const handleAnnualIrradianceChange = (value: number) => {
    commit({ ...generation, irradiance: { ...generation.irradiance, annualAverage: value } })
  }

  const handleMonthlyIrradianceChange = (month: number, value: number) => {
    const newMonthly = [...generation.irradiance.monthlyValues]
    newMonthly[month] = value
    const filledMonths = newMonthly.filter(v => v > 0)
    const average = filledMonths.length > 0 ? filledMonths.reduce((a, b) => a + b, 0) / filledMonths.length : 0
    commit({ ...generation, irradiance: { ...generation.irradiance, monthlyValues: newMonthly, annualAverage: average } })
  }

  const handleGenerationModeChange = (mode: 'synthetic' | 'manual') => {
    commit({ ...generation, mode, inputMode: mode === 'manual' ? 'imported' : 'calculated' })
  }

  // Editar a curva de um dia troca a série do ano importada por essa curva, repetida em todos os dias.
  const handleManualHourChange = (hour: number, value: number) => {
    const newHourly = [...dayCurve]
    newHourly[hour] = value
    commit({ ...generation, mode: 'manual', inputMode: 'imported', hourlyGeneration: newHourly, dayCurveFromUser: true, importedHourlyKwh: undefined })
  }

  const handlePowerChange = (value: number) => {
    commit({ ...generation, installedPower: value })
  }

  const handlePRChange = (value: number) => {
    commit({ ...generation, performanceRatio: value })
  }

  // Curva importada (item 11c, M6). Com o ano inteiro no arquivo (8.760 ou 8.784 horas, com data ou em ordem a partir
  // de 1º/1 0 h), a série é usada hora a hora. Com menos horas, vira a curva média de um dia, como antes, e a tela diz isso.
  const [importNote, setImportNote] = useState<string | null>(null)
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    // Mesmo arquivo de novo também dispara a importação.
    event.target.value = ''
    const acceptRows = (data: Record<string, string>[]) => {
      const parsed = parseGenerationRows(data)
      if (parsed.repeatedHours) {
        setImportNote('O arquivo tem mais de uma linha para a mesma hora, ou horas quebradas em minutos (dados de 15 minutos, por exemplo). Nada foi importado: use um valor por hora, em kWh.')
        return
      }
      if (parsed.series) {
        const series = parsed.series
        const days = series.length / 24
        const averageDay = Array.from({ length: 24 }, (_, hour) => Array.from({ length: days }, (_, d) => series[d * 24 + hour]).reduce((a, b) => a + b, 0) / days)
        setImportNote(`Ano inteiro importado: ${series.length.toLocaleString('pt-BR')} horas, usadas hora a hora.`)
        commit({ ...generation, mode: 'manual', inputMode: 'imported', importedHourlyKwh: series, hourlyGeneration: averageDay, dayCurveFromUser: true })
        return
      }
      setImportNote(parsed.rows > 0 ? `${parsed.rows.toLocaleString('pt-BR')} linhas importadas: sem o ano inteiro, o simulador usa a média de cada hora como a curva de todos os dias.` : 'Nenhuma linha com hora e geração foi encontrada no arquivo.')
      if (parsed.rows === 0) return
      commit({ ...generation, mode: 'manual', inputMode: 'imported', hourlyGeneration: parsed.averageDay, dayCurveFromUser: true, importedHourlyKwh: undefined })
    }
    // Item 11d: o botão aceitava .xlsx mas só lia CSV. Agora a primeira aba da planilha é lida (lib/spreadsheet.ts),
    // com as mesmas colunas do CSV; células de data e hora do Excel valem como data e hora.
    if (isOldExcel(file.name)) {
      setImportNote('Arquivos .xls (Excel 97-2003) não são lidos: salve a planilha como .xlsx ou .csv.')
      return
    }
    if (isXlsx(file.name)) {
      try {
        acceptRows(await readXlsxRecords(await file.arrayBuffer()))
      } catch {
        setImportNote('Não foi possível ler a planilha. Use a primeira aba, com as colunas hora e geração (kWh), e data para o ano inteiro.')
      }
      return
    }
    Papa.parse<Record<string, string>>(file, { header: true, complete: (results) => acceptRows(results.data) })
  }

  return (
    <Card className="glass-card border-0 animate-fade-in-up">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg text-foreground">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-600/20">
            <Sun className="h-4 w-4 text-amber-400" />
          </div>
          Dados Fotovoltaicos
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          Configure a potência instalada e dados de irradiância
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-secondary/30 p-4">
          <Label className="font-medium">Fonte de geração</Label>
          <ToggleGroup type="single" value={inputMode} onValueChange={(value) => value && commit({ ...generation, inputMode: value as 'calculated' | 'manual' | 'imported', ...(value === 'imported' ? { mode: 'manual' as const } : value === 'calculated' ? { mode: 'synthetic' as const } : {}), ...(value === 'manual' && !generation.manualMonthlyKwh ? { manualMonthlyKwh: resolved.monthlyKwh } : {}) })} aria-label="Modo de entrada da geração">
            <ToggleGroupItem value="calculated" aria-pressed={inputMode === 'calculated'}>Calculada</ToggleGroupItem>
            <ToggleGroupItem value="manual" aria-pressed={inputMode === 'manual'}>Manual</ToggleGroupItem>
            <ToggleGroupItem value="imported" aria-pressed={inputMode === 'imported'}>Curva importada</ToggleGroupItem>
          </ToggleGroup>
        </div>
        {(inputMode !== 'imported' || resolved.importedMissing) && <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="latitude">Latitude do local (graus, sul negativo)</Label>
            <Input id="latitude" type="text" inputMode="decimal" value={latitudeDraft} onChange={(event) => changeLatitude(event.target.value)} onBlur={() => setLatitudeDraft(latitudeText(generation.latitude))} placeholder={String(DEFAULT_LATITUDE)} />
          </div>
          <p className="text-xs text-muted-foreground sm:self-end">A latitude dá o nascer e o pôr do sol de cada mês na curva do dia, com o meio-dia solar às 12 h. Sem latitude, o simulador usa {DEFAULT_LATITUDE}°. A energia de cada mês não muda com ela.</p>
        </div>}
        {inputMode === 'manual' && <section className="flex flex-col gap-4 rounded-xl border border-border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-medium">Geração manual mensal</p><ToggleGroup type="single" value={generation.manualMode ?? 'monthly'} onValueChange={(value) => value && commit({ ...generation, manualMode: value as 'monthly' | 'daily' })} aria-label="Unidade de geração manual"><ToggleGroupItem value="monthly" aria-pressed={(generation.manualMode ?? 'monthly') === 'monthly'}>Média mensal (kWh/mês)</ToggleGroupItem><ToggleGroupItem value="daily" aria-pressed={generation.manualMode === 'daily'}>Média diária (kWh/dia)</ToggleGroupItem></ToggleGroup></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">{MONTH_NAMES.map((month, index) => <div key={month} className="flex flex-col gap-1"><Label htmlFor={`manual-generation-${index}`}>{month}</Label><Input id={`manual-generation-${index}`} type="number" min={0} step="0.1" value={generation.manualMode === 'daily' ? generation.manualDailyKwh?.[index] ?? 0 : generation.manualMonthlyKwh?.[index] ?? generation.monthlyGeneration[index] ?? 0} onChange={(event) => updateManualGeneration(index, readNumber(event.target.value))} /></div>)}</div>
          <p className="text-xs text-muted-foreground">No modo manual, potência FV e PR não alteram os totais mensais.</p>
        </section>}
        {/* System Power */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="installed">Potência Instalada (kWp)</Label>
            <Input
              id="installed"
              type="number"
              min={0}
              step={0.1}
              value={generation.installedPower || ''}
              onChange={(e) => handlePowerChange(readNumber(e.target.value))}
              placeholder="Ex: 15"
              className="text-lg font-medium"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pr">Performance Ratio (%)</Label>
            <Input id="pr" type="number" min={0} max={100} step={0.1} value={generation.lossMode === 'detailed' ? detailedPR.toFixed(1) : generation.performanceRatio || ''} onChange={(e) => handlePRChange(readNumber(e.target.value, { max: 100 }))} disabled={generation.lossMode === 'detailed'} className="text-lg font-medium" />
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2"><Label htmlFor="inverterAcPowerKw">Potência do inversor (kW CA)</Label><Input id="inverterAcPowerKw" type="number" min={0} step="0.1" value={generation.inverterAcPowerKw ?? 0} onChange={(event) => commit({ ...generation, inverterAcPowerKw: readNumber(event.target.value) })} /><p className="text-xs text-muted-foreground">0 usa o limite percentual do projeto (100% da potência instalada por padrão).</p></div>
          <div className="space-y-2"><Label htmlFor="moduleDegradationFirstYear">Degradação no 1º ano (%)</Label><Input id="moduleDegradationFirstYear" type="number" min={0} max={100} step="0.1" value={generation.moduleDegradationFirstYear ?? 2} onChange={(event) => commit({ ...generation, moduleDegradationFirstYear: readNumber(event.target.value, { max: 100 }) })} /></div>
          <div className="space-y-2"><Label htmlFor="moduleDegradationAnnual">Degradação anual (%)</Label><Input id="moduleDegradationAnnual" type="number" min={0} max={100} step="0.1" value={generation.moduleDegradationAnnual ?? 0.5} onChange={(event) => commit({ ...generation, moduleDegradationAnnual: readNumber(event.target.value, { max: 100 }) })} /></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3"><Label>Modelagem de perdas</Label><ToggleGroup type="single" value={generation.lossMode ?? 'pr'} onValueChange={(value) => value && setLossMode(value as 'pr' | 'detailed')} aria-label="Modo de perdas FV"><ToggleGroupItem value="pr" aria-pressed={(generation.lossMode ?? 'pr') === 'pr'}>PR único</ToggleGroupItem><ToggleGroupItem value="detailed" aria-pressed={generation.lossMode === 'detailed'}>Perdas detalhadas</ToggleGroupItem></ToggleGroup></div>
        {generation.lossMode === 'detailed' && <div className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-2 md:grid-cols-4">{(Object.keys(defaultLosses) as (keyof typeof defaultLosses)[]).map((key) => <div key={key} className="space-y-1"><Label htmlFor={`loss-${key}`} className="capitalize">{key === 'dcCabling' ? 'Cabeamento CC' : key === 'acCabling' ? 'Cabeamento CA' : key === 'soiling' ? 'Sujidade' : key === 'inverter' ? 'Inversor' : key === 'availability' ? 'Disponibilidade' : key === 'temperature' ? 'Temperatura' : key === 'mismatch' ? 'Mismatch' : 'Sombreamento'} (%)</Label><Input id={`loss-${key}`} type="number" min={0} max={100} step="0.1" value={losses[key]} onChange={(event) => changeLoss(key, readNumber(event.target.value))} /></div>)}</div>}

        {/* Irradiance */}
        <div className="space-y-4">
          <Label className="text-base font-semibold">Irradiância</Label>
          <Tabs 
            value={generation.irradiance.mode} 
            onValueChange={(v) => handleIrradianceModeChange(v as 'annual' | 'monthly')}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="annual" className="gap-2">
                <Sun className="h-4 w-4" />
                Média Anual
              </TabsTrigger>
              <TabsTrigger value="monthly" className="gap-2">
                <Calendar className="h-4 w-4" />
                Por Mês
              </TabsTrigger>
            </TabsList>
            
            <TabsContent value="annual" className="pt-4">
              <div className="space-y-2">
                <Label htmlFor="annualIrr">Irradiância Média Anual (kWh/m²/dia)</Label>
                <Input
                  id="annualIrr"
                  type="number"
                  min={0}
                  step={0.1}
                  value={generation.irradiance.annualAverage || ''}
                  onChange={(e) => handleAnnualIrradianceChange(readNumber(e.target.value))}
                  placeholder="Ex: 5.2"
                  className="text-lg font-medium"
                />
              </div>
            </TabsContent>
            
            <TabsContent value="monthly" className="pt-4">
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {MONTH_NAMES.map((month, idx) => (
                  <div key={month} className="space-y-1">
                    <Label className="text-xs text-muted-foreground">{month.substring(0, 3)}</Label>
                    <Input
                      type="number"
                      min={0}
                      step={0.1}
                      value={generation.irradiance.monthlyValues[idx] || ''}
                      onChange={(e) => handleMonthlyIrradianceChange(idx, readNumber(e.target.value))}
                      placeholder="0.0"
                      className="h-8 text-sm"
                    />
                  </div>
                ))}
              </div>
              {generation.irradiance.annualAverage > 0 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Média calculada: <span className="font-medium">{fmtFixed(generation.irradiance.annualAverage, 2)} kWh/m²/dia</span>
                </p>
              )}
            </TabsContent>
          </Tabs>
        </div>

        {/* Generation Curve */}
        <div className="space-y-4">
          <Label className="text-base font-semibold">Curva de Geração</Label>
          <Tabs 
            value={generation.mode} 
            onValueChange={(v) => handleGenerationModeChange(v as 'synthetic' | 'manual')}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="synthetic" className="gap-2">
                <Sparkles className="h-4 w-4" />
                Automática
              </TabsTrigger>
              <TabsTrigger value="manual" className="gap-2">
                <Edit3 className="h-4 w-4" />
                Manual
              </TabsTrigger>
            </TabsList>
            
            <TabsContent value="synthetic" className="pt-4">
              <p className="text-sm text-muted-foreground">
                A curva de geração será calculada automaticamente com base na potência instalada, 
                performance ratio e irradiância.
              </p>
            </TabsContent>
            
            <TabsContent value="manual" className="space-y-4 pt-4">
              <div className="flex gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <Button
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1"
                >
                  <Upload className="mr-2 h-4 w-4" />
                  Upload Excel/CSV
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setShowManualTable(!showManualTable)}
                >
                  <Edit3 className="mr-2 h-4 w-4" />
                  {showManualTable ? 'Ocultar' : 'Editar'}
                </Button>
              </div>
              
              <p className="text-xs text-muted-foreground">{resolved.yearSeries ? `Curva do ano inteiro importada: ${(generation.importedHourlyKwh?.length ?? 0).toLocaleString('pt-BR')} horas, usadas hora a hora (${Math.round(resolved.annualKwh).toLocaleString('pt-BR')} kWh no ano).` : resolved.importedMissing ? 'Nenhuma curva importada nem digitada ainda: o simulador usa a geração calculada (irradiância × PR) até você importar um arquivo ou editar a curva. Para usar cada hora do ano, importe um CSV com as 8.760 horas (colunas data, hora e geração, em kWh).' : 'Curva de um dia, repetida em todos os dias do ano. Para usar cada hora do ano, importe um CSV com as 8.760 horas (colunas data, hora e geração, em kWh).'}</p>
              {importNote && <p className="text-xs text-muted-foreground" role="status">{importNote}</p>}
              {showManualTable && (
                <div className="space-y-2">
                  <Label className="text-sm">Geração por Hora Solar (kWh)</Label>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 md:grid-cols-7">
                    {SOLAR_HOURS.map((hour) => (
                      <div key={hour} className="space-y-1">
                        <Label className="text-xs text-muted-foreground">
                          {hour.toString().padStart(2, '0')}:00
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          step={0.1}
                          value={dayCurve[hour] || ''}
                          onChange={(e) => handleManualHourChange(hour, readNumber(e.target.value))}
                          className="h-8 text-sm"
                          placeholder="0"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>

        <section className="flex flex-col gap-3 rounded-xl border border-border p-4" aria-label="Geração mensal em kWh">
          <p className="text-sm font-medium text-muted-foreground">Geração mensal</p>
          <div className="grid h-32 grid-cols-12 items-end gap-2">{MONTH_NAMES.map((month, index) => { const max = Math.max(1, ...resolved.monthlyKwh); const height = (resolved.monthlyKwh[index] ?? 0) / max * 100; return <div key={month} className="flex h-full flex-col items-center justify-end gap-1"><div title={`${month}: ${fmtFixed((resolved.monthlyKwh[index] ?? 0), 1)} kWh`} className="w-full rounded-t bg-[var(--chart-solar)]" style={{ height: `${Math.max(2, height)}%` }} /><span className="text-[10px] text-muted-foreground">{month.slice(0, 3)}</span></div> })}</div>
          <p className="text-sm">Geração específica: <strong>{specificYield === null ? 'não aplicável no modo manual' : `${specificYield.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} kWh/kWp/ano`}</strong>{specificYield !== null && (specificYield < 1100 || specificYield > 2000) && <span className="ml-2 text-amber-700 dark:text-amber-300">Fora de 1.100–2.000; confira entradas.</span>}</p>
        </section>
        {/* Summary */}
        <div className="grid grid-cols-2 gap-4 rounded-2xl bg-secondary p-4 backdrop-blur-sm">
          <div className="text-center">
            <p className="text-xs text-muted-foreground">Geração Diária</p>
            <p className="gradient-value text-lg font-semibold">
              {fmtFixed((generationAnnual / daysInMonths(referenceYear).reduce((a, b) => a + b, 0)), 1)} kWh
            </p>
          </div>
          <div className="text-center">
            <p className="text-xs text-muted-foreground">Geração Mensal</p>
            <p className="gradient-value text-lg font-semibold">
              {fmtFixed((resolved.annualKwh / 12), 0)} kWh
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
