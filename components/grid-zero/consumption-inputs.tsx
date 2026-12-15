"use client"

import { useRef, useState } from "react"
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import Papa from "papaparse"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ConsumptionProfile, LoadProfileDef, MONTH_NAMES, RESIDENTIAL_PROFILE, COMMERCIAL_PROFILE, INDUSTRIAL_PROFILE, Weekday } from "@/lib/grid-zero-types"
import { SimulationResults, WeeklyConsumption } from "@/lib/grid-zero-types"
import { Upload, Zap, Copy, Plus, Trash2, Pencil, Info } from "lucide-react"

interface ConsumptionInputsProps {
  consumption: ConsumptionProfile
  onChange: (consumption: ConsumptionProfile) => void
  results?: SimulationResults
}

const DAYS: { day: Weekday; label: string }[] = [
  { day: 1, label: 'Seg' }, { day: 2, label: 'Ter' }, { day: 3, label: 'Qua' }, { day: 4, label: 'Qui' },
  { day: 5, label: 'Sex' }, { day: 6, label: 'Sáb' }, { day: 0, label: 'Dom' },
]

function fallbackWeekly(consumption: ConsumptionProfile): WeeklyConsumption {
  const profile: LoadProfileDef = { id: 'default', name: 'Perfil padrão', hourly: Array.from({ length: 24 }, (_, hour) => Number(consumption.hourlyProfile?.[hour] ?? 0)) }
  return consumption.weekly ?? {
    profiles: [profile],
    dayAssignment: { 0: 'default', 1: 'default', 2: 'default', 3: 'default', 4: 'default', 5: 'default', 6: 'default' },
    monthlyMode: consumption.monthlyProfile?.length ? 'kwh' : 'factor',
    monthlyFactor: Array(12).fill(1),
    monthlyKwh: Array.from({ length: 12 }, (_, month) => Number(consumption.monthlyProfile?.[month] ?? 0)),
  }
}

function deriveTotals(weekly: WeeklyConsumption, consumption: ConsumptionProfile) {
  const year = new Date().getFullYear()
  const monthTotals = MONTH_NAMES.map((_, month) => {
    const dayCount = new Date(year, month + 1, 0).getDate()
    let baseMonth = 0
    for (let date = 1; date <= dayCount; date++) {
      const weekday = new Date(year, month, date).getDay() as Weekday
      const id = weekly.dayAssignment[weekday]
      const profile = id ? weekly.profiles.find((entry) => entry.id === id) : undefined
      baseMonth += profile?.hourly.reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0) ?? 0
    }
    if (weekly.monthlyMode === 'kwh') return Math.max(0, Number(weekly.monthlyKwh[month] ?? 0))
    return baseMonth * Math.max(0, Number(weekly.monthlyFactor[month] ?? 1))
  })
  const annual = monthTotals.reduce((sum, value) => sum + value, 0)
  const typicalWeek = DAYS.reduce((sum, entry) => {
    const id = weekly.dayAssignment[entry.day]
    const profile = id ? weekly.profiles.find((item) => item.id === id) : undefined
    return sum + (profile?.hourly.reduce((total, value) => total + Math.max(0, Number(value) || 0), 0) ?? 0)
  }, 0) * (weekly.monthlyMode === 'factor' ? weekly.monthlyFactor.reduce((sum, value) => sum + value, 0) / 12 : 1)
  const daysInYear = new Date(year, 1, 29).getMonth() === 1 ? 366 : 365
  return {
    monthTotals,
    annual,
    daily: annual / daysInYear,
    typicalWeek,
    monthlyConsumption: annual / 12,
    weeklyConsumption: annual / daysInYear * 7,
    consumption: { ...consumption, weekly, hourlyProfile: weekly.profiles[0]?.hourly ?? consumption.hourlyProfile, dailyConsumption: annual / daysInYear, weeklyConsumption: annual / daysInYear * 7, monthlyConsumption: annual / 12, annualConsumption: annual, monthlyProfile: monthTotals },
  }
}

function normalizeDecimal(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const normalized = String(value ?? '').trim().replace(',', '.')
  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}

export function ConsumptionInputs({ consumption, onChange, results }: ConsumptionInputsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [activeWeekday, setActiveWeekday] = useState<Weekday>(1)
  const [selectedMonth, setSelectedMonth] = useState(0)
  const [kwhPerDay, setKwhPerDay] = useState(consumption.dailyConsumption ?? 0)
  const [copyDays, setCopyDays] = useState<Weekday[]>([])
  const [renaming, setRenaming] = useState(false)
  const [profileName, setProfileName] = useState('')
  const [importError, setImportError] = useState('')
  const weekly = fallbackWeekly(consumption)
  const selectedId = weekly.dayAssignment[activeWeekday]
  const activeProfile = weekly.profiles.find((entry) => entry.id === selectedId) ?? weekly.profiles[0]
  const totals = deriveTotals(weekly, consumption)
  const annualTotal = results?.totalConsumed ?? totals.annual
  const averageDaily = annualTotal / Math.max(1, results?.days?.length ?? (new Date(new Date().getFullYear(), 1, 29).getMonth() === 1 ? 366 : 365))
  const selectedMonthTotal = results?.months?.find((month) => month.month === selectedMonth)?.load ?? totals.monthTotals[selectedMonth]
  const maxMonth = Math.max(1, ...totals.monthTotals)

  const updateWeekly = (next: WeeklyConsumption) => onChange(deriveTotals(next, consumption).consumption)
  const updateProfile = (hour: number, value: number) => {
    if (!activeProfile) return
    updateWeekly({ ...weekly, profiles: weekly.profiles.map((profile) => profile.id === activeProfile.id ? { ...profile, hourly: profile.hourly.map((item, index) => index === hour ? Math.max(0, value) : item) } : profile) })
  }
  const assignDay = (value: string) => updateWeekly({ ...weekly, dayAssignment: { ...weekly.dayAssignment, [activeWeekday]: value === 'off' ? null : value } })
  const createProfile = () => {
    const profile: LoadProfileDef = { id: `profile-${Date.now()}`, name: `Perfil ${weekly.profiles.length + 1}`, hourly: Array(24).fill(0) }
    updateWeekly({ ...weekly, profiles: [...weekly.profiles, profile], dayAssignment: { ...weekly.dayAssignment, [activeWeekday]: profile.id } })
  }
  const renameProfile = () => {
    if (!activeProfile || !profileName.trim()) return
    updateWeekly({ ...weekly, profiles: weekly.profiles.map((profile) => profile.id === activeProfile.id ? { ...profile, name: profileName.trim() } : profile) })
    setRenaming(false)
  }
  const duplicateProfile = () => {
    if (!activeProfile) return
    const copy = { ...activeProfile, id: `profile-${Date.now()}`, name: `${activeProfile.name} (cópia)`, hourly: [...activeProfile.hourly] }
    updateWeekly({ ...weekly, profiles: [...weekly.profiles, copy], dayAssignment: { ...weekly.dayAssignment, [activeWeekday]: copy.id } })
  }
  const deleteProfile = () => {
    if (!activeProfile || Object.values(weekly.dayAssignment).includes(activeProfile.id)) return
    updateWeekly({ ...weekly, profiles: weekly.profiles.filter((profile) => profile.id !== activeProfile.id) })
  }
  const copyToSelectedDays = () => {
    if (!activeProfile || copyDays.length === 0) return
    updateWeekly({ ...weekly, dayAssignment: { ...weekly.dayAssignment, ...Object.fromEntries(copyDays.map((day) => [day, activeProfile.id])) } })
    setCopyDays([])
  }
  const applyPreset = (profile: number[]) => {
    if (!activeProfile) return
    const sum = profile.reduce((total, value) => total + value, 0)
    const hourly = profile.map((value) => sum > 0 ? value * Math.max(0, kwhPerDay) / sum : 0)
    updateWeekly({ ...weekly, profiles: weekly.profiles.map((item) => item.id === activeProfile.id ? { ...item, hourly } : item) })
  }

  const importFile = async (file?: File) => {
    if (!file || !activeProfile) return
    setImportError('')
    const acceptRows = (rows: Record<string, unknown>[]) => {
      const values = Array(24).fill(0) as number[]
      rows.forEach((row) => {
        const rawHour = String(row.hora ?? row.hour ?? row.Hora ?? '').trim()
        const hour = Number.parseInt(rawHour.split(':')[0], 10)
        const value = normalizeDecimal(row.kw ?? row.kW ?? row.carga ?? row.load ?? row.consumo ?? row.kWh)
        if (hour >= 0 && hour < 24) values[hour] = value
      })
      updateWeekly({ ...weekly, profiles: weekly.profiles.map((item) => item.id === activeProfile.id ? { ...item, hourly: values } : item) })
    }
    try {
      if (/\.xlsx?$/i.test(file.name)) {
        const ExcelJS = await import('exceljs')
        const workbook = new ExcelJS.Workbook()
        await workbook.xlsx.load(await file.arrayBuffer())
        const sheet = workbook.worksheets[0]
        if (!sheet) throw new Error('A planilha não contém abas')
        const headers = (sheet.getRow(1).values as (string | number | null)[]).slice(1).map((value) => String(value ?? '').trim())
        const rows: Record<string, unknown>[] = []
        sheet.eachRow((row, rowNumber) => {
          if (rowNumber === 1) return
          const values = row.values as (string | number | null)[]
          rows.push(Object.fromEntries(headers.map((header, index) => [header, values[index + 1] ?? ''])))
        })
        acceptRows(rows)
      } else {
        Papa.parse<Record<string, unknown>>(file, { header: true, skipEmptyLines: true, complete: (parsed) => acceptRows(parsed.data) })
      }
    } catch { setImportError('Não foi possível ler o arquivo. Use colunas hora e kW.') }
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const updateMonth = (month: number, value: number) => {
    const next = { ...weekly, monthlyKwh: [...weekly.monthlyKwh], monthlyFactor: [...weekly.monthlyFactor] }
    if (next.monthlyMode === 'kwh') next.monthlyKwh[month] = Math.max(0, value)
    else next.monthlyFactor[month] = Math.max(0, value)
    updateWeekly(next)
  }
  const distributeEqual = () => updateWeekly({ ...weekly, monthlyMode: 'kwh', monthlyKwh: Array(12).fill(totals.annual / 12) })

  return <Card className="glass-card section-blue animate-fade-in-up">
    <CardHeader className="pb-4"><CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground"><div className="flex size-8 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-900/30"><Zap className="size-4 text-blue-600 dark:text-blue-400" /></div>Dados de consumo</CardTitle><CardDescription>Perfis de carga por dia da semana e consumo mensal.</CardDescription></CardHeader>
    <CardContent className="flex flex-col gap-6">
      <Tabs defaultValue="weekly">
        <TabsList className="grid w-full grid-cols-2"><TabsTrigger value="weekly">Perfil horário semanal</TabsTrigger><TabsTrigger value="months">12 meses</TabsTrigger></TabsList>
        <TabsContent value="weekly" className="flex flex-col gap-5 pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {DAYS.map(({ day, label }) => {
              const id = weekly.dayAssignment[day]
              const profile = id ? weekly.profiles.find((entry) => entry.id === id) : undefined
              const dailyTotal = profile?.hourly.reduce((sum, value) => sum + value, 0) ?? 0
              return <div key={day} className={`rounded-xl border p-3 ${activeWeekday === day ? 'border-primary bg-primary/5' : 'border-border bg-card'}`}>
                <Button type="button" variant="ghost" aria-pressed={activeWeekday === day} onClick={() => setActiveWeekday(day)} className="h-8 px-2 font-semibold">{label} · {dailyTotal.toFixed(1)} kWh</Button>
                <Label htmlFor={`profile-day-${day}`} className="sr-only">Perfil de carga de {label}</Label>
                <Select value={id ?? 'off'} onValueChange={(value) => { setActiveWeekday(day); updateWeekly({ ...weekly, dayAssignment: { ...weekly.dayAssignment, [day]: value === 'off' ? null : value } }) }}>
                  <SelectTrigger id={`profile-day-${day}`} className="h-9"><SelectValue /></SelectTrigger><SelectContent><SelectGroup>{weekly.profiles.map((profileItem) => <SelectItem key={profileItem.id} value={profileItem.id}>{profileItem.name}</SelectItem>)}<SelectItem value="off">Não opera</SelectItem></SelectGroup></SelectContent>
                </Select>
                <div className="mt-2 flex h-8 items-end gap-0.5" aria-label={`Perfil horário de ${label}`}>{Array.from({ length: 24 }, (_, hour) => <span key={hour} className="min-w-0 flex-1 rounded-t-sm bg-primary/70" style={{ height: `${Math.max(2, ((profile?.hourly[hour] ?? 0) / Math.max(1, ...((profile?.hourly ?? []).map((n) => n || 0)))) * 100)}%` }} />)}</div>
              </div>
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="active-profile" className="sr-only">Perfil selecionado</Label>
            <Select value={selectedId ?? 'off'} onValueChange={assignDay}><SelectTrigger id="active-profile" className="w-52"><SelectValue placeholder="Perfil atual" /></SelectTrigger><SelectContent><SelectGroup>{weekly.profiles.map((profile) => <SelectItem key={profile.id} value={profile.id}>{profile.name}</SelectItem>)}<SelectItem value="off">Não opera</SelectItem></SelectGroup></SelectContent></Select>
            <Button type="button" variant="outline" size="sm" onClick={createProfile}><Plus data-icon="inline-start" />Novo perfil</Button>
            <Button type="button" variant="outline" size="sm" disabled={!activeProfile} onClick={() => { setProfileName(activeProfile?.name ?? ''); setRenaming((value) => !value) }}><Pencil data-icon="inline-start" />Renomear</Button>
            <Button type="button" variant="outline" size="sm" disabled={!activeProfile} onClick={duplicateProfile}><Copy data-icon="inline-start" />Duplicar</Button>
            <Button type="button" variant="outline" size="sm" disabled={!activeProfile || Object.values(weekly.dayAssignment).includes(activeProfile.id)} onClick={deleteProfile}><Trash2 data-icon="inline-start" />Excluir</Button>
            <Popover><PopoverTrigger asChild><Button type="button" variant="outline" size="sm" disabled={!activeProfile}><Copy data-icon="inline-start" />Copiar para…</Button></PopoverTrigger><PopoverContent className="w-52"><div className="flex flex-col gap-2"><p className="text-sm font-medium">Dias de destino</p>{DAYS.map(({ day, label }) => <label key={day} className="flex items-center gap-2 text-sm"><Checkbox checked={copyDays.includes(day)} onCheckedChange={(checked) => setCopyDays((current) => checked ? [...current, day] : current.filter((item) => item !== day))} />{label}</label>)}<Button size="sm" onClick={copyToSelectedDays}>Aplicar</Button></div></PopoverContent></Popover>
          </div>
          {renaming && <div className="flex gap-2"><Label htmlFor="rename-profile" className="sr-only">Nome do perfil</Label><Input id="rename-profile" value={profileName} onChange={(event) => setProfileName(event.target.value)} /><Button type="button" onClick={renameProfile}>Salvar nome</Button></div>}
          <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
            <div className="flex flex-col gap-3">
              <p className="text-sm font-medium text-muted-foreground">Potência horária (kW)</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">{Array.from({ length: 24 }, (_, hour) => <div key={hour} className="flex flex-col gap-1"><Label htmlFor={`load-hour-${hour}`} className="text-xs text-muted-foreground">{String(hour).padStart(2, '0')}:00</Label><Input id={`load-hour-${hour}`} type="number" min={0} step="0.1" value={activeProfile?.hourly[hour] ?? 0} disabled={!activeProfile} onChange={(event) => updateProfile(hour, normalizeDecimal(event.target.value))} className="h-9" /></div>)}</div>
              <div className="flex flex-wrap items-end gap-2"><div className="space-y-1"><Label htmlFor="preset-kwh-day">Escalar preset para kWh/dia</Label><Input id="preset-kwh-day" type="number" min={0} value={kwhPerDay} onChange={(event) => setKwhPerDay(normalizeDecimal(event.target.value))} className="w-36" /></div><Button type="button" variant="outline" onClick={() => applyPreset(COMMERCIAL_PROFILE)}>Comercial</Button><Button type="button" variant="outline" onClick={() => applyPreset(INDUSTRIAL_PROFILE)}>Industrial</Button><Button type="button" variant="outline" onClick={() => applyPreset(RESIDENTIAL_PROFILE)}>Residencial</Button></div>
              <div className="flex flex-wrap items-center gap-2"><input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls" onChange={(event) => importFile(event.target.files?.[0])} className="sr-only" aria-label="Selecionar arquivo CSV ou Excel" /><Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}><Upload data-icon="inline-start" />Importar Excel/CSV</Button>{importError && <p role="alert" className="text-sm text-amber-700">{importError}</p>}</div>
            </div>
            <div className="flex flex-col gap-2"><p className="text-sm font-medium text-muted-foreground">Prévia do perfil · 24 horas</p><div className="h-64 w-full"><ResponsiveContainer width="100%" height="100%"><AreaChart data={(activeProfile?.hourly ?? []).map((kw, hour) => ({ hour: `${String(hour).padStart(2, '0')}:00`, kw }))}><CartesianGrid strokeDasharray="3 3" className="stroke-border/30" /><XAxis dataKey="hour" tick={{ fontSize: 10 }} /><YAxis unit=" kW" tick={{ fontSize: 10 }} /><Tooltip /><Area type="monotone" dataKey="kw" name="Carga" stroke="var(--chart-load)" fill="var(--chart-load)" fillOpacity={0.2} /></AreaChart></ResponsiveContainer></div></div>
          </div>
        </TabsContent>
        <TabsContent value="months" className="flex flex-col gap-4 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><ToggleGroup type="single" value={weekly.monthlyMode} onValueChange={(value) => value && updateWeekly({ ...weekly, monthlyMode: value as 'factor' | 'kwh' })} aria-label="Modo de distribuição mensal"><ToggleGroupItem value="factor" aria-pressed={weekly.monthlyMode === 'factor'}>Fator</ToggleGroupItem><ToggleGroupItem value="kwh" aria-pressed={weekly.monthlyMode === 'kwh'}>kWh</ToggleGroupItem></ToggleGroup><Button type="button" variant="outline" size="sm" onClick={distributeEqual}>Distribuir igual</Button></div>
          <div className="flex flex-col gap-3">{MONTH_NAMES.map((month, index) => <div key={month} className="grid items-center gap-3 sm:grid-cols-[120px_1fr_140px]">
            <Label htmlFor={`monthly-consumption-${index}`}>{month}</Label><div className="h-3 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (totals.monthTotals[index] / maxMonth) * 100)}%` }} /></div><Input id={`monthly-consumption-${index}`} type="number" min={0} step="0.1" value={weekly.monthlyMode === 'kwh' ? weekly.monthlyKwh[index] ?? 0 : weekly.monthlyFactor[index] ?? 1} onChange={(event) => updateMonth(index, normalizeDecimal(event.target.value))} /></div>)}</div>
          {weekly.monthlyMode === 'kwh' && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Info className="size-4" />A distribuição horária é escalada ao total mensal informado; o fator implícito usa a soma dos perfis semanais.</p>}
        </TabsContent>
      </Tabs>
      <div className="grid grid-cols-2 gap-3 rounded-xl bg-secondary p-4 sm:grid-cols-4">
        <div className="text-center"><p className="text-xs text-muted-foreground">Semana típica</p><p className="text-lg font-semibold">{totals.typicalWeek.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kWh</p></div>
        <div className="text-center"><p className="text-xs text-muted-foreground">Média diária</p><p className="text-lg font-semibold">{averageDaily.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kWh</p></div>
        <div className="text-center"><Label htmlFor="summary-month" className="text-xs text-muted-foreground">Mês</Label><Select value={String(selectedMonth)} onValueChange={(value) => setSelectedMonth(Number(value))}><SelectTrigger id="summary-month" className="mx-auto h-8 w-32"><SelectValue /></SelectTrigger><SelectContent><SelectGroup>{MONTH_NAMES.map((month, index) => <SelectItem key={month} value={String(index)}>{month}</SelectItem>)}</SelectGroup></SelectContent></Select><p className="font-semibold">{selectedMonthTotal.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kWh</p></div>
        <div className="text-center"><p className="text-xs text-muted-foreground">Ano</p><p className="text-lg font-semibold">{annualTotal.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kWh</p></div>
      </div>
    </CardContent>
  </Card>
}
