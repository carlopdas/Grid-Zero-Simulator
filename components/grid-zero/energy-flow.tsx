"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Sankey, Tooltip } from "recharts"
import { Workflow } from "lucide-react"
import { DayResult } from "@/lib/grid-zero-types"
import { ENERGY_SERIES } from "@/lib/chart-colors"
import { dayEnergyFlow, yearEnergyFlow, type FlowNodeId } from "@/lib/energy-flow"

type FlowView = "day" | "year"

const NODE_ORDER: FlowNodeId[] = ["solar", "grid", "generator", "storedBefore", "battery", "load", "export", "curtailment", "clipping", "losses", "storedAfter"]

// Cor de cada nó; a ligação leva a cor da origem, menos as que vão para injeção, corte e perdas.
const NODE_META: Record<FlowNodeId, { name: string; color: string }> = {
  solar: { name: "Solar", color: ENERGY_SERIES.solarUseful.color },
  grid: { name: "Rede", color: ENERGY_SERIES.gridImport.color },
  generator: { name: "Gerador", color: ENERGY_SERIES.generator.color },
  storedBefore: { name: "Já na bateria", color: ENERGY_SERIES.discharge.color },
  battery: { name: "Bateria", color: ENERGY_SERIES.discharge.color },
  load: { name: "Carga", color: ENERGY_SERIES.load.color },
  export: { name: "Injeção na rede", color: ENERGY_SERIES.gridExport.color },
  curtailment: { name: "Sobra cortada", color: ENERGY_SERIES.curtailed.color },
  clipping: { name: "Corte do inversor", color: ENERGY_SERIES.curtailed.color },
  losses: { name: "Perdas da bateria", color: "var(--muted-foreground)" },
  storedAfter: { name: "Fica na bateria", color: ENERGY_SERIES.chargeSolar.color },
}
const LINK_COLOR_BY_TARGET: Partial<Record<FlowNodeId, string>> = {
  export: NODE_META.export.color,
  curtailment: NODE_META.curtailment.color,
  clipping: NODE_META.clipping.color,
  losses: NODE_META.losses.color,
  storedAfter: NODE_META.storedAfter.color,
}

// Ligações menores que isto não são desenhadas, mas continuam nos totais de entradas e saídas.
const MIN_LINK_KWH = 0.05

const kwhFormatter = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const formatKwh = (value: number) => {
  const rounded = Number.isFinite(value) ? Math.round(value * 10) / 10 : 0
  return kwhFormatter.format(rounded === 0 ? 0 : rounded)
}

function formatDate(iso: string) {
  const [year, month, day] = iso.split("-")
  return year && month && day ? `${day}/${month}/${year}` : iso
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
  /** Capacidade do banco em kWh, como o motor a usa (batteryBankKwh); zero sem bateria. */
  capacityKwh: number
}

export function EnergyFlow({ days, selectedDay, capacityKwh }: EnergyFlowProps) {
  const [view, setView] = useState<FlowView>("day")
  const [containerRef, width] = useElementWidth<HTMLDivElement>()

  const flows = useMemo(() => {
    const flow = view === "day"
      ? selectedDay ? dayEnergyFlow(selectedDay, capacityKwh) : null
      : days.length > 0 ? yearEnergyFlow(days, capacityKwh) : null
    const activeLinks = (flow?.links ?? [])
      .filter((link) => link.value > MIN_LINK_KWH)
      .map((link) => ({ ...link, color: LINK_COLOR_BY_TARGET[link.target] ?? NODE_META[link.source].color }))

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

    // Totais com todas as ligações, também as que não são desenhadas por serem pequenas.
    const entries = flow?.entries ?? 0
    const exits = flow?.exits ?? 0
    const showsStock = usedNodes.has("storedBefore") || usedNodes.has("storedAfter")
    return { nodes, links, entries, exits, difference: entries - exits, hasData: activeLinks.length > 0, showsStock }
  }, [days, selectedDay, capacityKwh, view])

  const compact = width > 0 && width < 520
  const chartHeight = compact ? 300 : 360
  const chartMargin = compact
    ? { top: 14, right: 104, bottom: 14, left: 80 }
    : { top: 14, right: 116, bottom: 14, left: 88 }

  const dateLabel = selectedDay?.day.date ? formatDate(selectedDay.day.date) : "—"
  const subtitle = view === "day"
    ? `Balanço do dia ${dateLabel} · valores em kWh`
    : "Balanço do ano, com todos os dias simulados · valores em kWh"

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
        {flows.hasData && flows.showsStock && (
          <p className="mt-1 text-center text-xs text-muted-foreground">
            "Já na bateria" e "Fica na bateria" mostram quanto a energia guardada na bateria caiu ou subiu entre o início e o fim
            do período.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
