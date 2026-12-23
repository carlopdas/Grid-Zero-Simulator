"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Sankey, Tooltip } from "recharts"
import { Workflow } from "lucide-react"
import { DayResult, HourlySimulationResult } from "@/lib/grid-zero-types"
import { ENERGY_SERIES } from "@/lib/chart-colors"

type FlowView = "day" | "year"
type FlowNodeId = "solar" | "grid" | "generator" | "battery" | "load" | "export" | "curtailment" | "clipping" | "losses"

const NODE_ORDER: FlowNodeId[] = ["solar", "grid", "generator", "battery", "load", "export", "curtailment", "clipping", "losses"]

const NODE_META: Record<FlowNodeId, { name: string; color: string }> = {
  solar: { name: "Solar", color: ENERGY_SERIES.solarUseful.color },
  grid: { name: "Rede", color: ENERGY_SERIES.gridImport.color },
  generator: { name: "Gerador", color: ENERGY_SERIES.gridExport.color },
  battery: { name: "Bateria", color: ENERGY_SERIES.discharge.color },
  load: { name: "Carga", color: ENERGY_SERIES.load.color },
  export: { name: "Injeção na rede", color: ENERGY_SERIES.gridExport.color },
  curtailment: { name: "Curtailment", color: ENERGY_SERIES.curtailed.color },
  clipping: { name: "Corte do inversor", color: ENERGY_SERIES.curtailed.color },
  losses: { name: "Perdas", color: "var(--muted-foreground)" },
}

const MIN_LINK_KWH = 0.05
const ENTRY_NODES: FlowNodeId[] = ["solar", "grid", "generator"]
const EXIT_NODES: FlowNodeId[] = ["load", "export", "curtailment", "clipping", "losses"]

const kwhFormatter = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const formatKwh = (value: number) => kwhFormatter.format(Number.isFinite(value) ? value : 0)

function formatDate(iso: string) {
  const [year, month, day] = iso.split("-")
  return year && month && day ? `${day}/${month}/${year}` : iso
}

function sumFlows(rows: HourlySimulationResult[]) {
  const totals = {
    solarToLoad: 0,
    solarToBattery: 0,
    gridToBattery: 0,
    gridToLoad: 0,
    generatorToLoad: 0,
    batteryToLoad: 0,
    solarToCurtailment: 0,
    solarToExport: 0,
    solarToClipping: 0,
    batteryInput: 0,
  }
  for (const row of rows) {
    totals.solarToLoad += row.usefulGeneration
    totals.solarToBattery += row.batteryChargeSolar
    totals.gridToBattery += row.batteryChargeGrid
    totals.gridToLoad += Math.max(0, row.gridImport - row.batteryChargeGrid)
    totals.generatorToLoad += row.generatorOutput
    totals.batteryToLoad += row.batteryDischarge
    totals.solarToCurtailment += row.curtailed
    totals.solarToExport += row.gridExport
    totals.solarToClipping += row.originalGeneration - row.clippedGeneration
    totals.batteryInput += row.batteryChargeSolar + row.batteryChargeGrid
  }
  return totals
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => setWidth(element.getBoundingClientRect().width)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

interface SankeyNodePayload {
  name: string
  color: string
  sourceNodes: number[]
  targetNodes: number[]
}

interface SankeyNodeShapeProps {
  x: number
  y: number
  width: number
  height: number
  payload: SankeyNodePayload
}

function EnergyFlowNode({ x, y, width, height, payload }: SankeyNodeShapeProps) {
  const labelY = y + height / 2
  const isSource = payload.sourceNodes.length === 0 && payload.targetNodes.length > 0
  const isSink = payload.targetNodes.length === 0 && payload.sourceNodes.length > 0
  return (
    <g>
      <rect x={x} y={y} width={width} height={Math.max(height, 2)} rx={3} fill={payload.color} />
      {isSource && (
        <text x={x - 8} y={labelY} textAnchor="end" dominantBaseline="middle" fill="var(--foreground)" fontSize={11} fontWeight={500}>
          {payload.name}
        </text>
      )}
      {isSink && (
        <text x={x + width + 8} y={labelY} textAnchor="start" dominantBaseline="middle" fill="var(--foreground)" fontSize={11} fontWeight={500}>
          {payload.name}
        </text>
      )}
      {!isSource && !isSink && (
        <text x={x + width / 2} y={y - 8} textAnchor="middle" fill="var(--foreground)" fontSize={11} fontWeight={500}>
          {payload.name}
        </text>
      )}
    </g>
  )
}

interface SankeyLinkShapeProps {
  sourceX: number
  sourceY: number
  sourceControlX: number
  targetX: number
  targetY: number
  targetControlX: number
  linkWidth: number
  payload: { color: string }
}

function EnergyFlowLink({ sourceX, sourceY, sourceControlX, targetX, targetY, targetControlX, linkWidth, payload }: SankeyLinkShapeProps) {
  const path = `M${sourceX},${sourceY}C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`
  return <path d={path} fill="none" stroke={payload.color} strokeOpacity={0.45} strokeWidth={Math.max(1, linkWidth)} />
}

interface TooltipDatum {
  name?: string
  total?: number
  value?: number
  source?: { name?: string }
  target?: { name?: string }
}

interface EnergyFlowTooltipProps {
  active?: boolean
  payload?: Array<{ name?: string; value?: number; payload?: { payload?: TooltipDatum } }>
  totalEntries?: number
}

function EnergyFlowTooltip({ active, payload, totalEntries = 0 }: EnergyFlowTooltipProps) {
  if (!active || !payload?.length) return null
  const entry = payload[0]
  const datum = entry.payload?.payload
  if (!datum) return null
  const isLink = Boolean(datum.source?.name && datum.target?.name)
  const value = Number((isLink ? datum.value : datum.total) ?? entry.value ?? 0)
  const label = isLink ? `${datum.source?.name} → ${datum.target?.name}` : datum.name ?? entry.name ?? ""
  const share = totalEntries > 0 ? (value / totalEntries) * 100 : 0
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-card-foreground shadow-md">
      <p className="font-medium">{label}</p>
      <p className="mt-1 text-muted-foreground">
        <span className="font-semibold tabular-nums text-foreground">{formatKwh(value)} kWh</span>
        {" · "}
        {formatKwh(share)}%
      </p>
    </div>
  )
}

interface EnergyFlowProps {
  days: DayResult[]
  selectedDay?: DayResult
  capacityKwh: number
}

export function EnergyFlow({ days, selectedDay, capacityKwh }: EnergyFlowProps) {
  const [view, setView] = useState<FlowView>("day")
  const [containerRef, width] = useElementWidth<HTMLDivElement>()

  const flows = useMemo(() => {
    const rows = view === "day" ? selectedDay?.hourlyData ?? [] : days.flatMap((entry) => entry.hourlyData)
    const sums = sumFlows(rows)
    const storageVariation = view === "day"
      ? selectedDay ? ((selectedDay.endSoc - selectedDay.startSoc) / 100) * capacityKwh : 0
      : days.length > 0 ? ((days[days.length - 1].endSoc - days[0].startSoc) / 100) * capacityKwh : 0
    const batteryToLosses = Math.max(0, sums.batteryInput - sums.batteryToLoad - storageVariation)

    const candidates: Array<{ source: FlowNodeId; target: FlowNodeId; value: number; color: string }> = [
      { source: "solar", target: "load", value: sums.solarToLoad, color: NODE_META.solar.color },
      { source: "solar", target: "battery", value: sums.solarToBattery, color: NODE_META.solar.color },
      { source: "grid", target: "battery", value: sums.gridToBattery, color: NODE_META.grid.color },
      { source: "grid", target: "load", value: sums.gridToLoad, color: NODE_META.grid.color },
      { source: "generator", target: "load", value: sums.generatorToLoad, color: NODE_META.generator.color },
      { source: "battery", target: "load", value: sums.batteryToLoad, color: NODE_META.battery.color },
      { source: "solar", target: "export", value: sums.solarToExport, color: NODE_META.export.color },
      { source: "solar", target: "curtailment", value: sums.solarToCurtailment, color: NODE_META.curtailment.color },
      { source: "solar", target: "clipping", value: sums.solarToClipping, color: NODE_META.clipping.color },
      { source: "battery", target: "losses", value: batteryToLosses, color: NODE_META.losses.color },
    ]
    const activeLinks = candidates.filter((link) => link.value > MIN_LINK_KWH)

    const usedNodes = new Set<FlowNodeId>()
    const nodeTotals = new Map<FlowNodeId, { incoming: number; outgoing: number }>()
    const addTotal = (id: FlowNodeId, key: "incoming" | "outgoing", value: number) => {
      const current = nodeTotals.get(id) ?? { incoming: 0, outgoing: 0 }
      current[key] += value
      nodeTotals.set(id, current)
    }
    for (const link of activeLinks) {
      usedNodes.add(link.source)
      usedNodes.add(link.target)
      addTotal(link.source, "outgoing", link.value)
      addTotal(link.target, "incoming", link.value)
    }

    const nodeIds = NODE_ORDER.filter((id) => usedNodes.has(id))
    const nodeIndex = new Map(nodeIds.map((id, index) => [id, index]))
    const nodes = nodeIds.map((id) => {
      const total = nodeTotals.get(id)
      return {
        name: NODE_META[id].name,
        color: NODE_META[id].color,
        total: Math.max(total?.incoming ?? 0, total?.outgoing ?? 0),
      }
    })
    const links = activeLinks.map((link) => ({
      source: nodeIndex.get(link.source) ?? 0,
      target: nodeIndex.get(link.target) ?? 0,
      value: link.value,
      color: link.color,
    }))

    const entries = activeLinks
      .filter((link) => ENTRY_NODES.includes(link.source))
      .reduce((sum, link) => sum + link.value, 0)
    const exits = activeLinks
      .filter((link) => EXIT_NODES.includes(link.target))
      .reduce((sum, link) => sum + link.value, 0)

    return { nodes, links, entries, exits, difference: entries - exits, hasData: activeLinks.length > 0 }
  }, [days, selectedDay, capacityKwh, view])

  const compact = width > 0 && width < 520
  const chartHeight = compact ? 300 : 360
  const chartMargin = compact
    ? { top: 14, right: 78, bottom: 14, left: 58 }
    : { top: 14, right: 92, bottom: 14, left: 68 }

  const dateLabel = selectedDay?.day.date ? formatDate(selectedDay.day.date) : "—"
  const subtitle = view === "day"
    ? `Balanço do dia ${dateLabel} · valores em kWh`
    : "Balanço anual com todos os dias simulados · valores em kWh"

  return (
    <Card className="glass-card section-blue animate-fade-in-up">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-900/30">
            <Workflow className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          Fluxo de energia
        </CardTitle>
        <CardDescription className="text-muted-foreground">{subtitle}</CardDescription>
        <CardAction>
          <ToggleGroup
            type="single"
            value={view}
            onValueChange={(value) => {
              if (value === "day" || value === "year") setView(value)
            }}
            aria-label="Período do fluxo de energia"
            variant="outline"
            size="sm"
          >
            <ToggleGroupItem value="day" aria-pressed={view === "day"}>Dia</ToggleGroupItem>
            <ToggleGroupItem value="year" aria-pressed={view === "year"}>Ano</ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent>
        <div
          ref={containerRef}
          className="w-full"
          style={{ height: chartHeight }}
          role="img"
          aria-label={`Diagrama de Sankey do fluxo de energia — ${subtitle}. Entradas ${formatKwh(flows.entries)} kWh, saídas ${formatKwh(flows.exits)} kWh.`}
        >
          {flows.hasData ? (
            width > 0 ? (
              <Sankey
                width={width}
                height={chartHeight}
                data={{ nodes: flows.nodes, links: flows.links }}
                nameKey="name"
                dataKey="value"
                nodeWidth={12}
                nodePadding={18}
                margin={chartMargin}
                node={EnergyFlowNode}
                link={EnergyFlowLink}
              >
                <Tooltip content={<EnergyFlowTooltip totalEntries={flows.entries} />} />
              </Sankey>
            ) : null
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              Sem dados para o período
            </div>
          )}
        </div>
        {flows.hasData && (
          <p className="mt-4 text-center text-xs text-muted-foreground sm:text-sm">
            Entradas <span className="font-medium tabular-nums text-foreground">{formatKwh(flows.entries)}</span> kWh · Saídas{" "}
            <span className="font-medium tabular-nums text-foreground">{formatKwh(flows.exits)}</span> kWh · Diferença{" "}
            <span className="font-medium tabular-nums text-foreground">{formatKwh(flows.difference)}</span> kWh
          </p>
        )}
      </CardContent>
    </Card>
  )
}
