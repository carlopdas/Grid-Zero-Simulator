"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SimulationInputs, SimulationResults, MONTH_NAMES, GenerationData } from "@/lib/grid-zero-types"
import { DAYS_IN_MONTH, runMonthlySimulation } from "@/lib/simulation-engine"
import { 
  ComposedChart, 
  Bar,
  Line,
  XAxis, 
  YAxis, 
  CartesianGrid, 
  ResponsiveContainer, 
  Tooltip, 
  Legend
} from "recharts"
import { Calendar } from "lucide-react"

interface MonthlyChartProps {
  results: SimulationResults
  monthlyConsumption?: number[]
  generation?: GenerationData
  simulationInputs: SimulationInputs
}

// Colors for charts
const COLORS = {
  generation: 'var(--chart-solar)',
  consumption: 'var(--chart-load)',
  import: 'var(--chart-import)',
  curtailed: 'var(--chart-clipping)',
}

export function MonthlyChart({ results, monthlyConsumption, generation, simulationInputs }: MonthlyChartProps) {
  const monthlyInputs: SimulationInputs = {
    ...simulationInputs,
    consumption: {
      ...simulationInputs.consumption,
      monthlyProfile: monthlyConsumption ?? simulationInputs.consumption.monthlyProfile,
    },
    generation: { ...simulationInputs.generation, ...(generation ?? {}) },
  }

  const chartData = MONTH_NAMES.map((month, index) => {
    const aggregate = results.months?.find((item) => item.month === index)
    if (aggregate) return {
      mes: month.substring(0, 3),
      'Geracao Solar': Math.round(aggregate.generationOriginal),
      'Consumo': Math.round(aggregate.load),
      'Importacao Rede': Math.round(aggregate.importPeak + aggregate.importOffPeak),
      'Curtailed': Math.round(aggregate.curtailed),
      'Descarga da Bateria': Math.round(aggregate.discharge),
    }
    const days = DAYS_IN_MONTH[index]
    const monthlyResults = runMonthlySimulation(monthlyInputs, index)
    return {
      mes: month.substring(0, 3),
      'Geracao Solar': Math.round(monthlyResults.totalGenerated * days),
      'Consumo': Math.round((monthlyInputs.consumption.monthlyProfile[index] ?? monthlyInputs.consumption.dailyConsumption * days)),
      'Importacao Rede': Math.round(monthlyResults.gridImport * days),
      'Curtailed': Math.round(monthlyResults.curtailedEnergy * days),
      'Descarga da Bateria': Math.round(monthlyResults.dischargedEnergy * days),
    }
  })

  return (
    <Card className="glass-card section-green animate-fade-in-up">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-green-100 dark:bg-green-900/30">
            <Calendar className="h-4 w-4 text-green-600 dark:text-green-400" />
          </div>
          Perfil Energetico Mensal
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          Projecao mensal baseada na simulacao diaria
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 30 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border/30" />
              <XAxis 
                dataKey="mes" 
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                className="fill-muted-foreground"
              />
              <YAxis 
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                unit=" kWh"
                className="fill-muted-foreground"
              />
              <Tooltip 
                contentStyle={{
                  backgroundColor: 'var(--card)',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  color: 'var(--card-foreground)'
                }}
                labelStyle={{ fontWeight: 600 }}
                formatter={(value: number) => [`${value.toLocaleString()} kWh`]}
              />
              <Legend wrapperStyle={{ paddingTop: '20px' }} />
              
              {/* Consumption bars */}
              <Bar
                dataKey="Consumo"
                fill={COLORS.consumption}
                opacity={0.8}
                radius={[4, 4, 0, 0]}
              />
              
              {/* Generation line */}
              <Line
                type="monotone"
                dataKey="Geracao Solar"
                stroke={COLORS.generation}
                strokeWidth={3}
                dot={{ fill: COLORS.generation, strokeWidth: 2 }}
              />
              
              {/* Import line */}
              <Line
                type="monotone"
                dataKey="Importacao Rede"
                stroke={COLORS.import}
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={false}
              />
              
              <Line
                type="monotone"
                dataKey="Descarga da Bateria"
                stroke={COLORS.import}
                strokeWidth={2}
                dot={false}
              />
              
              {/* Curtailed line */}
              <Line
                type="monotone"
                dataKey="Curtailed"
                stroke={COLORS.curtailed}
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        
        {/* Annual Summary */}
        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-secondary p-4 sm:grid-cols-5">
          <div className="text-center">
            <p className="text-xs text-muted-foreground uppercase">Geracao Anual</p>
            <p className="text-lg font-bold text-amber-500">
              {(chartData.reduce((sum, d) => sum + d['Geracao Solar'], 0) / 1000).toFixed(1)} MWh
            </p>
          </div>
          <div className="text-center">
            <p className="text-xs text-muted-foreground uppercase">Consumo Anual</p>
            <p className="text-lg font-bold text-blue-500">
              {(chartData.reduce((sum, d) => sum + d['Consumo'], 0) / 1000).toFixed(1)} MWh
            </p>
          </div>
          <div className="text-center">
            <p className="text-xs text-muted-foreground uppercase">Importacao Anual</p>
            <p className="text-lg font-bold text-slate-500">
              {(chartData.reduce((sum, d) => sum + d['Importacao Rede'], 0) / 1000).toFixed(1)} MWh
            </p>
          </div>
          <div className="text-center">
            <p className="text-xs text-muted-foreground uppercase">Descarga Bateria Anual</p>
            <p className="text-lg font-bold text-slate-500">
              {(chartData.reduce((sum, d) => sum + d['Descarga da Bateria'], 0) / 1000).toFixed(1)} MWh
            </p>
          </div>
          <div className="text-center">
            <p className="text-xs text-muted-foreground uppercase">Curtailed Anual</p>
            <p className="text-lg font-bold text-red-500">
              {(chartData.reduce((sum, d) => sum + d['Curtailed'], 0) / 1000).toFixed(1)} MWh
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
