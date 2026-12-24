import type { SimulationInputs, SimWarning, YearResult } from './grid-zero-types'
import { resolveGenerator } from './generator'
import { impliedFactorText, impliedMonthlyFactors } from './consumption'
import { fmtNum } from './format'
import { effectiveMinSoc, FINANCE_DEFAULTS, socBelow } from './finance'
import { resolveGeneration } from './generation'
import { referenceYearOf } from './calendar'

export function validateInputs(inputs: SimulationInputs, result?: Partial<YearResult>): SimWarning[] {
  const warnings: SimWarning[] = []
  const { battery, generation, consumption, tariff } = inputs
  const minimum = effectiveMinSoc(battery)
  const add = (id: string, tab: SimWarning['tab'], message: string, severity: SimWarning['severity'] = 'warning', field?: string) => warnings.push({ id, tab, message, severity, ...(field ? { field } : {}) })
  // Avisos da bateria só quando ela entra na simulação, e cada um só quando o campo é usado (item 11): antes, o estado
  // inicial, com a bateria desligada, já mostrava "A reserva está abaixo do SOC mínimo efetivo".
  const bessOn = battery.enabled && inputs.analysisMode === 'pv-bess'
  const manualSoc = battery.socMode === 'manual' // no modo automático o SOC inicial não é usado e o campo fica escondido
  if (bessOn && manualSoc && socBelow(battery.initialSoc, minimum)) add('initial-soc-low', 'battery', `SOC inicial ${fmtNum(battery.initialSoc, 2)}% abaixo do mínimo efetivo ${fmtNum(minimum, 2)}%: usando ${fmtNum(minimum, 2)}%`, 'warning', 'initialSoc')
  if (bessOn && manualSoc && battery.initialSoc > battery.maxSoc) add('initial-soc-high', 'battery', `SOC inicial acima do máximo ${fmtNum(battery.maxSoc, 2)}%; será limitado.`, 'warning', 'initialSoc')
  if (bessOn && battery.arbitrageEnabled && socBelow(battery.arbitrageMinSoc ?? 0, minimum)) add('reserve-below-min', 'battery', 'A reserva está abaixo do SOC mínimo efetivo.', 'warning', 'arbitrageMinSoc')
  // O SOC alvo do início da ponta só vale quando a bateria carrega pela rede (year-simulation.ts).
  const gridCharging = battery.arbitrageEnabled && tariff.enabled && battery.arbitrageStrategy !== 'solar_only'
  if (bessOn && gridCharging && (battery.targetSocAtPeakStart ?? 0) > battery.maxSoc) add('target-above-max', 'battery', 'O SOC alvo supera o SOC máximo.', 'warning', 'targetSocAtPeakStart')
  // Faixa de SOC vazia, quantidade e eficiência fora do que o motor usa (item 11, M8).
  if (bessOn) {
    if (battery.maxSoc <= minimum) add('soc-range-empty', 'battery', `O SOC máximo (${fmtNum(battery.maxSoc, 0)}%) não passa do mínimo efetivo (${fmtNum(minimum, 0)}%): a bateria fica sem energia útil.`, 'warning', 'maxSoc')
    if (!((battery.quantity ?? 1) >= 1)) add('battery-quantity-zero', 'battery', 'Quantidade de baterias abaixo de 1: a simulação usa 1 unidade.', 'warning', 'quantity')
    if (!((battery.efficiency ?? 0) > 0)) add('battery-efficiency-zero', 'battery', 'Eficiência da bateria em 0%: a bateria não devolve energia.', 'warning', 'efficiency')
    // lib/finance.ts troca ciclos garantidos de 0 pelo padrão, então o aviso diz qual número entra na conta.
    if (typeof battery.warrantedCycles === 'number' && !(battery.warrantedCycles > 0)) {
      const cycles = fmtNum(FINANCE_DEFAULTS.warrantedCycles, 0)
      // No intervalo fixo a vida útil não depende dos ciclos; só a perda anual usa o padrão.
      const effect = battery.replacementMode === 'fixed'
        ? `a perda anual da bateria usa ${cycles} ciclos (a vida útil segue o intervalo fixo).`
        : `a vida útil e a perda anual da bateria usam ${cycles} ciclos.`
      add('battery-cycles-zero', 'battery', `Ciclos garantidos em ${fmtNum(battery.warrantedCycles, 0)}: ${effect}`, 'warning', 'warrantedCycles')
    }
    // C-rate (item 11d): dado do fabricante que o motor não usa para limitar a potência; o aviso confere as potências
    // informadas com ele, por unidade.
    const cRate = battery.cRate
    if (typeof cRate === 'number' && cRate > 0 && battery.capacity > 0) {
      const limit = cRate * battery.capacity
      const over = (power: number) => Number.isFinite(power) && power > limit * (1 + 1e-6)
      const charge = over(battery.chargePower), discharge = over(battery.dischargePower)
      if (charge || discharge) {
        const what = charge && discharge
          ? `As potências de carga e de descarga (${fmtNum(battery.chargePower, 2)} e ${fmtNum(battery.dischargePower, 2)} kW por unidade) passam`
          : charge ? `A potência de carga (${fmtNum(battery.chargePower, 2)} kW por unidade) passa` : `A potência de descarga (${fmtNum(battery.dischargePower, 2)} kW por unidade) passa`
        add('battery-power-above-crate', 'battery', `${what} do limite pelo C-rate da aba (${fmtNum(cRate, 2)} C × ${fmtNum(battery.capacity, 2)} kWh = ${fmtNum(limit, 2)} kW). A simulação usa as potências informadas; confira o C-rate e as potências com o datasheet.`, 'warning', 'cRate')
      }
    }
  }
  if (bessOn && Math.abs((battery.minSoc ?? 0) - (100 - (battery.dod ?? 100))) > 0.5) add('dod-soc-mismatch', 'battery', 'DOD e SOC mínimo estão divergentes.', 'warning', 'dod')
  // Geração específica com a geração do ano que o motor usa (lib/generation.ts, item 11c), não com o total guardado.
  // No modo manual a tela diz que não se aplica.
  const resolvedGeneration = resolveGeneration(generation, referenceYearOf(tariff))
  if (generation.installedPower > 0 && resolvedGeneration.source !== 'manual' && inputs.analysisMode !== 'load-only') {
    const annual = resolvedGeneration.annualKwh
    const specific = annual / generation.installedPower
    if (Number.isFinite(specific) && (specific < 1100 || specific > 2000)) add('specific-yield', 'pv', `Geração específica ${fmtNum(specific, 0)} kWh/kWp/ano fora de 1.100–2.000.`, 'warning', 'installed')
  }
  if (tariff.currentMonthlyBill > 0 && result?.months?.length) {
    const selected = tariff.billReferenceMonth == null ? null : result.months[tariff.billReferenceMonth - 1]
    const estimate = selected?.billBefore.total ?? result.months.reduce((sum, month) => sum + month.billBefore.total, 0) / result.months.length
    const difference = (estimate - tariff.currentMonthlyBill) / tariff.currentMonthlyBill
    if (Math.abs(difference) > 0.1) add('bill-divergence', 'tariff', `Fatura estimada ${estimate.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} diverge ${fmtNum(Math.abs(difference * 100))}% da informada.`, 'warning', 'currentMonthlyBill')
  }
  if (tariff.currentMonthlyBill > 0 && (result?.economic?.savingsCapApplied ?? false)) add('savings-cap', 'tariff', `A trava cortou ${(result?.economic?.savingsCapCut ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}/mês; indica erro nos dados.`, 'error', 'currentMonthlyBill')
  if (result?.gridChargeShortfallKwh && result.gridChargeShortfallKwh > 0.01) add('grid-charge-shortfall', 'battery', `Carga da rede insuficiente: faltaram ${fmtNum(result.gridChargeShortfallKwh)} kWh no ano para chegar ao SOC alvo.`, 'warning', 'arbitrageDailyLimit')
  if (consumption.weekly?.monthlyMode === 'kwh' && consumption.weekly.monthlyKwh.some((value) => value === 0)) add('zero-month-consumption', 'consumption', 'Há mês com consumo zero no modo kWh.', 'warning', 'monthlyKwh')
  // Item 6 (C1): no modo kWh, o total de cada mês vem da aba 12 meses e os kW horários só dão a forma da curva.
  // Sem campo: os campos dos 12 meses ficam numa aba interna que não está montada; o botão abre a aba Consumo.
  if (consumption.weekly?.monthlyMode === 'kwh') {
    const year = tariff.referenceYear ?? new Date().getFullYear()
    const factors = impliedMonthlyFactors(consumption.weekly, year)
    const known = factors.filter((value): value is number => value !== null)
    const scale = impliedFactorText(consumption.weekly, year)
    if (scale && known.some((value) => Math.abs(value - 1) > 0.05)) add('monthly-kwh-fixes-total', 'consumption', `Os kWh da aba 12 meses fixam o consumo de cada mês: os kW horários só dão a forma da curva (os perfis são multiplicados ${scale}, conforme o mês). Para a energia seguir os kW horários, use Fator.`, 'info')
    const lost = factors.map((value, month) => value === null ? Math.max(0, consumption.weekly!.monthlyKwh[month] ?? 0) : 0).reduce((a, b) => a + b, 0)
    if (lost > 0) add('monthly-kwh-without-profile', 'consumption', `Há kWh informados em meses sem nenhum perfil de carga (${lost.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} kWh/ano): sem perfil, esse consumo não entra na simulação.`, 'warning')
  }
  if (result?.scenarios && result.scenarios.pvBess.annualSavings < result.scenarios.pvOnly.annualSavings - 0.01) add('battery-increases-bill', 'battery', 'A bateria aumenta a fatura neste cenário; revise potência, estratégia e janela de operação.', 'warning', 'arbitrageStrategy')
  // REN ANEEL 1.000/2021: a ponta tem 3 horas consecutivas (item 11b, M3).
  if (tariff.enabled) {
    const peakLength = (((tariff.peakHours.end - tariff.peakHours.start) % 24) + 24) % 24
    if (Math.abs(peakLength - 3) > 1e-9) add('peak-not-3h', 'tariff', `Horário de ponta com ${fmtNum(peakLength, 1)} h. Pela REN ANEEL 1.000/2021 a ponta tem 3 horas consecutivas, definidas pela distribuidora.`, 'info', 'peakHours')
  }
  if (bessOn && battery.arbitrageEnabled && !tariff.enabled) add('arbitrage-without-tariff', 'battery', 'Arbitragem ligada sem tarifa: sem horário de ponta, a bateria opera em autoconsumo.', 'info', 'arbitrageEnabled')
  // Injeção na rede (item 5).
  if (tariff.gridMode === 'net-metering' && inputs.analysisMode !== 'load-only') {
    const kwh = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} kWh`
    if (tariff.gdType !== 'GD1' && (tariff.fioBRate ?? 0) <= 0 && (tariff.fioBRatePeak ?? 0) <= 0) add('fio-b-missing', 'tariff', 'Com injeção e GD II ou III, informe a TUSD Fio B: sem ela, a energia compensada não paga o Fio B da Lei 14.300.', 'warning', 'fioBRate')
    if (tariff.gdType === 'GD3') add('gd3-partial', 'tariff', 'GD III também paga 40% da TUSD Fio A e os encargos P&D, EE e TFSEE sobre a energia compensada, que não estão na conta.', 'info', 'gdType')
    if (result?.creditFromTe === false && (result?.crossPostoCreditKwh ?? 0) > 0.01) add('credit-te-missing', 'tariff', `${kwh(result.crossPostoCreditKwh ?? 0)}/ano de consumo foram abatidos por crédito do outro posto sem as TE dos postos: da fora ponta para a ponta a conta usou a relação das tarifas totais, que dá menos crédito, e da ponta para a fora ponta, 1 para 1. Informe a TE ponta e fora ponta.`, 'info', 'tePeak')
    const compensatedPeak = result?.months?.reduce((s, m) => s + m.compensatedPeak, 0) ?? 0
    if (tariff.gdType !== 'GD1' && compensatedPeak > 0.01 && tariff.fioBRatePeak === undefined && (tariff.fioBRate ?? 0) > 0) add('fio-b-peak-missing', 'tariff', `${kwh(compensatedPeak)}/ano de consumo na ponta foram compensados com a TUSD Fio B de fora ponta, porque a de ponta está vazia. No A4 Verde a de ponta costuma ser bem maior: informe-a.`, 'info', 'fioBRatePeak')
    if (tariff.gdType === 'GD1' && !tariff.accessRequestDate && tariff.fioBSharePercent == null) add('gd1-without-date', 'tariff', 'Com injeção, o tipo de GD está em GD I (sem Fio B até 2045) e não há data do pedido de acesso: GD I vale só para pedidos até 07/01/2023.', 'info', 'accessDate')
    const year = tariff.referenceYear ?? new Date().getFullYear()
    if (tariff.gdType === 'GD2' && tariff.fioBSharePercent == null && year < 2029 && (result?.fioBCost ?? 0) > 0) add('fio-b-rises', 'tariff', `O Fio B da GD II sobe a cada ano até 90% em 2028 e vai a 100% de 2029 em diante (premissa), mas o fluxo de caixa repete o percentual de ${year} em todos os anos: a economia dos anos seguintes fica um pouco maior do que a real.`, 'info', 'fioBSharePercent')
    if ((result?.unusedCreditsKwh ?? 0) > 1) add('credits-unused', 'tariff', `Sobram ${kwh(result?.unusedCreditsKwh ?? 0)}/ano de créditos: eles vencem em 60 meses sem uso.`, 'info', 'gridMode')
  }
  const generator = resolveGenerator(inputs.generator)
  if (generator.enabled && inputs.analysisMode !== 'load-only' && generator.nominalPower > 0) {
    const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    if (generator.dispatchMode === 'peak' && !tariff.enabled) add('generator-peak-without-tariff', 'battery', 'Gerador no modo "só no horário de ponta" com a tarifa desligada: sem ponta, ele não liga.', 'info', 'dispatchMode')
    if (generator.fuelPricePerLiter <= 0 || (generator.fuelInterceptLPerHKw <= 0 && generator.fuelSlopeLPerKwh <= 0)) add('generator-no-fuel-price', 'battery', 'Sem preço do diesel ou sem curva de consumo, a economia não desconta o combustível do gerador.', 'warning', 'fuelPricePerLiter')
    // Comparação com a mesma simulação sem o gerador (energia, demanda e trava), feita no motor.
    const net = result?.generatorNetSavings
    if (net !== undefined && net < -0.01) add('generator-uneconomic', 'battery', tariff.enabled
      ? `O gerador reduz a economia em ${brl(-net)}/ano: o diesel custa mais do que ele evita na fatura.`
      : `O gerador reduz a economia em ${brl(-net)}/ano: com a tarifa desligada, a fatura não entra na conta e só o diesel aparece.`, 'warning', 'dispatchMode')
  }
  if (result?.days?.some((day) => day.stable === false)) add('unstable-soc', 'battery', 'O SOC inicial não estabilizou após as iterações previstas.', 'warning', 'socMode')
  return warnings
}
