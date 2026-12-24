import type { BatteryConfig, ConsumptionProfile, GenerationData, GeneratorConfig, IrradianceData, TariffConfig } from './grid-zero-types'
import { DEFAULT_MONTHLY_IRRADIANCE } from './grid-zero-types'
import { DAYS_IN_MONTH, generateSolarFromIrradiance, generateSyntheticProfile } from './simulation-engine'

// Estado inicial da tela (movido de components/grid-zero/dashboard.tsx no item 8 do plano, sem mudar valores).
// A importação de projeto usa os mesmos valores para completar os campos que um arquivo antigo não traz.

export const defaultIrradiance: IrradianceData = {
  mode: 'monthly',
  annualAverage: DEFAULT_MONTHLY_IRRADIANCE.reduce((a, b) => a + b, 0) / 12,
  monthlyValues: [...DEFAULT_MONTHLY_IRRADIANCE]
}

export const defaultConsumption: ConsumptionProfile = {
  mode: 'daily',
  type: 'comercial',
  dailyConsumption: 100,
  weeklyConsumption: 700,
  monthlyConsumption: (100 * 365) / 12,
  annualConsumption: 36500,
  hourlyProfile: generateSyntheticProfile('comercial', 100),
  monthlyProfile: DAYS_IN_MONTH.map((days) => 100 * days)
}

const defaultMonthlyGeneration = DEFAULT_MONTHLY_IRRADIANCE.map((irr, index) => {
  const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][index]
  return generateSolarFromIrradiance(15, 80, irr).reduce((a, b) => a + b, 0) * daysInMonth
})
const defaultAnnualGeneration = defaultMonthlyGeneration.reduce((a, b) => a + b, 0)

// Item 11: o total do ano e a média do mês começavam em 0, embora a geração dos 12 meses já estivesse preenchida;
// a tela mostrava "Média mensal 0 kWh" e o aviso de geração específica 0 kWh/kWp/ano na primeira simulação.
export const defaultGeneration: GenerationData = {
  mode: 'synthetic',
  seasonalityMode: 'auto',
  hourlyGeneration: generateSolarFromIrradiance(15, 80, defaultIrradiance.annualAverage),
  installedPower: 15,
  performanceRatio: 80,
  irradiance: defaultIrradiance,
  annualGeneration: defaultAnnualGeneration,
  monthlyAverage: defaultAnnualGeneration / 12,
  monthlyGeneration: defaultMonthlyGeneration,
}

export const defaultBattery: BatteryConfig = {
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
  // Janelas alinhadas à ponta padrão de 3 h, 18 h às 21 h (item 11b).
  chargeWindowStart: 21,
  chargeWindowEnd: 18,
  dischargeWindowStart: 18,
  dischargeWindowEnd: 21,
  targetSocAtPeakStart: 95,
  costPerKwh: 1500,
  // Mesmo valor que a aba mostra e que um projeto salvo recebe ao abrir (item 11d).
  cRate: 0.5
}

export const defaultGenerator: GeneratorConfig = {
  enabled: false,
  nominalPower: 20
}

export const defaultTariff: TariffConfig = {
  enabled: false,
  energyRate: 0.85,
  te: 0.45,
  tusd: 0.40,
  peakRate: 2.75,
  offPeakRate: 0.53,
  contractedDemand: 0,
  demandRate: 25,
  // REN ANEEL 1.000/2021: 3 horas consecutivas definidas pela distribuidora. 18 h às 21 h é só o ponto de partida.
  peakHours: { start: 18, end: 21 },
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
