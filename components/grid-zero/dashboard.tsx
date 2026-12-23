"use client"

import { useState, useEffect, useCallback, useRef, useMemo } from "react"
import { motion } from "framer-motion"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { FadeIn } from "@/components/ui/motion-wrapper"
import { ConsumptionInputs } from "./consumption-inputs"
import { GenerationInputs } from "./generation-inputs"
import { BatteryInputs } from "./battery-inputs"
import { GeneratorInputs } from "./generator-inputs"
import { TariffInputs } from "./tariff-inputs"
import { AnalysisModeSelector } from "./analysis-mode"
import { EnergyChart } from "./energy-chart"
import { BatteryChart } from "./battery-chart"
import { EnergyFlow } from "./energy-flow"
import { KPICards } from "./kpi-cards"
import { ComparisonChart } from "./comparison-chart"
import { MonthlyChart } from "./monthly-chart"
import { InsightsPanel } from "./insights-panel"
import { SimulationTab } from "./simulation-tab"
import { DaySelector } from "./day-selector"
import { EconomicAnalysis } from "./economic-analysis"
import { InvestmentAnalysis } from "./investment-analysis"
import { ScenarioComparison } from "./scenario-comparison"
import { ReportGenerator } from "./report-generator"
import { ThemeToggle } from "./theme-toggle"
import { ProjectManager } from "./project-manager"
import { Project } from "@/lib/project-storage"
import { 
  ConsumptionProfile, 
  GenerationData, 
  BatteryConfig, 
  GeneratorConfig,
  TariffConfig,
  SimulationResults,
  AnalysisMode,
  IrradianceData,
  InvestmentConfig,
  DEFAULT_MONTHLY_IRRADIANCE
} from "@/lib/grid-zero-types"
import { DAYS_IN_MONTH, generateSyntheticProfile, generateSolarFromIrradiance, simulateYear } from "@/lib/simulation-engine"
import { batteryLife, resolveInvestment } from "@/lib/finance"
import { 
  Zap, 
  Battery, 
  Sun, 
  DollarSign, 
  PlayCircle, 
  BarChart3, 
  FileText, 
  RefreshCw,
  BatteryCharging,
  AlertTriangle,
  ChevronDown
} from "lucide-react"

const defaultIrradiance: IrradianceData = {
  mode: 'monthly',
  annualAverage: DEFAULT_MONTHLY_IRRADIANCE.reduce((a, b) => a + b, 0) / 12,
  monthlyValues: [...DEFAULT_MONTHLY_IRRADIANCE]
}

const defaultConsumption: ConsumptionProfile = {
  mode: 'daily',
  type: 'comercial',
  dailyConsumption: 100,
  weeklyConsumption: 700,
  monthlyConsumption: (100 * 365) / 12,
  annualConsumption: 36500,
  hourlyProfile: generateSyntheticProfile('comercial', 100),
  monthlyProfile: DAYS_IN_MONTH.map((days) => 100 * days)
}

const defaultGeneration: GenerationData = {
  mode: 'synthetic',
  seasonalityMode: 'auto',
  hourlyGeneration: generateSolarFromIrradiance(15, 80, defaultIrradiance.annualAverage),
  installedPower: 15,
  performanceRatio: 80,
  irradiance: defaultIrradiance,
  annualGeneration: 0,
  monthlyAverage: 0,
  monthlyGeneration: DEFAULT_MONTHLY_IRRADIANCE.map((irr, index) => {
    const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][index]
    return generateSolarFromIrradiance(15, 80, irr).reduce((a, b) => a + b, 0) * daysInMonth
  })
}

const defaultBattery: BatteryConfig = {
  enabled: false,
  capacity: 50,
  chargePower: 10,
  dischargePower: 10,
  efficiency: 95,
  initialSoc: 50,
  minSoc: 20,
  maxSoc: 100,
  dod: 80,
  quantity: 1,
  arbitrageEnabled: false,
  arbitrageMinSoc: 10,
  arbitrageStrategy: 'auto_optimization',
  arbitrageDailyLimit: 0,
  chargeWindowStart: 21.5,
  chargeWindowEnd: 17.5,
  dischargeWindowStart: 17.5,
  dischargeWindowEnd: 21.5,
  targetSocAtPeakStart: 95,
  costPerKwh: 1500
}

const defaultGenerator: GeneratorConfig = {
  enabled: false,
  nominalPower: 20
}

const defaultTariff: TariffConfig = {
  enabled: false,
  energyRate: 0.85,
  te: 0.45,
  tusd: 0.40,
  peakRate: 2.75,
  offPeakRate: 0.53,
  contractedDemand: 0,
  demandRate: 25,
  peakHours: { start: 17.5, end: 21.5 },
  monthlyPeakConsumption: 0,
  monthlyOffPeakConsumption: 0,
  currentMonthlyBill: 0,
  minimumMonthlyBillCost: 0,
  calculateWithTaxes: false,
  icmsPercent: 0,
  pisPercent: 0,
  cofinsPercent: 0,
  gridMode: 'zero-export',
  gdType: 'GD1',
  compensationFactor: 1.0
}

const defaultInvestment: InvestmentConfig = {
  totalInvestment: 0,
  annualMaintenanceCost: 0,
  annualInterestRate: 8,
  systemLifespan: 25,
  tariffInflation: 3,
  generalInflation: 4,
  batteryReplacementInterval: 12,
  inverterReplacementYear: 12
}

const emptyResults: SimulationResults = {
  hourlyData: [],
  totalGenerated: 0,
  totalConsumed: 0,
  clippingLoss: 0,
  solarDirectConsumption: 0,
  solarBatteryCharge: 0,
  gridBatteryCharge: 0,
  batteryLosses: 0,
  storageVariationKwh: 0,
  selfConsumption: 0,
  selfConsumptionPercent: 0,
  curtailedEnergy: 0,
  curtailedPercent: 0,
  storedEnergy: 0,
  dischargedEnergy: 0,
  generatorEnergy: 0,
  energyIndependence: 0,
  potentialExport: 0,
  effectivelyUsed: 0,
  gridImport: 0,
  gridExport: 0,
  economic: {
    dailyGeneration: 0,
    dailySolarDirectKwh: 0,
    dailyBatterySolarKwh: 0,
    dailyBatteryGridKwh: 0,
    dailyArbitrageChargeKwh: 0,
    dailyArbitrageDischargeKwh: 0,
    solarDirectPeakKwh: 0,
    solarDirectOffPeakKwh: 0,
    batterySolarPeakKwh: 0,
    batterySolarOffPeakKwh: 0,
    solarDirectSavings: 0,
    batterySolarSavings: 0,
    peakShavingSavings: 0,
    arbitrageBenefit: 0,
    arbitrageCost: 0,
    arbitrageNetSavings: 0,
    grossMonthlySavings: 0,
    monthlySavings: 0,
    annualSavings: 0,
    dailySavings: 0,
    currentMonthlyBill: 0,
    savingsCapApplied: false,
    savingsCapPercent: 0,
    originalPeakDemandKw: 0,
    reducedPeakDemandKw: 0,
    demandReductionKw: 0,
    paybackYears: 0,
    paybackDiscounted: 0,
    roi: 0,
    lcoe: 0,
    irr: 0,
    npv: 0,
    marginalSavingsPerBattery: 0,
    marginalPaybackYears: 0,
    isOptimallySized: true,
    peakDeficitKwh: 0,
    peakCoveragePercent: 0,
    gridEnergySaved: 0
  },
  sizing: {
    requiredEnergy: 0,
    correctedEnergy: 0,
    batteryCount: 0,
    requiredPower: 0,
    totalCapacity: 0,
    systemVoltage: 0,
    peakCurrent: 0,
    warnings: []
  }
}

export function GridZeroDashboard() {
  const [projectName, setProjectName] = useState('')
  const [projectId, setProjectId] = useState<string | null>(null)
  const [consumption, setConsumption] = useState<ConsumptionProfile>(defaultConsumption)
  const [generation, setGeneration] = useState<GenerationData>(defaultGeneration)
  const [windowClipping, setWindowClipping] = useState(100)
  const [battery, setBattery] = useState<BatteryConfig>(defaultBattery)
  const [generator, setGenerator] = useState<GeneratorConfig>(defaultGenerator)
  const [tariff, setTariff] = useState<TariffConfig>(defaultTariff)
  const [investment, setInvestment] = useState<InvestmentConfig>(defaultInvestment)
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>('pv-bess')
  const [results, setResults] = useState<SimulationResults>(emptyResults)
  const [selectedDate, setSelectedDate] = useState('')
  const [activeTab, setActiveTab] = useState('consumption')
  const [isSimulating, setIsSimulating] = useState(false)
  const simulationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const simulationRequestRef = useRef(0)
  const simulationInputs = useMemo(() => ({ consumption, generation, windowClipping, battery, generator, tariff, analysisMode }), [consumption, generation, windowClipping, battery, generator, tariff, analysisMode])
  const selectedDay = useMemo(() => {
    const days = results.days ?? []
    const chosen = days.find((day) => day.day.date === selectedDate)
    if (chosen) return chosen
    const month = new Date().getMonth()
    return days.find((day) => day.day.month === month && day.day.weekday === 3 && day.day.isBusinessDay)
      ?? days.find((day) => day.day.month === month && day.day.isBusinessDay)
      ?? days.find((day) => day.day.isBusinessDay)
      ?? days[0]
  }, [results.days, selectedDate])
  const warningCount = (tab: string) => {
    const count = results.warnings?.filter((warning) => warning.tab === tab).length ?? 0
    return count > 0 ? <Badge variant="outline" className="size-5 justify-center border-amber-500 px-0 text-amber-700 dark:text-amber-300">{count}</Badge> : null
  }

  const handleProjectLoad = (project: Project) => {
    setProjectId(project.id)
    setProjectName(project.name)
    setConsumption(project.consumption)
    setGeneration(project.generation)
    setBattery(project.battery)
    setGenerator(project.generator)
    setTariff(project.tariff)
    setAnalysisMode(project.analysisMode)
    setWindowClipping(project.windowClipping)
  }

  const handleNewProject = () => {
    setProjectId(null)
    setProjectName('')
    setConsumption(defaultConsumption)
    setGeneration(defaultGeneration)
    setBattery(defaultBattery)
    setGenerator(defaultGenerator)
    setTariff(defaultTariff)
    setAnalysisMode('pv-bess')
    setWindowClipping(100)
    setResults(emptyResults)
  }

  const runSimulation = useCallback(() => {
    if (simulationTimerRef.current) {
      clearTimeout(simulationTimerRef.current)
    }

    const requestId = ++simulationRequestRef.current
    setIsSimulating(true)

    simulationTimerRef.current = setTimeout(() => {
      const simulationResults = simulateYear(simulationInputs)

      if (requestId === simulationRequestRef.current) {
        setResults(simulationResults)
        setIsSimulating(false)
      }
      simulationTimerRef.current = null
    }, 200)
  }, [simulationInputs])

  useEffect(() => {
    runSimulation()

    return () => {
      if (simulationTimerRef.current) {
        clearTimeout(simulationTimerRef.current)
        simulationTimerRef.current = null
      }
    }
  }, [runSimulation])

  useEffect(() => {
    if (consumption.type !== 'personalizado' && consumption.mode === 'daily') {
      const newProfile = generateSyntheticProfile(consumption.type, consumption.dailyConsumption)
      setConsumption(prev => ({ ...prev, hourlyProfile: newProfile }))
    }
  }, [consumption.type, consumption.dailyConsumption, consumption.mode])

  const handleConsumptionChange = (newConsumption: ConsumptionProfile) => {
    if (newConsumption.type !== 'personalizado' && newConsumption.mode === 'daily') {
      const newProfile = generateSyntheticProfile(newConsumption.type, newConsumption.dailyConsumption)
      setConsumption({ ...newConsumption, hourlyProfile: newProfile })
    } else {
      setConsumption(newConsumption)
    }
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <motion.header 
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5, ease: [0.25, 0.1, 0.25, 1] }}
        className="glass-header sticky top-0 z-50"
      >
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <motion.div 
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-100 dark:bg-green-900/30"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
            >
              <BatteryCharging className="h-5 w-5 text-green-600 dark:text-green-400" />
            </motion.div>
            <div>
              <h1 className="text-lg font-semibold text-foreground">Grid-Zero Sizing Platform</h1>
              <p className="text-sm text-muted-foreground font-normal">Dimensionamento Tecnico e Economico</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ProjectManager
              projectName={projectName}
              projectId={projectId}
              onProjectNameChange={setProjectName}
              onProjectLoad={handleProjectLoad}
              onNewProject={handleNewProject}
              consumption={consumption}
              generation={generation}
              battery={battery}
              generator={generator}
              tariff={tariff}
              analysisMode={analysisMode}
              windowClipping={windowClipping}
            />
            <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
              <Button
                className={`btn-gradient rounded-xl transition-all ${isSimulating ? 'animate-pulse' : ''}`}
                size="sm"
                onClick={runSimulation}
                disabled={isSimulating}
              >
                <RefreshCw className={`mr-2 h-4 w-4 ${isSimulating ? 'animate-spin' : ''}`} />
                Simular
              </Button>
            </motion.div>
            <ThemeToggle />
          </div>
        </div>
      </motion.header>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-6">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <FadeIn delay={0.1}>
            <ScrollArea className="w-full">
              <TabsList className="inline-flex w-max gap-1 p-1.5 bg-secondary rounded-xl">
              <TabsTrigger value="consumption" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <Zap className="h-4 w-4" />
                <span className="hidden sm:inline">Consumo</span>{warningCount('consumption')}
              </TabsTrigger>
              <TabsTrigger value="battery" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <Battery className="h-4 w-4" />
                <span className="hidden sm:inline">Bateria</span>{warningCount('battery')}
              </TabsTrigger>
              <TabsTrigger value="pv" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <Sun className="h-4 w-4" />
                <span className="hidden sm:inline">Fotovoltaico</span>{warningCount('pv')}
              </TabsTrigger>
              <TabsTrigger value="tariff" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <DollarSign className="h-4 w-4" />
                <span className="hidden sm:inline">Tarifas</span>{warningCount('tariff')}
              </TabsTrigger>
              <TabsTrigger value="simulation" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <PlayCircle className="h-4 w-4" />
                <span className="hidden sm:inline">Simulacao</span>{warningCount('simulation')}
              </TabsTrigger>
              <TabsTrigger value="results" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <BarChart3 className="h-4 w-4" />
                <span className="hidden sm:inline">Resultados</span>{warningCount('results')}
              </TabsTrigger>
              <TabsTrigger value="economic" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <DollarSign className="h-4 w-4" />
                <span className="hidden sm:inline">Economico</span>{warningCount('economic')}
              </TabsTrigger>
              <TabsTrigger value="report" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <FileText className="h-4 w-4" />
                <span className="hidden sm:inline">Relatorio</span>{warningCount('report')}
              </TabsTrigger>
            </TabsList>
              <ScrollBar orientation="horizontal" />
            </ScrollArea>
          </FadeIn>

          {/* CONSUMPTION TAB */}
          <TabsContent value="consumption" className="space-y-6" asChild>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
            <AnalysisModeSelector 
              mode={analysisMode} 
              onChange={setAnalysisMode} 
            />
            <ConsumptionInputs 
                consumption={consumption}
                onChange={handleConsumptionChange}
                results={results}
                referenceYear={tariff.referenceYear}
              />
            </motion.div>
          </TabsContent>

          {/* BATTERY TAB */}
          <TabsContent value="battery" className="space-y-6" asChild>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
              <BatteryInputs
                battery={battery}
                onChange={setBattery}
                initialSocCalculated={results.days?.[0]?.startSoc}
                socIterations={results.days?.[0]?.iterations}
                life={batteryLife(battery, resolveInvestment(investment), results.scenarios?.pvBess.dischargedKwh ?? results.dischargedEnergy ?? 0)}
              />
              <GeneratorInputs 
                generator={generator} 
                onChange={setGenerator} 
              />
            </motion.div>
          </TabsContent>

          {/* PV TAB */}
          <TabsContent value="pv" className="space-y-6" asChild>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
              <GenerationInputs 
                generation={generation} 
                onChange={setGeneration} 
              />
            </motion.div>
          </TabsContent>

          {/* TARIFF TAB */}
          <TabsContent value="tariff" className="space-y-6" asChild>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
              <TariffInputs
                tariff={tariff}
                onChange={setTariff}
                gridExport={results.gridExport}
                months={results.months}
              />
            </motion.div>
          </TabsContent>

          {/* SIMULATION TAB */}
          <TabsContent value="simulation" className="space-y-6" asChild>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
              <SimulationTab
                data={selectedDay?.hourlyData ?? results.hourlyData}
                days={results.days}
                selectedDate={selectedDay?.day.date ?? selectedDate}
                onSelectDate={setSelectedDate}
                isRunning={isSimulating}
                tariff={tariff}
                months={results.months}
                inputs={simulationInputs}
                projectName={projectName}
                gridChargeShortfallKwh={selectedDay?.gridChargeShortfallKwh ?? 0}
              />
            </motion.div>
          </TabsContent>

          {/* RESULTS TAB */}
          <TabsContent value="results" className="space-y-6" asChild>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
              {(results.warnings?.length ?? 0) > 0 && <Collapsible defaultOpen={false}>
                <div className="glass-card rounded-xl border border-amber-500/40 p-4">
                  <CollapsibleTrigger asChild><Button variant="ghost" className="flex w-full items-center justify-between"><span className="flex items-center gap-2"><AlertTriangle className="size-4 text-amber-600" />Avisos ({results.warnings?.length ?? 0})</span><ChevronDown className="size-4" /></Button></CollapsibleTrigger>
                  <CollapsibleContent className="mt-3 flex flex-col gap-3">
                    {results.warnings?.map((warning) => <div key={warning.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/60 p-3"><p className="flex items-start gap-2 text-sm"><AlertTriangle className={warning.severity === 'error' ? 'mt-0.5 size-4 text-destructive' : 'mt-0.5 size-4 text-amber-600'} />{warning.message}</p><Button size="sm" variant="outline" onClick={() => { setActiveTab(warning.tab); if (warning.field) window.setTimeout(() => document.getElementById(warning.field!)?.focus(), 50) }}>Ir para o campo</Button></div>)}
                  </CollapsibleContent>
                </div>
              </Collapsible>}
              <ScenarioComparison results={results} battery={battery} generation={generation} investment={investment} analysisMode={analysisMode} />
              <KPICards 
                results={results} 
                batteryEnabled={battery.enabled}
                generatorEnabled={generator.enabled}
              />
              {results.days && selectedDay && <DaySelector days={results.days} selectedDate={selectedDay.day.date} onSelectDate={setSelectedDate} />}
              <div className="grid gap-6 lg:grid-cols-2">
                <EnergyChart data={selectedDay?.hourlyData ?? results.hourlyData} contractedDemand={tariff.contractedDemand} />
                {battery.enabled && analysisMode === 'pv-bess' && (
                  <BatteryChart 
                    data={selectedDay?.hourlyData ?? results.hourlyData} 
                    minSoc={Math.max(battery.minSoc, 100 - battery.dod, battery.arbitrageMinSoc)} 
                  />
                )}
              </div>
              <EnergyFlow
                days={results.days ?? []}
                selectedDay={selectedDay}
                capacityKwh={battery.capacity * (battery.quantity ?? 1)}
              />
              <ComparisonChart results={results} />
              <MonthlyChart 
                results={results} 
                monthlyConsumption={consumption.monthlyProfile}
                generation={generation}
                simulationInputs={{ consumption, generation, windowClipping, battery, generator, tariff, analysisMode }}
              />
              <InsightsPanel 
                results={results} 
                batteryEnabled={battery.enabled && analysisMode === 'pv-bess'}
                tariff={tariff}
                battery={battery}
              />
            </motion.div>
          </TabsContent>

          {/* ECONOMIC TAB */}
          <TabsContent value="economic" className="space-y-6" asChild>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
              <EconomicAnalysis 
                results={results}
                tariff={tariff}
                analysisMode={analysisMode}
              />
              <ScenarioComparison results={results} battery={battery} generation={generation} investment={investment} analysisMode={analysisMode} />
              <InvestmentAnalysis
                economic={results.economic}
                battery={battery}
                investment={investment}
                generation={generation}
                analysisMode={analysisMode}
                scenarios={results.scenarios}
                onInvestmentChange={setInvestment}
              />
            </motion.div>
          </TabsContent>

          {/* REPORT TAB */}
          <TabsContent value="report" className="space-y-6" asChild>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
              <ReportGenerator 
                results={results}
                consumption={consumption}
                generation={generation}
                battery={battery}
                tariff={tariff}
                analysisMode={analysisMode}
                projectName={projectName}
              />
            </motion.div>
          </TabsContent>
        </Tabs>
      </main>

      {/* Footer */}
      <motion.footer 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5, duration: 0.5 }}
        className="border-t border-border bg-card py-4"
      >
        <div className="container mx-auto px-4 text-center text-xs text-muted-foreground">
          Grid-Zero Sizing Platform - Dimensionamento tecnico e economico de sistemas de armazenamento
        </div>
      </motion.footer>
    </div>
  )
}
