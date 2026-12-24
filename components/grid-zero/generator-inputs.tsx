"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { GeneratorConfig, GeneratorDispatchMode } from "@/lib/grid-zero-types"
import { generatorFuelLiters, generatorMinKw, resolveGenerator } from "@/lib/generator"
import { Fuel } from "lucide-react"
import { readNumber } from "@/lib/number-input"

interface GeneratorInputsProps {
  generator: GeneratorConfig
  onChange: (generator: GeneratorConfig) => void
}

const fmt = (value: number, digits = 1) => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
// Campo vazio ou inválido vale 0 e nenhum valor fica negativo (item 11, M8).
const toNumber = (text: string) => readNumber(text)

export function GeneratorInputs({ generator, onChange }: GeneratorInputsProps) {
  // Projetos salvos antes do item 3 não têm os campos novos: a tela mostra os mesmos valores padrão que o motor usa.
  const settings = resolveGenerator(generator)
  // Ao ligar ou editar, grava todos os campos (com os padrões que faltarem), para o projeto salvo não depender
  // de padrões que podem mudar depois.
  const complete = (): GeneratorConfig => ({ ...generator, dispatchMode: settings.dispatchMode, minLoadPercent: settings.minLoadPercent, fuelPricePerLiter: settings.fuelPricePerLiter, fuelInterceptLPerHKw: settings.fuelInterceptLPerHKw, fuelSlopeLPerKwh: settings.fuelSlopeLPerKwh })
  const handleToggle = (enabled: boolean) => {
    onChange({ ...complete(), enabled })
  }
  const update = (patch: Partial<GeneratorConfig>) => onChange({ ...complete(), ...patch })
  const half = settings.nominalPower / 2
  const litersHalf = generatorFuelLiters(settings, half)
  const litersFull = generatorFuelLiters(settings, settings.nominalPower)

  return (
    <Card className="glass-card border-0 animate-fade-in-up-delay-1">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg text-foreground">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-red-500/20 to-orange-600/20">
              <Fuel className="h-4 w-4 text-red-400" />
            </div>
            Gerador a Diesel
          </CardTitle>
          <Switch
            checked={generator.enabled}
            onCheckedChange={handleToggle}
          />
        </div>
        <CardDescription className="text-muted-foreground">
          Potência, regra de acionamento e custo do combustível
        </CardDescription>
      </CardHeader>
      {generator.enabled && (
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="nominalPower">Potência Nominal (kW)</Label>
            <Input
              id="nominalPower"
              type="number"
              min={0}
              step={0.1}
              value={generator.nominalPower || ''}
              onChange={(e) => update({ nominalPower: toNumber(e.target.value) })}
              placeholder="0.00"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dispatchMode">Regra de acionamento</Label>
            <Select value={settings.dispatchMode} onValueChange={(value) => update({ dispatchMode: value as GeneratorDispatchMode })}>
              <SelectTrigger id="dispatchMode" aria-label="Regra de acionamento"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="peak">Só no horário de ponta</SelectItem>
                <SelectItem value="any_deficit">Sempre que faltar energia (substitui a rede)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="minLoadPercent">Potência mínima (% da nominal)</Label>
              <Input id="minLoadPercent" type="number" min={0} max={100} step={1} value={settings.minLoadPercent} onChange={(e) => update({ minLoadPercent: readNumber(e.target.value, { max: 100 }) })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="fuelPricePerLiter">Preço do diesel (R$/L)</Label>
              <Input id="fuelPricePerLiter" type="number" min={0} step={0.01} value={settings.fuelPricePerLiter} onChange={(e) => update({ fuelPricePerLiter: toNumber(e.target.value) })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="fuelInterceptLPerHKw">Consumo em vazio (L/h por kW nominal)</Label>
              <Input id="fuelInterceptLPerHKw" type="number" min={0} step={0.001} value={settings.fuelInterceptLPerHKw} onChange={(e) => update({ fuelInterceptLPerHKw: toNumber(e.target.value) })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="fuelSlopeLPerKwh">Consumo por kWh entregue (L/kWh)</Label>
              <Input id="fuelSlopeLPerKwh" type="number" min={0} step={0.001} value={settings.fuelSlopeLPerKwh} onChange={(e) => update({ fuelSlopeLPerKwh: toNumber(e.target.value) })} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Pela curva: {fmt(litersHalf)} L/h a 50% e {fmt(litersFull)} L/h a 100% da potência. Confira com o consumo do datasheet do gerador.
          </p>
          <p className="text-xs text-muted-foreground">
            {settings.dispatchMode === 'peak'
              ? `Liga só no horário de ponta, quando sol e bateria não atendem a carga e a falta chega a ${fmt(generatorMinKw(settings))} kW. Abaixo disso, a rede atende.`
              : `Liga em qualquer hora em que sol e bateria não atendem a carga e a falta chega a ${fmt(generatorMinKw(settings))} kW. Fora da ponta o diesel costuma custar mais que a rede.`}
            {' '}O custo do diesel é descontado da economia.
          </p>
        </CardContent>
      )}
    </Card>
  )
}
