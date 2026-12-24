import type { BatteryConfig, SimulationInputs, SimulationResults, TariffConfig } from './grid-zero-types'
import { fmtBRL, fmtNum } from './format'
import { batteryUsableKwh, effectiveMinSoc } from './finance'
import { resolveGenerator } from './generator'

export type InsightSeverity = 'critical' | 'attention' | 'info'

export interface Insight {
  id: string
  severity: InsightSeverity
  title: string
  value: string
  suggestion: string
  magnitude: number
}

const SEVERITY_ORDER: Record<InsightSeverity, number> = { critical: 0, attention: 1, info: 2 }

function formatDayMonth(isoDate: string): string {
  const [, month, day] = isoDate.split('-')
  return month && day ? `${day}/${month}` : isoDate
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`
}

// Estratégia que o motor de fato usa (year-simulation.ts): sem tarifa não há ponta, e a bateria fica em autoconsumo.
type EffectiveStrategy = 'self' | 'auto_optimization' | 'arbitrage_only'
function effectiveStrategy(battery: BatteryConfig, tariff: TariffConfig): EffectiveStrategy {
  if (!(battery.arbitrageEnabled && tariff.enabled) || battery.arbitrageStrategy === 'solar_only') return 'self'
  return battery.arbitrageStrategy === 'arbitrage_only' ? 'arbitrage_only' : 'auto_optimization'
}

// Observações do painel e do relatório (revistas no item 10 do plano, 24/12/2026). Não repetem os avisos da
// simulação (validation.ts): a fatura que diverge da informada, a falta de recarga pela rede e o SOC inicial que não
// estabiliza já aparecem como avisos, com o botão que leva ao campo.
export function buildInsights(
  results: SimulationResults,
  tariff: TariffConfig,
  battery: BatteryConfig,
  batteryEnabled: boolean,
): Insight[] {
  const insights: Insight[] = []
  const days = results.days ?? []
  const rows = days.flatMap((day) => day.hourlyData)

  const tolerance = tariff.demandTolerancePercent ?? 5
  const demandLimit = tariff.contractedDemand * (1 + tolerance / 100)
  if (tariff.enabled && tariff.contractedDemand > 0) {
    let peak: { kw: number; date: string; hour: number } | null = null
    for (const day of days) {
      for (const row of day.hourlyData) {
        if (row.gridImport > demandLimit && (!peak || row.gridImport > peak.kw)) {
          peak = { kw: row.gridImport, date: day.day.date, hour: row.hour }
        }
      }
    }
    if (peak) {
      insights.push({
        id: 'demand-overrun',
        severity: 'critical',
        title: 'Ultrapassagem de demanda contratada',
        value: `${fmtNum(peak.kw)} kW em ${formatDayMonth(peak.date)} às ${formatHour(peak.hour)} · limite ${fmtNum(demandLimit)} kW`,
        suggestion: 'Reduza o pico com bateria ou gerador, ou reveja a demanda contratada.',
        magnitude: peak.kw - demandLimit,
      })
    }
  }

  // Sobra solar cortada no Grid Zero (com injeção, a sobra vai para a rede e não é cortada).
  const totalOriginal = rows.reduce((sum, row) => sum + row.originalGeneration, 0)
  const totalCurtailed = rows.reduce((sum, row) => sum + row.curtailed, 0)
  const curtailedShare = totalOriginal > 0 ? totalCurtailed / totalOriginal : 0
  if (totalOriginal > 0 && curtailedShare > 0.05) {
    // Quando o corte acontece: em dia não útil (fim de semana e feriado) e com a bateria já cheia (SOC máximo),
    // para a sugestão não pedir mais bateria quando ela já está cheia.
    let offDays = 0, withFullBattery = 0
    for (const day of days) {
      for (const row of day.hourlyData) {
        if (row.curtailed <= 0) continue
        if (!day.day.isBusinessDay) offDays += row.curtailed
        if (row.soc >= battery.maxSoc - 0.5) withFullBattery += row.curtailed
      }
    }
    const offDaysShare = offDays / totalCurtailed
    const fullShare = withFullBattery / totalCurtailed
    const mostlyOffDays = offDaysShare > 0.5
    const when = mostlyOffDays ? `; ${fmtNum(offDaysShare * 100, 0)}% em fins de semana e feriados` : ''
    const moreLoad = mostlyOffDays ? 'mais consumo nos fins de semana e feriados' : 'mais carga de dia'
    const injection = 'a injeção na rede (se a distribuidora permitir)'
    const strategy = effectiveStrategy(battery, tariff)
    const suggestion = !batteryEnabled
      ? `Uma bateria que guarde a sobra solar, ${moreLoad} ou ${injection} aproveitam essa energia.`
      : strategy === 'arbitrage_only'
        ? `Na estratégia só arbitragem a bateria não guarda sol. A otimização automática, ${moreLoad} ou ${injection} aproveitam essa energia.`
        : `${fullShare >= 0.5 ? `Em ${fmtNum(fullShare * 100, 0)}% do corte a bateria já está cheia` : `Em ${fmtNum((1 - fullShare) * 100, 0)}% do corte a bateria ainda não está cheia`}. ${moreLoad[0].toUpperCase()}${moreLoad.slice(1)} ou ${injection} aproveitam essa energia.`
    insights.push({
      id: 'high-curtailment',
      severity: 'attention',
      title: 'Sobra solar cortada',
      value: `${fmtNum(totalCurtailed, 0)} kWh/ano cortados (${fmtNum(curtailedShare * 100)}% da geração${when})`,
      suggestion,
      magnitude: curtailedShare,
    })
  }

  if (batteryEnabled) {
    const strategy = effectiveStrategy(battery, tariff)
    const businessDays = days.filter((day) => day.day.isBusinessDay)
    // Ciclo equivalente sobre a capacidade útil, a mesma definição do motor e do fluxo de caixa.
    // Só o uso baixo (menos de meio ciclo por dia útil) vira observação. O painel não simula de novo, então não
    // afirma o efeito de uma mudança: mostra fatos medidos e propõe o teste a fazer. O investimento total é digitado
    // na aba Econômico e não muda com a capacidade. Não chegar ao SOC alvo pela rede é o aviso grid-charge-shortfall.
    const capacity = batteryUsableKwh(battery)
    const quantity = Math.max(1, battery.quantity ?? 1)
    const maxDischarge = Math.max(0, battery.dischargePower * quantity)
    const minSoc = effectiveMinSoc(battery)
    if (businessDays.length > 0 && capacity > 0) {
      let discharged = 0
      let daysFull = 0 // dias úteis em que a bateria chega ao SOC máximo
      let peakNotFromBattery = 0 // carga da ponta atendida pela rede ou pelo gerador em horas com a bateria na potência máxima e ainda com energia
      let peakEndSoc = 0, peakDays = 0
      for (const day of businessDays) {
        let dayMaxSoc = 0
        let lastPeakSoc: number | null = null
        for (const row of day.hourlyData) {
          discharged += row.batteryDischarge
          if (row.soc > dayMaxSoc) dayMaxSoc = row.soc
          if (row.isPeakHour) {
            const rest = row.load - row.usefulGeneration - row.batteryDischarge
            if (rest > 1e-3 && row.soc > minSoc + 0.5 && row.batteryDischarge >= maxDischarge - 1e-6) peakNotFromBattery += rest
            lastPeakSoc = row.soc
          }
        }
        if (dayMaxSoc >= battery.maxSoc - 0.5) daysFull += 1
        if (lastPeakSoc !== null) { peakEndSoc += lastPeakSoc; peakDays += 1 }
      }
      const cyclesPerDay = discharged / businessDays.length / capacity
      const cycles = `${cyclesPerDay.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ciclos/dia útil`
      const smaller = 'Se for avaliar uma capacidade menor, ajuste também o investimento total na aba Econômico, que não muda sozinho.'
      if (cyclesPerDay < 0.5) {
        const base = { id: 'battery-underused', severity: 'attention' as const, title: 'Bateria pouco utilizada', magnitude: (0.5 - cyclesPerDay) / 0.5 }
        if (strategy === 'self') {
          insights.push({ ...base, value: `${cycles} · cheia em ${fmtNum(daysFull / businessDays.length * 100, 0)}% dos dias úteis`, suggestion: `A bateria descarrega menos de meio ciclo por dia útil. ${smaller}` })
        } else if (peakNotFromBattery > 0.05 * Math.max(discharged, 1)) {
          insights.push({ ...base, value: `${cycles} · ${fmtNum(peakNotFromBattery, 0)} kWh/ano da ponta vieram da rede ou do gerador em horas em que a bateria descarregava na potência máxima e ainda tinha energia`, suggestion: `A potência de descarga pode estar limitando: simule com uma potência maior e compare a economia. ${smaller}` })
        } else {
          const avgPeakEndSoc = peakDays > 0 ? peakEndSoc / peakDays : 0
          if (avgPeakEndSoc > minSoc + 5) {
            insights.push({
              ...base,
              value: `${cycles} · SOC médio de ${fmtNum(avgPeakEndSoc, 0)}% no fim da ponta`,
              suggestion: strategy === 'auto_optimization'
                ? `Em média, a bateria termina a ponta com energia guardada. Simule com um SOC alvo menor no início da ponta e compare a compra pela rede e a economia. ${smaller}`
                : `Em média, a bateria termina a ponta com energia guardada. ${smaller}`,
            })
          }
        }
      }
    }

    const chargeGrid = rows.reduce((sum, row) => sum + row.batteryChargeGrid, 0)
    const chargeSolar = rows.reduce((sum, row) => sum + row.batteryChargeSolar, 0)
    const totalCharge = chargeGrid + chargeSolar
    const gridShare = totalCharge > 0 ? chargeGrid / totalCharge : 0
    if (totalCharge > 0 && gridShare > 0.8) {
      insights.push({
        id: 'battery-grid-charge',
        severity: 'info',
        title: 'Bateria carregada quase toda pela rede',
        value: `${fmtNum(gridShare * 100)}% da carga (${fmtNum(chargeGrid, 0)} kWh/ano)`,
        suggestion: strategy === 'arbitrage_only'
          ? 'É o esperado na estratégia só arbitragem. Para guardar também a sobra solar, use a otimização automática.'
          : 'A energia que a bateria entrega na ponta vem na maior parte da rede, comprada fora da ponta.',
        magnitude: gridShare,
      })
    }
  }

  if (results.totalConsumed > 0 && results.generatorEnergy > results.totalConsumed * 0.1) {
    const generatorShare = results.generatorEnergy / results.totalConsumed
    // Só com preço do diesel e tarifa: sem preço, o aviso generator-no-fuel-price explica; sem tarifa, a economia é só
    // o diesel com o sinal trocado, e o aviso generator-uneconomic mostra o valor.
    const fuelCost = results.generatorFuelCost ?? 0
    insights.push({
      id: 'generator-share',
      severity: 'info',
      title: 'Uso significativo do gerador',
      value: `${fmtNum(generatorShare * 100)}% da carga (${fmtNum(results.generatorEnergy, 0)} kWh/ano)`,
      suggestion: fuelCost > 0 && tariff.enabled
        ? `O diesel, ${fmtBRL(fuelCost)}/ano, já está descontado da economia calculada.`
        : '',
      magnitude: generatorShare,
    })
  }

  return insights.sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.magnitude - a.magnitude,
  )
}

export interface PanelNote { id: string; title: string; text: string }

// Conceitos do topo do painel, conforme o modo de ligação à rede.
export function buildConcepts(inputs: Pick<SimulationInputs, 'tariff'>): PanelNote[] {
  const injection = inputs.tariff.gridMode === 'net-metering'
  return [
    injection
      ? { id: 'grid-mode', title: 'Injeção na rede', text: 'A sobra solar vai para a rede e vira crédito de energia, que abate o consumo do mês e dos meses seguintes, pela Lei 14.300/2022.' }
      : { id: 'grid-mode', title: 'Grid Zero', text: 'Operação ligada à rede sem exportar energia: o controle do inversor mantém a injeção em zero.' },
    injection
      ? { id: 'surplus', title: 'Créditos de energia', text: 'O crédito abate primeiro o consumo do mesmo posto tarifário e depois o do outro, pela relação das tarifas, com a parcela do Fio B da lei para o tipo de GD ou a informada na tarifa.' }
      : { id: 'surplus', title: 'Sobra cortada', text: 'Energia solar que o sistema poderia gerar, mas que é cortada porque a carga e a bateria não a usam e a exportação é zero.' },
    { id: 'self-consumption', title: 'Autoconsumo', text: 'Parte da geração fotovoltaica usada no próprio local, direto pela carga ou guardada na bateria e usada depois.' },
    { id: 'independence', title: 'Independência energética', text: 'Parte do consumo atendida sem comprar energia da rede: sol, bateria e gerador. A energia comprada para carregar a bateria conta como compra.' },
  ]
}

// Notas técnicas: como o motor trata cada equipamento com a configuração atual.
export function buildTechnicalNotes(inputs: Pick<SimulationInputs, 'tariff' | 'battery' | 'generator' | 'generation' | 'windowClipping' | 'analysisMode'>): PanelNote[] {
  const { tariff, battery, generator, generation, windowClipping, analysisMode } = inputs
  const notes: PanelNote[] = []
  if (analysisMode !== 'load-only') {
    notes.push(tariff.gridMode === 'net-metering'
      ? { id: 'grid', title: 'Injeção na rede', text: 'A sobra solar que a carga e a bateria não usam vai para a rede, sem corte. Os créditos são compensados mês a mês, com o saldo passando para os meses seguintes.' }
      : { id: 'grid', title: 'Grid Zero', text: 'A exportação para a rede é sempre zero: a sobra solar que a carga e a bateria não usam é cortada.' })
    const inverterKw = generation.inverterAcPowerKw && generation.inverterAcPowerKw > 0 ? generation.inverterAcPowerKw : 0
    notes.push(inverterKw > 0
      ? { id: 'inverter', title: 'Limite do inversor', text: `A geração acima de ${fmtNum(inverterKw)} kW CA, a potência do inversor, é cortada (corte do inversor).` }
      : { id: 'inverter', title: 'Limite do inversor', text: `Sem a potência CA do inversor, o limite é ${fmtNum(windowClipping, 0)}% da potência instalada (window clipping), ${fmtNum(generation.installedPower * windowClipping / 100)} kW; a geração acima disso é cortada.` })
  }
  if (battery.enabled && analysisMode === 'pv-bess') {
    const strategy = effectiveStrategy(battery, tariff)
    // Opção do item 11e: guardar o sol para a ponta (sem compra da rede).
    const text = strategy === 'self'
      ? battery.solarForPeak && tariff.enabled
        ? 'Carrega só com a sobra solar. Nos dias com ponta, guarda essa energia e só descarrega na ponta; nos dias sem ponta, descarrega para a carga a qualquer hora.'
        : 'Carrega só com a sobra solar e descarrega para a carga a qualquer hora, entre o SOC mínimo e o máximo.'
      : strategy === 'auto_optimization'
        ? 'Carrega com a sobra solar até o SOC máximo e pela rede, na janela de carga, até o SOC alvo do início da ponta; descarrega só no horário de ponta.'
        : 'Carrega só pela rede, na janela de carga, e descarrega só no horário de ponta.'
    notes.push({ id: 'battery', title: 'Estratégia da bateria', text })
  }
  const gen = resolveGenerator(generator)
  if (gen.enabled && gen.nominalPower > 0 && analysisMode !== 'load-only') {
    const when = gen.dispatchMode === 'peak' ? 'Liga só no horário de ponta, nas horas' : 'Liga a qualquer hora'
    notes.push({ id: 'generator', title: 'Gerador', text: `${when} em que o sol e a bateria não atendem a carga e a falta chega à potência mínima (${fmtNum(gen.minLoadPercent, 0)}% da nominal); abaixo disso, a rede atende. Não carrega a bateria e não injeta na rede.` })
  }
  return notes
}
