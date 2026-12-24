"use client"

import { motion } from "framer-motion"
import { Card, CardContent } from "@/components/ui/card"
import { SimulationResults } from "@/lib/grid-zero-types"
import { AnimatedCounter } from "@/components/ui/animated-counter"
import { 
  Sun, 
  Zap, 
  TrendingUp, 
  AlertTriangle, 
  Battery, 
  Fuel, 
  Shield,
  ArrowDown,
  ArrowUp,
  PlugZap,
  BatteryCharging
} from "lucide-react"
import { cn } from "@/lib/utils"
import { fmtBRL, fmtFixed } from "@/lib/format"

interface KPICardsProps {
  results: SimulationResults
  batteryEnabled: boolean
  generatorEnabled: boolean
}

interface KPICardProps {
  title: string
  value: string
  subtitle?: string
  icon: React.ReactNode
  trend?: 'up' | 'down' | 'neutral'
  colorClass?: string
  bgClass?: string
}

function KPICard({ title, value, subtitle, icon, trend, colorClass = 'text-green-600 dark:text-green-400', bgClass = 'bg-green-100 dark:bg-green-900/30' }: KPICardProps) {
  return (
    <motion.div
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.98 }}
      transition={{ type: "spring", stiffness: 400, damping: 17 }}
    >
      <Card className="bg-green-50 dark:bg-green-900/20 border border-green-100 dark:border-green-900/30 rounded-xl transition-all hover:shadow-md">
        <CardContent className="p-4">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground uppercase tracking-wide">
                {title}
              </p>
              <p className="text-2xl font-bold text-foreground tracking-tight">
                {value}
              </p>
              {subtitle && (
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  {trend === 'up' && <ArrowUp className="h-3 w-3 text-green-500" />}
                  {trend === 'down' && <ArrowDown className="h-3 w-3 text-red-400" />}
                  {subtitle}
                </div>
              )}
            </div>
            <motion.div 
              className={cn("rounded-full p-2.5", bgClass)}
              whileHover={{ rotate: [0, -10, 10, 0] }}
              transition={{ duration: 0.5 }}
            >
              <div className={colorClass}>{icon}</div>
            </motion.div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}

export function KPICards({ results, batteryEnabled, generatorEnabled }: KPICardsProps) {
  const daysInYear = results.days?.length ?? 365
  const daily = (annual: number) => Number.isFinite(annual) ? annual / daysInYear : 0
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      <KPICard
        title="Geração diária média do ano"
        value={`${fmtFixed(daily(results.totalGenerated), 1)} kWh`}
        subtitle="Total anual ÷ dias do ano"
        icon={<Sun className="h-5 w-5" />}
        colorClass="text-solar"
        bgClass="bg-solar/10"
      />
      <KPICard
        title="Consumo diário médio do ano"
        value={`${fmtFixed(daily(results.totalConsumed), 1)} kWh`}
        subtitle="Total anual ÷ dias do ano"
        icon={<Zap className="h-5 w-5" />}
        colorClass="text-load"
        bgClass="bg-load/10"
      />
      <KPICard
        title="Autoconsumo"
        value={`${fmtFixed(results.selfConsumptionPercent, 1)}%`}
        subtitle={`${fmtFixed(daily(results.selfConsumption), 1)} kWh/dia aproveitados`}
        icon={<TrendingUp className="h-5 w-5" />}
        trend={results.selfConsumptionPercent > 70 ? 'up' : 'down'}
        colorClass="text-battery"
        bgClass="bg-battery/10"
      />
      {results.gridMode === 'net-metering' ? (
        <KPICard
          title="Injeção na rede"
          value={`${fmtFixed(daily(results.gridExport), 1)} kWh`}
          subtitle={`${fmtFixed((results.totalGenerated > 0 ? results.gridExport / results.totalGenerated * 100 : 0), 1)}% da geração${results.clippingLoss > 0 ? ` · corte do inversor ${fmtFixed(daily(results.clippingLoss), 1)} kWh` : ''}`}
          icon={<ArrowUp className="h-5 w-5" />}
          trend="neutral"
          colorClass="text-curtailed"
          bgClass="bg-curtailed/10"
        />
      ) : (
        <KPICard
          title="Sobra cortada"
          value={`${fmtFixed(daily(results.curtailedEnergy), 1)} kWh`}
          subtitle={`${fmtFixed(results.curtailedPercent, 1)}% da geração${results.clippingLoss > 0 ? ` · corte do inversor ${fmtFixed(daily(results.clippingLoss), 1)} kWh` : ''}`}
          icon={<AlertTriangle className="h-5 w-5" />}
          trend={results.curtailedPercent > 20 ? 'down' : 'neutral'}
          colorClass="text-curtailed"
          bgClass="bg-curtailed/10"
        />
      )}
      <KPICard
        title="Independência"
        value={`${fmtFixed(results.energyIndependence, 1)}%`}
        subtitle="Energia local"
        icon={<Shield className="h-5 w-5" />}
        trend={results.energyIndependence > 80 ? 'up' : 'neutral'}
        colorClass="text-primary"
        bgClass="bg-primary/10"
      />
      {batteryEnabled && (
        <>
          <KPICard
            title="Energia Armazenada"
            value={`${fmtFixed(daily(results.storedEnergy), 1)} kWh`}
            subtitle="Média diária do ano"
            icon={<BatteryCharging className="h-5 w-5" />}
            colorClass="text-battery"
            bgClass="bg-battery/10"
          />
          <KPICard
            title="Energia Descarregada"
            value={`${fmtFixed(daily(results.dischargedEnergy), 1)} kWh`}
            subtitle="Média diária do ano"
            icon={<Battery className="h-5 w-5" />}
            colorClass="text-battery"
            bgClass="bg-battery/10"
          />
        </>
      )}
      {results.gridImport > 0 && (
        <KPICard
          title="Importação Rede"
          value={`${fmtFixed(daily(results.gridImport), 1)} kWh`}
          subtitle="Média diária do ano"
          icon={<PlugZap className="h-5 w-5" />}
          colorClass="text-muted-foreground"
          bgClass="bg-muted"
        />
      )}
      {generatorEnabled && results.generatorEnergy > 0 && (
        <KPICard
          title="Energia Gerador"
          value={`${fmtFixed(daily(results.generatorEnergy), 1)} kWh`}
          subtitle={(results.generatorFuelCost ?? 0) > 0 ? `Média diária · diesel ${fmtBRL(results.generatorFuelCost)}/ano` : "Média diária do ano"}
          icon={<Fuel className="h-5 w-5" />}
          colorClass="text-generator"
          bgClass="bg-generator/10"
        />
      )}
    </div>
  )
}
