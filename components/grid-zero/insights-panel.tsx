"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { BatteryConfig, SimulationInputs, SimulationResults, TariffConfig } from "@/lib/grid-zero-types"
import { buildConcepts, buildInsights, buildTechnicalNotes, type InsightSeverity } from "@/lib/insights"
import { 
  Lightbulb, 
  Info, 
  AlertTriangle, 
  AlertOctagon,
  Battery,
  Sun,
  Zap
} from "lucide-react"

interface InsightsPanelProps {
  results: SimulationResults
  batteryEnabled: boolean
  tariff: TariffConfig
  battery: BatteryConfig
  inputs: SimulationInputs
}

const CONCEPT_ICONS: Record<string, React.ReactNode> = {
  "grid-mode": <Zap className="h-5 w-5 text-primary" />,
  surplus: <AlertTriangle className="h-5 w-5 text-solar" />,
  "self-consumption": <Sun className="h-5 w-5 text-solar" />,
  independence: <Battery className="h-5 w-5 text-battery" />,
}

const SEVERITY_LABELS: Record<InsightSeverity, string> = {
  critical: 'Crítica',
  attention: 'Atenção',
  info: 'Informativa',
}

interface ConceptCardProps {
  title: string
  description: string
  icon: React.ReactNode
}

function ConceptCard({ title, description, icon }: ConceptCardProps) {
  return (
    <Card className="glass-card border-0 transition-all">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base text-foreground">
          {icon}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground leading-relaxed">
          {description}
        </p>
      </CardContent>
    </Card>
  )
}

export function InsightsPanel({ results, batteryEnabled, tariff, battery, inputs }: InsightsPanelProps) {
  const insights = buildInsights(results, tariff, battery, batteryEnabled)
  const concepts = buildConcepts(inputs)
  const notes = buildTechnicalNotes(inputs)

  return (
    <div className="space-y-6">
      {/* Concept Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {concepts.map((concept) => (
          <ConceptCard key={concept.id} title={concept.title} description={concept.text} icon={CONCEPT_ICONS[concept.id]} />
        ))}
      </div>

      {/* Dynamic Insights */}
      <Card className="glass-card border-0 animate-fade-in-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-foreground">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-600/20">
              <Lightbulb className="h-4 w-4 text-amber-400" />
            </div>
            Observações automáticas
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            Análises baseadas nos resultados da simulação
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {insights.length === 0 ? (
            <Alert>
              <Info className="h-4 w-4" />
              <AlertTitle>Nenhuma observação com os dados atuais</AlertTitle>
              <AlertDescription>
                Nenhuma das regras avaliadas encontrou ponto de atenção. Os avisos da simulação ficam no topo da aba Resultados.
              </AlertDescription>
            </Alert>
          ) : (
            insights.map((insight) => (
              <Alert
                key={insight.id}
                variant={insight.severity === 'critical' ? 'destructive' : 'default'}
                className={
                  insight.severity === 'attention'
                    ? 'border-amber-500/40'
                    : insight.severity === 'info'
                      ? 'border-blue-500/40'
                      : undefined
                }
              >
                {insight.severity === 'critical' && <AlertOctagon className="h-4 w-4" />}
                {insight.severity === 'attention' && <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
                {insight.severity === 'info' && <Info className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
                <AlertTitle className="flex flex-wrap items-baseline justify-between gap-2">
                  <span>{insight.title}</span>
                  <span className="text-xs font-medium uppercase tracking-wide">{SEVERITY_LABELS[insight.severity]}</span>
                </AlertTitle>
                <AlertDescription>
                  <p className="font-medium text-foreground">{insight.value}</p>
                  {insight.suggestion && <p>{insight.suggestion}</p>}
                </AlertDescription>
              </Alert>
            ))
          )}
        </CardContent>
      </Card>

      {/* Technical Notes */}
      <Card className="glass-card border-0 animate-fade-in-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-foreground">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-slate-500/20 to-slate-600/20">
              <Info className="h-4 w-4 text-muted-foreground" />
            </div>
            Notas técnicas
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            Como a simulação trata cada equipamento com a configuração atual
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          {notes.map((note) => (
            <p key={note.id}>
              <strong className="text-foreground">{note.title}:</strong> {note.text}
            </p>
          ))}
          {notes.length === 0 && <p>Sem sistema: a simulação considera só a carga atendida pela rede.</p>}
        </CardContent>
      </Card>
    </div>
  )
}
