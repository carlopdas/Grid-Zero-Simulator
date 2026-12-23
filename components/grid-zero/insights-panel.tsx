"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { BatteryConfig, SimulationResults, TariffConfig } from "@/lib/grid-zero-types"
import { buildInsights, type InsightSeverity } from "@/lib/insights"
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

export function InsightsPanel({ results, batteryEnabled, tariff, battery }: InsightsPanelProps) {
  const insights = buildInsights(results, tariff, battery, batteryEnabled)

  return (
    <div className="space-y-6">
      {/* Concept Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <ConceptCard
          title="Grid Zero"
          description="Operação onde a exportação de energia para rede é mantida em zero por controle dinâmico do inversor, garantindo conformidade regulatória."
          icon={<Zap className="h-5 w-5 text-primary" />}
        />
        <ConceptCard
          title="Curtailment"
          description="Energia solar disponível porém não utilizada devido a restrições operacionais do modo Grid Zero quando geração excede demanda."
          icon={<AlertTriangle className="h-5 w-5 text-solar" />}
        />
        <ConceptCard
          title="Autoconsumo"
          description="Percentual da geração fotovoltaica efetivamente utilizada localmente para suprir a carga instantânea."
          icon={<Sun className="h-5 w-5 text-solar" />}
        />
        <ConceptCard
          title="Independência Energética"
          description="Percentual da carga total atendida por geração local, armazenamento e backup, sem necessidade da rede."
          icon={<Battery className="h-5 w-5 text-battery" />}
        />
      </div>

      {/* Dynamic Insights */}
      <Card className="glass-card border-0 animate-fade-in-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-foreground">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-600/20">
              <Lightbulb className="h-4 w-4 text-amber-400" />
            </div>
            Observações Automáticas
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
                O sistema está operando sem pontos de atenção nas regras avaliadas.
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
                  <p>{insight.suggestion}</p>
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
            Notas Técnicas
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            <strong className="text-foreground">Estratégia de Bateria:</strong> Armazenar excedente solar durante períodos de alta geração e descarregar durante déficits, sempre respeitando limites de SOC configurados.
          </p>
          <p>
            <strong className="text-foreground">Lógica do Gerador:</strong> Acionado automaticamente quando geração FV + descarga de bateria são insuficientes para atender a carga.
          </p>
          <p>
            <strong className="text-foreground">Garantia Grid Zero:</strong> A exportação para rede é sempre zero - qualquer excedente que não pode ser armazenado é curtailed (desperdiçado).
          </p>
          <p>
            <strong className="text-foreground">Window Clipping:</strong> Limitação percentual aplicada à geração máxima do inversor, simulando restrições operacionais ou despacho controlado.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
