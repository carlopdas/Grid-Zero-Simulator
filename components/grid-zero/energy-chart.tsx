"use client"

import { useMemo, useRef, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { BarChart3, Download } from "lucide-react"
import type { HourlySimulationResult, SimulationInputs } from "@/lib/grid-zero-types"
import {
  ComposedChart,
  Area,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  Brush,
  ReferenceArea,
  ReferenceLine,
} from "recharts"
import {
  availabilityFromInputs,
  availabilityFromRows,
  chartRows,
  chooseView,
  dayTotals,
  daySummary,
  effectivePrefs,
  ENERGY_CHART_VIEWS,
  ENERGY_SERIES_GROUPS,
  type EnergySeriesKey,
  isEnergyChartView,
  isolateSeries,
  keysForView,
  LOAD_SOURCES,
  projectSeries,
  seriesDef,
  socRange,
  STACKED_SERIES,
  stackLayers,
  toggleSeries,
  visibleSeries,
} from "@/lib/energy-chart-series"
import { useChartPrefs } from "@/lib/use-chart-prefs"
import { cn } from "@/lib/utils"

interface EnergyChartProps {
  data: HourlySimulationResult[]
  contractedDemand?: number
  /** Entradas do projeto: dizem quais séries existem (bateria, gerador, injeção). Sem elas, vale o que o dia mostra. */
  inputs?: Pick<SimulationInputs, "analysisMode" | "battery" | "generator" | "tariff">
  /** Dia mostrado, AAAA-MM-DD. */
  date?: string
}

const oneDecimal = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const twoDecimals = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const noDecimals = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 })
const fmtDate = (date?: string) => (date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}` : "")
const fmtPercent = (value: number | null) => (value === null ? "—" : `${oneDecimal.format(value)}%`)

export function EnergyChart({ data, contractedDemand = 0, inputs, date }: EnergyChartProps) {
  const exportRef = useRef<HTMLDivElement>(null)
  const [prefs, setPrefs] = useChartPrefs()
  const [highlight, setHighlight] = useState<EnergySeriesKey | null>(null)

  // Para o resumo do dia vale o projeto (com injeção, a sobra é injetada); para os botões, também o que o dia tem.
  const availability = useMemo(() => (inputs ? availabilityFromInputs(inputs) : availabilityFromRows(data)), [inputs, data])
  const available = useMemo(() => projectSeries(inputs, data), [inputs, data])
  const view = effectivePrefs(prefs, available).view
  const visible = useMemo(() => visibleSeries(prefs, available), [prefs, available])
  const shown = new Set(visible)
  const rows = useMemo(() => chartRows(data), [data])
  const totals = useMemo(() => dayTotals(data), [data])
  const soc = useMemo(() => socRange(data), [data])
  const summary = useMemo(() => daySummary(data, availability), [data, availability])

  const peakRows = rows.filter((row) => row.isPeakHour)
  const peakStart = peakRows[0]?.hora
  const peakEnd = peakRows[peakRows.length - 1]?.hora
  const dayLabel = fmtDate(date)
  const stacked = prefs.mode === "areas"
  // Destaque ao passar o mouse (ou o foco) num botão: só vale para série que está no gráfico.
  const focused = highlight !== null && shown.has(highlight) ? highlight : null
  const isDim = (key: EnergySeriesKey) => focused !== null && focused !== key
  const opacity = (key: EnergySeriesKey, full = 1) => (isDim(key) ? 0.25 : full)

  const exportPng = async () => {
    if (!exportRef.current) return
    const { toPng } = await import("html-to-image")
    const surface = exportRef.current.closest(".glass-card") ?? exportRef.current
    const backgroundColor = getComputedStyle(surface).backgroundColor
    // Na imagem, a legenda leva só as séries que aparecem no gráfico.
    const image = await toPng(exportRef.current, {
      backgroundColor,
      filter: (node) => !(node instanceof HTMLElement && node.dataset.exportHide === "true"),
    })
    const link = document.createElement("a")
    link.download = date ? `gridzero-perfil-energetico-${date}.png` : "gridzero-perfil-energetico.png"
    link.href = image
    link.click()
  }

  const totalText = (key: EnergySeriesKey) => {
    if (key === "soc") return soc ? `${noDecimals.format(soc.min)}–${noDecimals.format(soc.max)}%` : "—"
    return `${oneDecimal.format(totals[key])} kWh`
  }

  // Linha, área ou barra de cada série que não entra na pilha.
  const lineFor = (key: EnergySeriesKey) => {
    const series = seriesDef(key)
    if (key === "curtailed") return <Bar key={key} dataKey={key} name={series.label} fill={series.color} fillOpacity={opacity(key, 0.7)} barSize={8} />
    if (key === "soc") return <Line key={key} type="monotone" dataKey={key} name={series.label} yAxisId="soc" stroke={series.color} strokeOpacity={opacity(key)} strokeWidth={2} strokeDasharray="5 5" dot={false} />
    return (
      <Line
        key={key}
        type="monotone"
        dataKey={key}
        name={series.label}
        stroke={series.color}
        strokeOpacity={opacity(key, key === "solarOriginal" ? 0.6 : 1)}
        strokeWidth={key === "solarOriginal" ? 1.5 : 2}
        strokeDasharray={series.dashed ? "5 5" : undefined}
        dot={false}
      />
    )
  }
  const stackedKeys = new Set(STACKED_SERIES)
  // No modo empilhado, a carga do cliente fica como linha por cima da pilha.
  const unstacked = stacked ? visible.filter((key) => !stackedKeys.has(key)) : visible
  const layers = stacked ? stackLayers(visible) : []
  // Fonte da carga escondida: a pilha não chega à linha da carga, e a tela diz por quê.
  const hiddenSources = stacked && shown.has("load") ? LOAD_SOURCES.filter((key) => available.includes(key) && !shown.has(key) && totals[key] > 0) : []
  // Rede numa camada só (botão da carga da bateria pela rede desligado): o que passa da linha da carga foi para a bateria.
  const gridAboveLoad = stacked && shown.has("load") && shown.has("gridImport") && !shown.has("chargeGrid") && totals.chargeGrid > 0

  return (
    <Card className="glass-card section-blue animate-fade-in-up">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-900/30">
            <BarChart3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          Perfil energético diário{dayLabel && <span className="font-normal text-muted-foreground">· {dayLabel}</span>}
        </CardTitle>
        <CardDescription className="text-muted-foreground">Geração, consumo e operação da bateria, hora a hora</CardDescription>
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="max-w-full overflow-x-auto">
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={view === "custom" ? "" : view}
                onValueChange={(value) => { if (isEnergyChartView(value)) setPrefs(chooseView(prefs, available, value)) }}
                aria-label="Visões prontas do gráfico"
              >
                {ENERGY_CHART_VIEWS.map((view) => (
                  <ToggleGroupItem key={view.id} value={view.id} disabled={keysForView(view.id, available).length === 0} className="whitespace-nowrap px-2.5 text-xs">
                    {view.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            {view === "custom" && <Badge variant="secondary">Personalizada</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={prefs.mode}
              onValueChange={(value) => { if (value === "lines" || value === "areas") setPrefs({ ...prefs, mode: value }) }}
              aria-label="Forma do gráfico"
            >
              <ToggleGroupItem value="lines" className="whitespace-nowrap px-2.5 text-xs">Linhas</ToggleGroupItem>
              <ToggleGroupItem value="areas" className="whitespace-nowrap px-2.5 text-xs">Áreas empilhadas</ToggleGroupItem>
            </ToggleGroup>
            <Button variant="outline" size="sm" onClick={exportPng} className="w-fit"><Download data-icon="inline-start" />Baixar PNG</Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div ref={exportRef} className="flex flex-col gap-3">
          <div
            role="group"
            aria-label="Séries do gráfico. Clique para mostrar ou esconder; clique duplo ou Shift com clique (ou Shift com Enter) para ver só uma."
            className="-mx-1 flex flex-nowrap gap-x-4 gap-y-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible"
          >
            {ENERGY_SERIES_GROUPS.map((group) => {
              const keys = available.filter((key) => seriesDef(key).group === group)
              if (keys.length === 0) return null
              return (
                <div key={group} className="flex shrink-0 items-center gap-1.5" data-export-hide={keys.every((key) => !shown.has(key)) ? "true" : undefined}>
                  <span className="text-xs font-medium text-muted-foreground">{group}</span>
                  {keys.map((key) => {
                    const series = seriesDef(key)
                    const on = shown.has(key)
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={on}
                        title="Clique para mostrar ou esconder; clique duplo ou Shift com clique para ver só esta série"
                        data-export-hide={on ? undefined : "true"}
                        onClick={(event) => setPrefs(event.shiftKey ? isolateSeries(prefs, key) : toggleSeries(prefs, available, key))}
                        onDoubleClick={() => setPrefs(isolateSeries(prefs, key))}
                        // Destaque só com mouse e com foco pelo teclado: no toque, o mouseleave só viria no próximo toque.
                        onPointerEnter={(event) => { if (event.pointerType === "mouse") setHighlight(key) }}
                        onPointerLeave={(event) => { if (event.pointerType === "mouse") setHighlight(null) }}
                        onFocus={(event) => { try { if (event.currentTarget.matches(":focus-visible")) setHighlight(key) } catch { /* navegador sem :focus-visible */ } }}
                        onBlur={() => setHighlight(null)}
                        className={cn(
                          "flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          on ? "border-border bg-secondary text-foreground" : "border-dashed border-border text-muted-foreground",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn("size-2.5 shrink-0 rounded-full", !on && "opacity-40")}
                          style={series.dashed ? { border: `2px dashed ${series.color}` } : { backgroundColor: series.color }}
                        />
                        <span className={cn(!on && "line-through")}>{series.label}</span>
                        <span className="tabular-nums text-muted-foreground">{totalText(key)}</span>
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </div>

          <div className="relative h-[420px] w-full" role="img" aria-label={`Perfil energético diário${dayLabel ? ` de ${dayLabel}` : ""}: ${visible.map((key) => seriesDef(key).label).join(", ") || "nenhuma série escolhida"}`}>
            {visible.length === 0 && (
              <p className="absolute inset-x-0 top-1/3 z-10 text-center text-sm text-muted-foreground">Nenhuma série escolhida. Use uma visão pronta ou os botões acima.</p>
            )}
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{ top: 10, right: shown.has("soc") ? 10 : 30, left: 0, bottom: 30 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/30" />
                {peakStart && peakEnd && <ReferenceArea x1={peakStart} x2={peakEnd} fill="var(--muted-foreground)" fillOpacity={0.08} label={{ value: "Ponta", fill: "var(--foreground)" }} />}
                {contractedDemand > 0 && <ReferenceLine y={contractedDemand} stroke="var(--destructive)" strokeDasharray="5 5" label="Demanda contratada" />}
                <XAxis dataKey="hora" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} className="fill-muted-foreground" />
                <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} unit=" kW" className="fill-muted-foreground" />
                {shown.has("soc") && <YAxis yAxisId="soc" orientation="right" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} className="fill-muted-foreground" />}
                <Tooltip
                  contentStyle={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: "8px", color: "var(--card-foreground)" }}
                  labelStyle={{ fontWeight: 600 }}
                  formatter={(value: number, name: string, item: { dataKey?: unknown }) =>
                    item?.dataKey === "soc" ? [`${noDecimals.format(value)}%`, name] : [`${twoDecimals.format(Math.abs(value))} kW`, name]}
                  labelFormatter={(label, payload) => {
                    const row = payload?.[0]?.payload as { load?: number; chargeGrid?: number; isPeakHour?: boolean } | undefined
                    if (!row) return label
                    const total = (row.load ?? 0) + (row.chargeGrid ?? 0)
                    return (
                      <span>
                        {label} {row.isPeakHour ? "(Ponta)" : "(Fora ponta)"}
                        {total > 0 && <span className="block text-xs text-muted-foreground">Demanda total: {twoDecimals.format(total)} kW</span>}
                      </span>
                    )
                  }}
                />
                <ReferenceLine y={0} stroke="var(--border)" />

                {layers.map((layer) => {
                  const series = seriesDef(layer.series)
                  return (
                    <Area
                      key={layer.dataKey}
                      type="monotone"
                      dataKey={layer.dataKey}
                      name={layer.label}
                      stackId="supply"
                      stroke={series.color}
                      strokeOpacity={opacity(layer.series)}
                      strokeWidth={1.5}
                      fill={series.color}
                      fillOpacity={isDim(layer.series) ? 0.15 : 0.55}
                    />
                  )
                })}
                {unstacked.map(lineFor)}

                <Brush dataKey="hora" height={20} stroke="var(--primary)" fill="var(--muted)" travellerWidth={8} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {gridAboveLoad && (
            <p className="text-xs text-muted-foreground">A parte da importação que passa da linha da carga é a compra da rede para carregar a bateria.</p>
          )}
          {hiddenSources.length > 0 && (
            <p className="text-xs text-muted-foreground">
              A pilha não chega à linha da carga porque {hiddenSources.length === 1 ? "esta fonte está escondida" : "estas fontes estão escondidas"}: {hiddenSources.map((key) => seriesDef(key).label).join(", ")}.
            </p>
          )}
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
            {[
              { label: "Autoconsumo", value: fmtPercent(summary.selfConsumptionPct), hint: "Solar usado na hora mais o guardado na bateria, sobre o solar original" },
              { label: "Carga coberta pelo solar", value: fmtPercent(summary.loadFromSolarPct), hint: "Solar usado direto, sobre a carga do cliente" },
              { label: "Carga coberta pela bateria", value: fmtPercent(summary.loadFromBatteryPct), hint: "Descarga da bateria, sobre a carga do cliente" },
              { label: "Energia tirada da ponta", value: summary.peakDischargeKwh === null ? "—" : `${oneDecimal.format(summary.peakDischargeKwh)} kWh`, hint: "O que a bateria entregou nas horas de ponta" },
              { label: summary.surplusLabel, value: fmtPercent(summary.surplusPct), hint: summary.surplusLabel === "Sobra cortada" ? "Sobra do sol cortada, sobre o solar original" : "Sobra do sol injetada na rede, sobre o solar original" },
            ].map((item) => (
              <div key={item.label} className="rounded-lg bg-secondary/50 px-3 py-2" title={item.hint}>
                <dt className="text-xs text-muted-foreground">{item.label}</dt>
                <dd className="text-sm font-semibold tabular-nums text-foreground">{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </CardContent>
    </Card>
  )
}
