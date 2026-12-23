import type { SimulationInputs, SimWarning, YearResult } from './grid-zero-types'

export function validateInputs(inputs: SimulationInputs, result?: Partial<YearResult>): SimWarning[] {
  const warnings: SimWarning[] = []
  const { battery, generation, consumption, tariff } = inputs
  const minimum = Math.max(battery.minSoc ?? 0, 100 - (battery.dod ?? 100), battery.arbitrageMinSoc ?? 0)
  const add = (id: string, tab: SimWarning['tab'], message: string, severity: SimWarning['severity'] = 'warning', field?: string) => warnings.push({ id, tab, message, severity, ...(field ? { field } : {}) })
  if (battery.initialSoc < minimum) add('initial-soc-low', 'battery', `SOC inicial ${battery.initialSoc}% abaixo do mínimo efetivo ${minimum}%: usando ${minimum}%`, 'warning', 'initialSoc')
  if (battery.initialSoc > battery.maxSoc) add('initial-soc-high', 'battery', `SOC inicial acima do máximo ${battery.maxSoc}%; será limitado.`, 'warning', 'initialSoc')
  if ((battery.arbitrageMinSoc ?? 0) < minimum) add('reserve-below-min', 'battery', 'A reserva está abaixo do SOC mínimo efetivo.', 'warning', 'arbitrageMinSoc')
  if ((battery.targetSocAtPeakStart ?? 0) > battery.maxSoc) add('target-above-max', 'battery', 'O SOC alvo supera o SOC máximo.', 'warning', 'targetSocAtPeakStart')
  if (Math.abs((battery.minSoc ?? 0) - (100 - (battery.dod ?? 100))) > 0.5) add('dod-soc-mismatch', 'battery', 'DOD e SOC mínimo estão divergentes.', 'warning', 'dod')
  if (generation.installedPower > 0) {
    const specific = generation.annualGeneration / generation.installedPower
    if (Number.isFinite(specific) && (specific < 1100 || specific > 2000)) add('specific-yield', 'pv', `Geração específica ${specific.toFixed(0)} kWh/kWp/ano fora de 1.100–2.000.`, 'warning', 'annualGeneration')
  }
  if (tariff.currentMonthlyBill > 0 && result?.months?.length) {
    const selected = tariff.billReferenceMonth == null ? null : result.months[tariff.billReferenceMonth - 1]
    const estimate = selected?.billBefore.total ?? result.months.reduce((sum, month) => sum + month.billBefore.total, 0) / result.months.length
    const difference = (estimate - tariff.currentMonthlyBill) / tariff.currentMonthlyBill
    if (Math.abs(difference) > 0.1) add('bill-divergence', 'tariff', `Fatura estimada ${estimate.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} diverge ${Math.abs(difference * 100).toFixed(1)}% da informada.`, 'warning', 'currentMonthlyBill')
  }
  if (tariff.currentMonthlyBill > 0 && (result?.economic?.savingsCapApplied ?? false)) add('savings-cap', 'tariff', `A trava cortou ${(result?.economic?.savingsCapCut ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}/mês; indica erro nos dados.`, 'error', 'currentMonthlyBill')
  if (result?.gridChargeShortfallKwh && result.gridChargeShortfallKwh > 0.01) add('grid-charge-shortfall', 'battery', `Carga da rede insuficiente: faltaram ${result.gridChargeShortfallKwh.toFixed(1)} kWh para o alvo.`, 'warning', 'arbitrageDailyLimit')
  if (consumption.weekly?.monthlyMode === 'kwh' && consumption.weekly.monthlyKwh.some((value) => value === 0)) add('zero-month-consumption', 'consumption', 'Há mês com consumo zero no modo kWh.', 'warning', 'monthlyKwh')
  if (result?.scenarios && result.scenarios.pvBess.annualSavings < result.scenarios.pvOnly.annualSavings) add('battery-increases-bill', 'battery', 'A bateria aumenta a fatura neste cenário; revise potência, estratégia e janela de operação.', 'warning', 'arbitrageStrategy')
  if (battery.arbitrageEnabled && !tariff.enabled) add('arbitrage-without-tariff', 'battery', 'Arbitragem ligada sem tarifa: sem horário de ponta, a bateria opera em autoconsumo.', 'info', 'arbitrageEnabled')
  if (result?.days?.some((day) => day.stable === false)) add('unstable-soc', 'battery', 'O SOC inicial não estabilizou após as iterações previstas.', 'warning', 'socMode')
  return warnings
}
