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
import { TabErrorBoundary } from "./tab-error-boundary"
import { Project, DEFAULT_INVESTMENT } from "@/lib/project-storage"
import { PRIVACY_TEXT } from "@/lib/privacy-text"
import { defaultBattery, defaultConsumption, defaultGeneration, defaultGenerator, defaultTariff } from "@/lib/defaults"
import { toast } from "sonner"
import { 
  ConsumptionProfile, 
  GenerationData, 
  BatteryConfig, 
  GeneratorConfig,
  TariffConfig,
  SimulationResults,
  AnalysisMode,
  InvestmentConfig,
} from "@/lib/grid-zero-types"
import { simulateYear, withSyntheticProfile } from "@/lib/simulation-engine"
import { batteryLife, effectiveMinSoc, resolveInvestment } from "@/lib/finance"
import { referenceYearOf } from "@/lib/calendar"
import { batteryBankKwh } from "@/lib/energy-flow"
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
  ChevronDown,
  TrendingUp
} from "lucide-react"

const defaultInvestment: InvestmentConfig = DEFAULT_INVESTMENT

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
    peakLoadKwh: 0,
    peakDeficitKwh: 0,
    peakCoveragePercent: 0,
    gridEnergySaved: 0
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
  // Muda a cada projeto aberto ou novo, para as abas que falharam tentarem de novo (item 8).
  const [projectRevision, setProjectRevision] = useState(0)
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
    setConsumption(withSyntheticProfile(project.consumption))
    setGeneration(project.generation)
    setBattery(project.battery)
    setGenerator(project.generator)
    setTariff(project.tariff)
    setAnalysisMode(project.analysisMode)
    setWindowClipping(project.windowClipping)
    // Projeto salvo antes do item 8 não tem investimento: volta ao padrão em vez de herdar o anterior.
    setInvestment(project.investment ?? defaultInvestment)
    setProjectRevision((value) => value + 1)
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
    setInvestment(defaultInvestment)
    setResults(emptyResults)
    setProjectRevision((value) => value + 1)
  }

  const runSimulation = useCallback(() => {
    if (simulationTimerRef.current) {
      clearTimeout(simulationTimerRef.current)
    }

    const requestId = ++simulationRequestRef.current
    setIsSimulating(true)

    simulationTimerRef.current = setTimeout(() => {
      // Um dado que o motor não consegue simular não deixa a tela presa em "Processando…" (item 8, M7).
      try {
        const simulationResults = simulateYear(simulationInputs)
        if (requestId === simulationRequestRef.current) {
          setResults(simulationResults)
          setIsSimulating(false)
        }
      } catch (error) {
        console.error('Erro na simulação:', error)
        if (requestId === simulationRequestRef.current) {
          setIsSimulating(false)
          toast.error('Não foi possível simular com os dados atuais. Os resultados mostrados são os da última simulação que deu certo.')
        }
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

  // O perfil sintético é refeito aqui, ao mudar ou abrir o consumo, numa atualização só (item 13f).
  const handleConsumptionChange = (newConsumption: ConsumptionProfile) => {
    setConsumption(withSyntheticProfile(newConsumption))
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
        {/* Item 13f: antes, tudo numa linha só pedia cerca de 1.090 px de conteúdo e não cabia em nenhuma janela abaixo
            de 1.280 px (o container fica em 1.024 px de 1.024 a 1.279). Agora, abaixo de 1.280 px (xl), título, Simular
            e tema ficam na primeira linha e o projeto na segunda; a partir daí, uma linha só. */}
        <div className="container mx-auto flex min-h-16 flex-wrap items-center justify-end gap-x-3 gap-y-2 px-4 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <motion.div 
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-100 dark:bg-green-900/30"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
            >
              <BatteryCharging className="h-5 w-5 text-green-600 dark:text-green-400" />
            </motion.div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-foreground sm:text-lg">Grid-Zero Sizing Platform</h1>
              <p className="hidden truncate text-sm font-normal text-muted-foreground sm:block">Dimensionamento Técnico e Econômico</p>
            </div>
          </div>
          <div className="order-last w-full xl:order-none xl:w-auto">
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
              investment={investment}
            />
          </div>
          <div className="flex shrink-0 items-center gap-2 xl:order-last">
            <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
              <Button
                className={`btn-gradient rounded-xl transition-all ${isSimulating ? 'animate-pulse' : ''}`}
                size="sm"
                onClick={runSimulation}
                disabled={isSimulating}
                aria-label="Simular"
              >
                <RefreshCw className={`h-4 w-4 sm:mr-2 ${isSimulating ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Simular</span>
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
                <span className="sr-only sm:not-sr-only">Consumo</span>{warningCount('consumption')}
              </TabsTrigger>
              <TabsTrigger value="battery" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <Battery className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only">Bateria</span>{warningCount('battery')}
              </TabsTrigger>
              <TabsTrigger value="pv" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <Sun className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only">Fotovoltaico</span>{warningCount('pv')}
              </TabsTrigger>
              <TabsTrigger value="tariff" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <DollarSign className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only">Tarifas</span>{warningCount('tariff')}
              </TabsTrigger>
              <TabsTrigger value="simulation" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <PlayCircle className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only">Simulação</span>{warningCount('simulation')}
              </TabsTrigger>
              <TabsTrigger value="results" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <BarChart3 className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only">Resultados</span>{warningCount('results')}
              </TabsTrigger>
              <TabsTrigger value="economic" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <TrendingUp className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only">Econômico</span>{warningCount('economic')}
              </TabsTrigger>
              <TabsTrigger value="report" className="glass-tab gap-2 rounded-xl px-4 data-[state=active]:text-foreground">
                <FileText className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only">Relatório</span>{warningCount('report')}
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
              <TabErrorBoundary key={`consumption-${projectRevision}`} tabName="Consumo">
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
              </TabErrorBoundary>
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
              <TabErrorBoundary key={`battery-${projectRevision}`} tabName="Bateria">
              <BatteryInputs
                battery={battery}
                onChange={setBattery}
                initialSocCalculated={results.days?.[0]?.startSoc}
                socIterations={results.days?.[0]?.iterations}
                life={batteryLife(battery, resolveInvestment(investment), results.scenarios?.pvBess.dischargedKwh ?? results.dischargedEnergy ?? 0)}
                peakHours={tariff.peakHours}
              />
              <GeneratorInputs 
                generator={generator} 
                onChange={setGenerator} 
              />
              </TabErrorBoundary>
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
              <TabErrorBoundary key={`pv-${projectRevision}`} tabName="Fotovoltaico">
              <GenerationInputs 
                generation={generation} 
                onChange={setGeneration} 
                referenceYear={referenceYearOf(tariff)}
              />
              </TabErrorBoundary>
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
              <TabErrorBoundary key={`tariff-${projectRevision}`} tabName="Tarifas">
              <TariffInputs
                tariff={tariff}
                onChange={setTariff}
                gridExport={results.gridExport}
                months={results.months}
              />
              </TabErrorBoundary>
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
              <TabErrorBoundary key={`simulation-${projectRevision}`} tabName="Simulação">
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
              </TabErrorBoundary>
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
              <TabErrorBoundary key={`results-${projectRevision}`} tabName="Resultados">
              {(results.warnings?.length ?? 0) > 0 && <Collapsible defaultOpen={false}>
                <div className="glass-card rounded-xl border border-amber-500/40 p-4">
                  <CollapsibleTrigger asChild><Button variant="ghost" className="flex w-full items-center justify-between"><span className="flex items-center gap-2"><AlertTriangle className="size-4 text-amber-600" />Avisos ({results.warnings?.length ?? 0})</span><ChevronDown className="size-4" /></Button></CollapsibleTrigger>
                  <CollapsibleContent className="mt-3 flex flex-col gap-3">
                    {results.warnings?.map((warning) => <div key={warning.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/60 p-3"><p className="flex items-start gap-2 text-sm"><AlertTriangle className={warning.severity === 'error' ? 'mt-0.5 size-4 text-destructive' : 'mt-0.5 size-4 text-amber-600'} />{warning.message}</p><Button size="sm" variant="outline" onClick={() => { setActiveTab(warning.tab); if (warning.field) window.setTimeout(() => document.getElementById(warning.field!)?.focus(), 50) }}>Ir para o campo</Button></div>)}
                  </CollapsibleContent>
                </div>
              </Collapsible>}
              <ScenarioComparison results={results} battery={battery} generation={generation} investment={investment} analysisMode={analysisMode} tariffEnabled={tariff.enabled} />
              <KPICards 
                results={results} 
                batteryEnabled={battery.enabled}
                generatorEnabled={generator.enabled}
              />
              {results.days && selectedDay && <DaySelector days={results.days} selectedDate={selectedDay.day.date} onSelectDate={setSelectedDate} />}
              <div className="grid gap-6 lg:grid-cols-2">
                <EnergyChart data={selectedDay?.hourlyData ?? results.hourlyData} contractedDemand={tariff.contractedDemand} inputs={simulationInputs} date={selectedDay?.day.date} />
                {battery.enabled && analysisMode === 'pv-bess' && (
                  <BatteryChart 
                    data={selectedDay?.hourlyData ?? results.hourlyData} 
                    minSoc={effectiveMinSoc(battery)} 
                  />
                )}
              </div>
              <EnergyFlow
                days={results.days ?? []}
                selectedDay={selectedDay}
                capacityKwh={batteryBankKwh(battery, analysisMode)}
              />
              <ComparisonChart results={results} />
              <MonthlyChart 
                results={results} 
                monthlyConsumption={consumption.monthlyProfile}
                generation={generation}
                simulationInputs={simulationInputs}
              />
              <InsightsPanel 
                results={results} 
                batteryEnabled={battery.enabled && analysisMode === 'pv-bess'}
                tariff={tariff}
                battery={battery}
                inputs={simulationInputs}
              />
              </TabErrorBoundary>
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
              <TabErrorBoundary key={`economic-${projectRevision}`} tabName="Econômico">
              <EconomicAnalysis 
                results={results}
                tariff={tariff}
                analysisMode={analysisMode}
              />
              <ScenarioComparison results={results} battery={battery} generation={generation} investment={investment} analysisMode={analysisMode} tariffEnabled={tariff.enabled} besideInvestment />
              <InvestmentAnalysis
                economic={results.economic}
                battery={battery}
                investment={investment}
                generation={generation}
                analysisMode={analysisMode}
                scenarios={results.scenarios}
                tariffEnabled={tariff.enabled}
                onInvestmentChange={setInvestment}
              />
              </TabErrorBoundary>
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
              <TabErrorBoundary key={`report-${projectRevision}`} tabName="Relatório">
              <ReportGenerator 
                results={results}
                consumption={consumption}
                generation={generation}
                battery={battery}
                tariff={tariff}
                analysisMode={analysisMode}
                projectName={projectName}
              />
              </TabErrorBoundary>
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
          Grid-Zero Sizing Platform · Dimensionamento técnico e econômico de sistemas de armazenamento
          <p className="mx-auto mt-1 max-w-3xl">{PRIVACY_TEXT.footer}</p>
        </div>
      </motion.footer>
    </div>
  )
}
