"use client"

import { DayResult, MONTH_NAMES } from "@/lib/grid-zero-types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react"

const WEEKDAYS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']

interface DaySelectorProps { days: DayResult[]; selectedDate: string; onSelectDate: (date: string) => void }

export function DaySelector({ days, selectedDate, onSelectDate }: DaySelectorProps) {
  const selected = days.find((entry) => entry.day.date === selectedDate) ?? days[0]
  const currentMonth = selected?.day.month ?? 0
  const year = selected ? Number(selected.day.date.slice(0, 4)) : new Date().getFullYear()
  const changeMonth = (month: number) => {
    const day = days.find((entry) => entry.day.month === month && entry.day.isBusinessDay) ?? days.find((entry) => entry.day.month === month)
    if (day) onSelectDate(day.day.date)
  }
  const changeWeekday = (weekday: string) => {
    const day = days.find((entry) => entry.day.month === currentMonth && entry.day.weekday === Number(weekday))
    if (day) onSelectDate(day.day.date)
  }
  const move = (direction: -1 | 1) => {
    if (!selected) return
    const index = days.findIndex((entry) => entry.day.date === selected.day.date)
    onSelectDate(days[Math.max(0, Math.min(days.length - 1, index + direction))]?.day.date ?? selected.day.date)
  }
  if (!selected) return null
  const day = selected.day
  const status = day.isHoliday ? `Feriado: ${day.holidayName ?? 'Feriado'}` : !day.operates ? 'Cliente não opera' : day.isBusinessDay ? 'Dia útil com ponta' : 'Fim de semana'
  const badgeVariant = day.isHoliday ? 'outline' : day.isBusinessDay ? 'default' : 'secondary'
  return <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-secondary/30 p-4">
    <div className="flex items-center gap-2"><CalendarDays className="size-4 text-primary" /><div><p className="text-xs text-muted-foreground">Dia da simulação</p><p className="font-medium">{WEEKDAYS[day.weekday]}, {day.date.slice(8, 10)}/{day.date.slice(5, 7)} · {status.toLowerCase()}</p></div></div>
    <Badge variant={badgeVariant}>{status}</Badge>
    <div className="flex flex-wrap items-end gap-2 md:ml-auto">
      <div className="space-y-1"><Label htmlFor="day-date" className="text-xs">Data</Label><Input id="day-date" type="date" min={`${year}-01-01`} max={`${year}-12-31`} value={day.date} onChange={(event) => { if (days.some((entry) => entry.day.date === event.target.value)) onSelectDate(event.target.value) }} className="w-40" /></div>
      <div className="space-y-1"><Label className="text-xs">Mês</Label><Select value={String(currentMonth)} onValueChange={(value) => changeMonth(Number(value))}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger><SelectContent><SelectGroup>{MONTH_NAMES.map((month, index) => <SelectItem key={month} value={String(index)}>{month}</SelectItem>)}</SelectGroup></SelectContent></Select></div>
      <div className="space-y-1"><Label className="text-xs">Dia da semana</Label><Select value={String(day.weekday)} onValueChange={changeWeekday}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger><SelectContent><SelectGroup>{WEEKDAYS.map((weekday, index) => <SelectItem key={weekday} value={String(index)}>{weekday}</SelectItem>)}</SelectGroup></SelectContent></Select></div>
      <Button type="button" variant="outline" size="icon" aria-label="Dia anterior" onClick={() => move(-1)} disabled={days[0]?.day.date === day.date}><ChevronLeft /></Button>
      <Button type="button" variant="outline" size="icon" aria-label="Dia seguinte" onClick={() => move(1)} disabled={days[days.length - 1]?.day.date === day.date}><ChevronRight /></Button>
    </div>
  </div>
}
