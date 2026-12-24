"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SimulationResults } from "@/lib/grid-zero-types"
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip, Cell, LabelList } from "recharts"
import { GitCompare } from "lucide-react"
import { fmtFixed } from "@/lib/format"

interface ComparisonChartProps {
  results: SimulationResults
}

export function ComparisonChart({ results }: ComparisonChartProps) {
  // Destino da geração (item 5): uso direto + carga solar + injeção + corte + corte do inversor = geração.
  const comparisonData = [
    { category: 'Geração', valor: results.totalGenerated, color: 'oklch(0.7 0.15 45)' },
    { category: 'Autoconsumo direto', valor: results.solarDirectConsumption, color: 'oklch(0.55 0.18 145)' },
    { category: 'Carga solar da bateria', valor: results.solarBatteryCharge, color: 'oklch(0.6 0.15 200)' },
    ...(results.gridExport > 0 ? [{ category: 'Injeção na rede', valor: results.gridExport, color: 'oklch(0.6 0.2 300)' }] : []),
    { category: 'Sobra cortada', valor: results.curtailedEnergy, color: 'oklch(0.55 0.2 25)' },
    ...(results.clippingLoss > 0 ? [{ category: 'Corte do inversor', valor: results.clippingLoss, color: 'oklch(0.5 0.15 25)' }] : []),
  ]

  return (
    <Card className="glass-card border-0 animate-fade-in-up">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg text-foreground">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#3b82f6]/20 to-[#8b5cf6]/20">
            <GitCompare className="h-4 w-4 text-blue-400" />
          </div>
          Comparativo de Cenários
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          Autoconsumo direto + carga solar da bateria + injeção + sobra cortada + corte do inversor = geração
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart 
              data={comparisonData} 
              layout="vertical"
              margin={{ top: 10, right: 30, left: 20, bottom: 10 }}
            >
              <CartesianGrid strokeDasharray="3 3" className="stroke-border/50" horizontal={false} />
              <XAxis 
                type="number"
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                unit=" kWh"
                className="text-muted-foreground"
              />
              <YAxis 
                type="category"
                dataKey="category"
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={150}
                className="text-muted-foreground"
              />
              <Tooltip 
                contentStyle={{
                  backgroundColor: 'oklch(0.16 0.01 240)',
                  border: '1px solid oklch(0.25 0.01 240)',
                  borderRadius: '8px',
                  color: 'oklch(0.95 0.005 240)'
                }}
                labelStyle={{ color: 'oklch(0.95 0.005 240)', fontWeight: 600 }}
                formatter={(value: number) => [`${fmtFixed(value, 2)} kWh`, 'Energia']}
              />
              <Bar 
                dataKey="valor" 
                radius={[0, 4, 4, 0]}
                maxBarSize={40}
              >
                {comparisonData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
                <LabelList 
                  dataKey="valor" 
                  position="right" 
                  formatter={(value: number) => `${fmtFixed(value, 1)} kWh`}
                  style={{ fontSize: 11, fill: 'oklch(0.6 0.005 240)' }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        
        <div className="mt-4 grid grid-cols-2 gap-4 rounded-2xl bg-secondary p-4 backdrop-blur-sm md:grid-cols-3">
          <div className="text-center">
            <p className="text-xs text-muted-foreground">Geração</p>
            <p className="gradient-value text-lg font-semibold">{fmtFixed(results.totalGenerated, 1)} kWh</p>
          </div>
          <div className="text-center">
            <p className="text-xs text-muted-foreground">Autoconsumo direto + carga solar</p>
            <p className="gradient-value text-lg font-semibold">{fmtFixed((results.solarDirectConsumption + results.solarBatteryCharge), 1)} kWh</p>
          </div>
          <div className="text-center">
            <p className="text-xs text-muted-foreground">{results.gridMode === 'net-metering' ? 'Injeção na rede' : 'Sobra cortada'}</p>
            <p className="text-lg font-semibold text-red-400">{fmtFixed((results.gridMode === 'net-metering' ? results.gridExport : results.curtailedEnergy), 1)} kWh</p>
          </div>
        </div>
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Perdas da bateria: {fmtFixed(results.batteryLosses, 2)} kWh · Variação armazenada: {results.storageVariationKwh >= 0 ? "+" : ""}{fmtFixed(results.storageVariationKwh, 2)} kWh · Sobra depois da bateria: {fmtFixed(results.potentialExport, 1)} kWh{results.clippingLoss > 0 ? ` · Corte do inversor: ${fmtFixed(results.clippingLoss, 1)} kWh` : ''}
        </p>
      </CardContent>
    </Card>
  )
}
