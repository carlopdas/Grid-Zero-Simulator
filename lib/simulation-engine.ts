import {
  SimulationInputs,
  SimulationResults,
  HourlySimulationResult,
  EconomicResults,
  SizingResults,
  COMMERCIAL_PROFILE,
  INDUSTRIAL_PROFILE,
  RESIDENTIAL_PROFILE,
  DEFAULT_SOLAR_PROFILE,
  BatteryStrategy,
} from './grid-zero-types'

export const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const

export function getFinalTariffRate(
  baseRate: number,
  taxes: { calculateWithTaxes?: boolean; icmsPercent?: number; pisPercent?: number; cofinsPercent?: number },
): number {
  if (!taxes.calculateWithTaxes) return baseRate
  const totalTax = Math.min(0.9999, Math.max(0,
    ((taxes.icmsPercent ?? 0) + (taxes.pisPercent ?? 0) + (taxes.cofinsPercent ?? 0)) / 100,
  ))
  return baseRate / (1 - totalTax)
}

export function runGridZeroSimulation(inputs: SimulationInputs): SimulationResults {
  const { consumption, generation, windowClipping, battery, generator, tariff, analysisMode } = inputs
  
  const hourlyData: HourlySimulationResult[] = []
  let currentSoc = battery.enabled ? battery.initialSoc : 0
  
  // Track SOC by origin (solar vs grid)
  let socSolar = 0
  let socGrid = 0
  
  const batteryQuantity = battery.quantity || 1
  const totalBatteryCapacity = battery.capacity * batteryQuantity
  const totalChargePower = battery.chargePower * batteryQuantity
  const totalDischargePower = battery.dischargePower * batteryQuantity
  const batteryEfficiency = battery.efficiency ?? 90
  const oneWayEfficiency = Math.sqrt(batteryEfficiency / 100)
  let clippingLoss = 0
  let finalDayStartingSoc = currentSoc
  
  // Counters
  let totalGenerated = 0
  let totalConsumed = 0
  let totalCurtailed = 0
  let totalStored = 0
  let totalStoredSolar = 0
  let totalStoredGrid = 0
  let totalDischarged = 0
  let totalDischargedSolar = 0
  let totalDischargedGrid = 0
  let totalGeneratorUsed = 0
  let totalSolarDirect = 0 // Solar consumed directly (not via battery)
  let potentialExport = 0
  let totalGridImport = 0
  let totalGridExport = 0
  let totalArbitrageCharge = 0
  let totalArbitrageDischarge = 0
  
  // Arbitrage settings
  const arbitrageEnabled = battery.arbitrageEnabled || false
  const arbitrageMinSoc = battery.arbitrageMinSoc ?? 10
  const arbitrageStrategy: BatteryStrategy = (battery.arbitrageStrategy as BatteryStrategy) || 'auto_optimization'
  const arbitrageDailyLimit = battery.arbitrageDailyLimit || 0
  let arbitrageChargedToday = 0
  
  // Configurable charge/discharge windows
  const chargeWindowStart = battery.chargeWindowStart ?? 21.5
  const chargeWindowEnd = battery.chargeWindowEnd ?? 17.5
  const dischargeWindowStart = battery.dischargeWindowStart ?? 17.5
  const dischargeWindowEnd = battery.dischargeWindowEnd ?? 21.5
  const targetSocAtPeakStart = battery.targetSocAtPeakStart ?? 95
  
  const absoluteMinSoc = Math.max(battery.minSoc ?? 20, 100 - (battery.dod ?? 80), arbitrageMinSoc)
  const maxSocLimit = battery.maxSoc ?? 100
  
  // Helper function to check if hour is in a window (handles wrap-around)
  const isInWindow = (hour: number, start: number, end: number): boolean => {
    const h = hour + 0.5 // Center of hour
    if (start <= end) {
      return h >= start && h < end
    } else {
      // Window wraps around midnight (e.g., 21:30 to 17:30 next day)
      return h >= start || h < end
    }
  }
  
  for (let index = 0; index < 72; index++) {
    const hour = index % 24
    if (index % 24 === 0) arbitrageChargedToday = 0
    if (index === 48) {
      finalDayStartingSoc = currentSoc
      hourlyData.length = 0
      totalGenerated = 0
      totalConsumed = 0
      totalCurtailed = 0
      totalStored = 0
      totalStoredSolar = 0
      totalStoredGrid = 0
      totalDischarged = 0
      totalDischargedSolar = 0
      totalDischargedGrid = 0
      totalGeneratorUsed = 0
      totalSolarDirect = 0
      potentialExport = 0
      totalGridImport = 0
      totalGridExport = 0
      totalArbitrageCharge = 0
      totalArbitrageDischarge = 0
      clippingLoss = 0
    }
    let originalGen = 0
    
    if (analysisMode !== 'load-only') {
      originalGen = generation.hourlyGeneration[hour] || 0
    }
    
    const load = consumption.hourlyProfile[hour] || 0
    const inverterLimit = Math.max(0, (generation.installedPower || 0) * (windowClipping / 100))
    const clippedGen = Math.min(originalGen, inverterLimit)
    const hourlyClippingLoss = Math.max(0, originalGen - clippedGen)
    clippingLoss += hourlyClippingLoss
    
    let usefulGen = 0
    let curtailed = 0
    let batteryCharge = 0
    let batteryChargeSolar = 0
    let batteryChargeGrid = 0
    let batteryDischarge = 0
    let batteryDischargeSolar = 0
    let batteryDischargeGrid = 0
    let generatorOutput = 0
    let deficit = 0
    let gridImport = 0
    let gridExport = 0
    
    const isPeakHour = tariff.enabled && 
      (hour + 0.5) >= tariff.peakHours.start && 
      (hour + 0.5) < tariff.peakHours.end
    
    // Use configurable windows for arbitrage logic
    const isInChargeWindow = isInWindow(hour, chargeWindowStart, chargeWindowEnd)
    const isInDischargeWindow = isInWindow(hour, dischargeWindowStart, dischargeWindowEnd)
    
    if (analysisMode === 'load-only') {
      usefulGen = 0
      deficit = load
      gridImport = load
      totalGridImport += gridImport
    } else if (battery.enabled && arbitrageEnabled && analysisMode === 'pv-bess') {
      // ARBITRAGE MODE
      
      // Step 1: Solar direct consumption
      usefulGen = Math.min(clippedGen, load)
      totalSolarDirect += usefulGen
      let remainingLoad = load - usefulGen
      let excessSolar = clippedGen - usefulGen
      
      // Step 2: Store excess solar
      if (excessSolar > 0 && currentSoc < maxSocLimit) {
        const availableCapacity = totalBatteryCapacity * (maxSocLimit - currentSoc) / 100
        const maxCharge = Math.min(
          excessSolar,
          totalChargePower,
          availableCapacity / oneWayEfficiency
        )
        
        const chargeEnergy = maxCharge * oneWayEfficiency
        batteryCharge += maxCharge
        batteryChargeSolar = maxCharge
        currentSoc += (chargeEnergy / totalBatteryCapacity) * 100
        socSolar += (chargeEnergy / totalBatteryCapacity) * 100
        currentSoc = Math.min(currentSoc, maxSocLimit)
        excessSolar -= maxCharge
        totalStored += chargeEnergy
        totalStoredSolar += chargeEnergy
      }
      
      curtailed = excessSolar
      totalCurtailed += curtailed
      
      // Step 3: Battery behavior by strategy
      if (arbitrageStrategy === 'auto_optimization') {
        if (isInDischargeWindow) {
          // DISCHARGE WINDOW (PEAK): Discharge battery
          if (remainingLoad > 0 && currentSoc > absoluteMinSoc) {
            const availableEnergy = totalBatteryCapacity * (currentSoc - absoluteMinSoc) / 100
            const maxDischarge = Math.min(remainingLoad, totalDischargePower, availableEnergy * oneWayEfficiency)
            
            // Proportional discharge from solar and grid origins
            const solarRatio = socSolar / (socSolar + socGrid || 1)
            const gridRatio = 1 - solarRatio
            
            batteryDischarge = maxDischarge
            batteryDischargeSolar = maxDischarge * solarRatio
            batteryDischargeGrid = maxDischarge * gridRatio
            
            currentSoc -= (maxDischarge / oneWayEfficiency / totalBatteryCapacity) * 100
            socSolar -= (batteryDischargeSolar / oneWayEfficiency / totalBatteryCapacity) * 100
            socGrid -= (batteryDischargeGrid / oneWayEfficiency / totalBatteryCapacity) * 100
            socSolar = Math.max(0, socSolar)
            socGrid = Math.max(0, socGrid)
            currentSoc = Math.max(currentSoc, absoluteMinSoc)
            
            remainingLoad -= batteryDischarge
            totalDischarged += batteryDischarge
            totalDischargedSolar += batteryDischargeSolar
            totalDischargedGrid += batteryDischargeGrid
            totalArbitrageDischarge += batteryDischargeGrid
          }
          
          if (remainingLoad > 0) {
            gridImport = remainingLoad
            totalGridImport += gridImport
            deficit = remainingLoad
          }
        } else if (isInChargeWindow) {
          // CHARGE WINDOW (OFF-PEAK): Buy for load, then charge battery from grid
          if (remainingLoad > 0) {
            gridImport = remainingLoad
            totalGridImport += gridImport
            deficit = remainingLoad
          }
          
          // Charge from grid for arbitrage
          const dailyLimit = arbitrageDailyLimit > 0 
            ? Math.max(0, arbitrageDailyLimit - arbitrageChargedToday)
            : Infinity
          
          const targetSoc = Math.min(targetSocAtPeakStart, maxSocLimit)
          const availableCapacity = totalBatteryCapacity * Math.max(0, targetSoc - currentSoc) / 100
          const remainingChargePower = totalChargePower - batteryCharge
          const maxArbitrageCharge = Math.min(
            (excessSolar > 0.1 ? 0 : availableCapacity / oneWayEfficiency),
            remainingChargePower,
            dailyLimit
          )
          
          if (maxArbitrageCharge > 0.1 && currentSoc < maxSocLimit) {
            const chargeEnergy = maxArbitrageCharge * oneWayEfficiency
            batteryCharge += maxArbitrageCharge
            batteryChargeGrid = maxArbitrageCharge
            currentSoc += (chargeEnergy / totalBatteryCapacity) * 100
            socGrid += (chargeEnergy / totalBatteryCapacity) * 100
            currentSoc = Math.min(currentSoc, maxSocLimit)
            gridImport += maxArbitrageCharge
            totalGridImport += maxArbitrageCharge
            totalArbitrageCharge += maxArbitrageCharge
            arbitrageChargedToday += maxArbitrageCharge
            totalStored += chargeEnergy
            totalStoredGrid += chargeEnergy
          }
        } else {
          // OUTSIDE WINDOWS: Just buy from grid for load (no battery action)
          if (remainingLoad > 0) {
            gridImport = remainingLoad
            totalGridImport += gridImport
            deficit = remainingLoad
          }
        }
      } else if (arbitrageStrategy === 'solar_only') {
        // Discharge for self-consumption anytime
        if (remainingLoad > 0 && currentSoc > absoluteMinSoc) {
          const availableEnergy = totalBatteryCapacity * (currentSoc - absoluteMinSoc) / 100
          const maxDischarge = Math.min(remainingLoad, totalDischargePower, availableEnergy * oneWayEfficiency)
          
          batteryDischarge = maxDischarge
          batteryDischargeSolar = maxDischarge // All from solar
          
          currentSoc -= (maxDischarge / oneWayEfficiency / totalBatteryCapacity) * 100
          socSolar -= (maxDischarge / oneWayEfficiency / totalBatteryCapacity) * 100
          socSolar = Math.max(0, socSolar)
          currentSoc = Math.max(currentSoc, absoluteMinSoc)
          
          remainingLoad -= batteryDischarge
          totalDischarged += batteryDischarge
          totalDischargedSolar += batteryDischargeSolar
        }
        
        if (remainingLoad > 0) {
          gridImport = remainingLoad
          totalGridImport += gridImport
          deficit = remainingLoad
        }
      } else if (arbitrageStrategy === 'arbitrage_only') {
        if (isInDischargeWindow) {
          // DISCHARGE WINDOW: Discharge maximum
          if (currentSoc > absoluteMinSoc) {
            const availableEnergy = totalBatteryCapacity * (currentSoc - absoluteMinSoc) / 100
            const maxDischarge = Math.min(totalDischargePower, remainingLoad, availableEnergy * oneWayEfficiency)
            
            const solarRatio = socSolar / (socSolar + socGrid || 1)
            
            batteryDischarge = maxDischarge
            batteryDischargeSolar = maxDischarge * solarRatio
            batteryDischargeGrid = maxDischarge * (1 - solarRatio)
            
            currentSoc -= (maxDischarge / oneWayEfficiency / totalBatteryCapacity) * 100
            socSolar -= (batteryDischargeSolar / oneWayEfficiency / totalBatteryCapacity) * 100
            socGrid -= (batteryDischargeGrid / oneWayEfficiency / totalBatteryCapacity) * 100
            socSolar = Math.max(0, socSolar)
            socGrid = Math.max(0, socGrid)
            currentSoc = Math.max(currentSoc, absoluteMinSoc)
            
            const dischargeForLoad = Math.min(batteryDischarge, remainingLoad)
            remainingLoad -= dischargeForLoad
            totalDischarged += batteryDischarge
            totalDischargedSolar += batteryDischargeSolar
            totalDischargedGrid += batteryDischargeGrid
            totalArbitrageDischarge += batteryDischargeGrid
          }
          
          if (remainingLoad > 0) {
            gridImport = remainingLoad
            totalGridImport += gridImport
            deficit = remainingLoad
          }
        } else if (isInChargeWindow) {
          // CHARGE WINDOW: Buy for load and charge battery
          if (remainingLoad > 0) {
            gridImport = remainingLoad
            totalGridImport += gridImport
            deficit = remainingLoad
          }
          
          const dailyLimit = arbitrageDailyLimit > 0 
            ? Math.max(0, arbitrageDailyLimit - arbitrageChargedToday)
            : Infinity
          
          const targetSoc = Math.min(targetSocAtPeakStart, maxSocLimit)
          const availableCapacity = totalBatteryCapacity * Math.max(0, targetSoc - currentSoc) / 100
          const remainingChargePower = totalChargePower - batteryCharge
          const maxArbitrageCharge = Math.min(
            (excessSolar > 0.1 ? 0 : availableCapacity / oneWayEfficiency),
            remainingChargePower,
            dailyLimit
          )
          
          if (maxArbitrageCharge > 0.1 && currentSoc < maxSocLimit) {
            const chargeEnergy = maxArbitrageCharge * oneWayEfficiency
            batteryCharge += maxArbitrageCharge
            batteryChargeGrid = maxArbitrageCharge
            currentSoc += (chargeEnergy / totalBatteryCapacity) * 100
            socGrid += (chargeEnergy / totalBatteryCapacity) * 100
            currentSoc = Math.min(currentSoc, maxSocLimit)
            gridImport += maxArbitrageCharge
            totalGridImport += maxArbitrageCharge
            totalArbitrageCharge += maxArbitrageCharge
            arbitrageChargedToday += maxArbitrageCharge
            totalStored += chargeEnergy
            totalStoredGrid += chargeEnergy
          }
        } else {
          // OUTSIDE WINDOWS: Just buy from grid for load
          if (remainingLoad > 0) {
            gridImport = remainingLoad
            totalGridImport += gridImport
            deficit = remainingLoad
          }
        }
      }

      if (generator.enabled && remainingLoad > 0) {
        generatorOutput = Math.min(remainingLoad, generator.nominalPower)
        remainingLoad -= generatorOutput
        gridImport = Math.max(0, gridImport - generatorOutput)
        totalGridImport = Math.max(0, totalGridImport - generatorOutput)
        totalGeneratorUsed += generatorOutput
        deficit = remainingLoad
      }
    } else if (clippedGen >= load) {
      // NON-ARBITRAGE: Gen >= Load
      usefulGen = load
      totalSolarDirect += load
      let excess = clippedGen - load
      
      if (battery.enabled && excess > 0 && analysisMode === 'pv-bess') {
        const availableCapacity = totalBatteryCapacity * (maxSocLimit - currentSoc) / 100
        const maxCharge = Math.min(
          excess,
          totalChargePower,
          availableCapacity / oneWayEfficiency
        )
        
        batteryCharge = maxCharge
        batteryChargeSolar = maxCharge
        currentSoc += (maxCharge * oneWayEfficiency / totalBatteryCapacity) * 100
        socSolar += (maxCharge * oneWayEfficiency / totalBatteryCapacity) * 100
        currentSoc = Math.min(currentSoc, maxSocLimit)
        excess -= maxCharge
        totalStored += maxCharge * oneWayEfficiency
        totalStoredSolar += maxCharge * oneWayEfficiency
      }
      
      curtailed = excess
      totalCurtailed += curtailed
    } else {
      // NON-ARBITRAGE: Load > Gen
      usefulGen = clippedGen
      totalSolarDirect += clippedGen
      let remaining = load - clippedGen
      
      if (battery.enabled && remaining > 0 && currentSoc > absoluteMinSoc && analysisMode === 'pv-bess') {
        const availableEnergy = totalBatteryCapacity * (currentSoc - absoluteMinSoc) / 100
        const maxDischarge = Math.min(remaining, totalDischargePower, availableEnergy * oneWayEfficiency)
        
        const solarRatio = socSolar / (socSolar + socGrid || 1)
        
        batteryDischarge = maxDischarge
        batteryDischargeSolar = maxDischarge * solarRatio
        batteryDischargeGrid = maxDischarge * (1 - solarRatio)
        
        currentSoc -= (maxDischarge / oneWayEfficiency / totalBatteryCapacity) * 100
        socSolar -= (batteryDischargeSolar / oneWayEfficiency / totalBatteryCapacity) * 100
        socGrid -= (batteryDischargeGrid / oneWayEfficiency / totalBatteryCapacity) * 100
        socSolar = Math.max(0, socSolar)
        socGrid = Math.max(0, socGrid)
        currentSoc = Math.max(currentSoc, absoluteMinSoc)
        
        remaining -= batteryDischarge
        totalDischarged += batteryDischarge
        totalDischargedSolar += batteryDischargeSolar
        totalDischargedGrid += batteryDischargeGrid
      }
      
      if (generator.enabled && remaining > 0) {
        generatorOutput = Math.min(remaining, generator.nominalPower)
        remaining -= generatorOutput
        totalGeneratorUsed += generatorOutput
      }
      
      deficit = remaining
      gridImport = remaining
      totalGridImport += gridImport
    }
    
    totalGenerated += clippedGen
    totalConsumed += load
    
    hourlyData.push({
      hour,
      originalGeneration: originalGen,
      clippedGeneration: clippedGen,
      usefulGeneration: usefulGen,
      load,
      curtailed,
      soc: battery.enabled ? currentSoc : 0,
      socSolar: battery.enabled ? socSolar : 0,
      socGrid: battery.enabled ? socGrid : 0,
      batteryCharge,
      batteryChargeSolar,
      batteryChargeGrid,
      batteryDischarge,
      batteryDischargeSolar,
      batteryDischargeGrid,
      generatorOutput,
      deficit,
      gridExport: 0,
      gridImport,
      isPeakHour
    })
  }
  
  potentialExport = hourlyData.reduce((sum, hour) => sum + Math.max(0, hour.clippedGeneration - hour.load), 0)
  const selfConsumption = totalSolarDirect + totalDischargedSolar
  const selfConsumptionPercent = totalGenerated > 0 
    ? (selfConsumption / totalGenerated) * 100 
    : 0
  const curtailedPercent = totalGenerated > 0
    ? (totalCurtailed / totalGenerated) * 100
    : 0
  const solarBatteryCharge = hourlyData.reduce((sum, row) => sum + row.batteryChargeSolar, 0)
  const gridBatteryCharge = hourlyData.reduce((sum, row) => sum + row.batteryChargeGrid, 0)
  const totalBatteryChargeInput = solarBatteryCharge + gridBatteryCharge
  const batteryChargeLosses = totalBatteryChargeInput * (1 - oneWayEfficiency)
  const batteryDischargeLosses = totalDischarged * (1 / oneWayEfficiency - 1)
  const batteryLosses = batteryChargeLosses + batteryDischargeLosses
  const storageVariationKwh = battery.enabled
    ? ((currentSoc - finalDayStartingSoc) / 100) * totalBatteryCapacity
    : 0
  const energyIndependence = totalConsumed > 0 
    ? (selfConsumption / totalConsumed) * 100 
    : 0

  // Economic calculations with proper breakdown
  const economic = calculateEconomics(
    hourlyData, 
    tariff, 
    totalSolarDirect,
    totalDischargedSolar,
    totalDischargedGrid,
    totalArbitrageCharge,
    totalArbitrageDischarge,
    battery.capacity,
    battery.costPerKwh
  )
  
  const sizing = calculateSizing(battery, hourlyData)
  
  return {
    hourlyData,
    totalGenerated,
    totalConsumed,
    clippingLoss,
    solarDirectConsumption: totalSolarDirect,
    solarBatteryCharge,
    gridBatteryCharge,
    batteryLosses,
    storageVariationKwh,
    selfConsumption,
    selfConsumptionPercent: Math.min(selfConsumptionPercent, 100),
    curtailedEnergy: totalCurtailed,
    curtailedPercent,
    storedEnergy: totalStored,
    dischargedEnergy: totalDischarged,
    generatorEnergy: totalGeneratorUsed,
    energyIndependence: Math.min(energyIndependence, 100),
    potentialExport,
    effectivelyUsed: selfConsumption,
    gridImport: totalGridImport,
    gridExport: totalGridExport,
    economic,
    sizing
  }
}

export function runMonthlySimulation(inputs: SimulationInputs, monthIndex: number): SimulationResults {
  const days = DAYS_IN_MONTH[monthIndex] ?? 30
  const consumption = inputs.consumption
  const generation = inputs.generation
  const monthlyConsumption = consumption.monthlyProfile[monthIndex] ?? consumption.dailyConsumption * days
  const dailyConsumption = monthlyConsumption / days
  const baseLoad = consumption.hourlyProfile.reduce((sum, value) => sum + value, 0)
  const hourlyProfile = consumption.hourlyProfile.map((value) =>
    baseLoad > 0 ? value * dailyConsumption / baseLoad : dailyConsumption / 24
  )
  const generationProfile = generation.monthlyHourlyProfiles?.[monthIndex] ?? generation.hourlyGeneration
  const baseGeneration = generationProfile.reduce((sum, value) => sum + value, 0)
  const monthlyGeneration = generation.monthlyGeneration[monthIndex] ?? baseGeneration * days
  const targetDailyGeneration = monthlyGeneration / days
  const hourlyGeneration = generationProfile.map((value) =>
    baseGeneration > 0 ? value * targetDailyGeneration / baseGeneration : 0
  )

  return runGridZeroSimulation({
    ...inputs,
    consumption: { ...consumption, dailyConsumption, hourlyProfile },
    generation: { ...generation, hourlyGeneration },
  })
}

export interface AnnualSavingsBreakdown {
  total: number
  solar: number
  battery: number
}

export function calculateAnnualSavingsBreakdown(inputs: SimulationInputs): AnnualSavingsBreakdown {
  return DAYS_IN_MONTH.reduce<AnnualSavingsBreakdown>((annual, days, monthIndex) => {
    const economics = runMonthlySimulation(inputs, monthIndex).economic
    const monthScale = days / (365 / 12)
    const solar = economics.solarDirectSavings * monthScale
    const batterySolar = economics.batterySolarSavings * monthScale
    const arbitrage = economics.arbitrageNetSavings * monthScale
    const peakShaving = economics.peakShavingSavings
    const gross = solar + batterySolar + arbitrage + peakShaving
    const monthlyCeiling = economics.currentMonthlyBill > 0
      ? Math.max(0, economics.currentMonthlyBill - (inputs.tariff.minimumMonthlyBillCost ?? 0))
      : Infinity
    const capRatio = gross > monthlyCeiling && gross > 0 ? monthlyCeiling / gross : 1
    const adjustedSolar = solar * capRatio
    const adjustedBattery = (batterySolar + arbitrage + peakShaving) * capRatio

    return {
      total: annual.total + adjustedSolar + adjustedBattery,
      solar: annual.solar + adjustedSolar,
      battery: annual.battery + adjustedBattery,
    }
  }, { total: 0, solar: 0, battery: 0 })
}

export function calculateAnnualSavingsFromMonthlySimulations(inputs: SimulationInputs): number {
  return calculateAnnualSavingsBreakdown(inputs).total
}

function calculateEconomics(
  hourlyData: HourlySimulationResult[],
  tariff: { 
    enabled: boolean
    energyRate: number
    peakRate: number
    offPeakRate: number
    compensationFactor?: number
    te?: number
    tusd?: number
    demandRate?: number
    contractedDemand?: number
    currentMonthlyBill?: number
    minimumMonthlyBillCost?: number
    calculateWithTaxes?: boolean
    icmsPercent?: number
    pisPercent?: number
    cofinsPercent?: number
  },
  solarDirectKwh: number,
  batterySolarKwh: number,
  batteryGridKwh: number,
  arbitrageChargeKwh: number,
  arbitrageDischargeKwh: number,
  batteryCapacityKwh: number,
  batteryCostPerKwh: number
): EconomicResults {
  const defaultResult: EconomicResults = {
    dailyGeneration: hourlyData.reduce((sum, h) => sum + h.usefulGeneration, 0),
    dailySolarDirectKwh: solarDirectKwh,
    dailyBatterySolarKwh: batterySolarKwh,
    dailyBatteryGridKwh: batteryGridKwh,
    dailyArbitrageChargeKwh: arbitrageChargeKwh,
    dailyArbitrageDischargeKwh: arbitrageDischargeKwh,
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
    currentMonthlyBill: tariff.currentMonthlyBill ?? 0,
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
    peakCoveragePercent: 100,
    gridEnergySaved: solarDirectKwh + batterySolarKwh
  }
  
  if (!tariff.enabled) {
    return defaultResult
  }
  
  const daysPerMonth = 365 / 12
  const currentMonthlyBill = tariff.currentMonthlyBill ?? 0
  const minimumMonthlyBillCost = tariff.minimumMonthlyBillCost ?? 0
  const peakRate = getFinalTariffRate(tariff.peakRate, tariff)
  const offPeakRate = getFinalTariffRate(tariff.offPeakRate, tariff)
  const demandRate = tariff.demandRate ?? 0
  
  // ============================================
  // CALCULO HORA A HORA COM TARIFA DO HORARIO
  // ============================================
  
  let solarDirectPeakKwh = 0
  let solarDirectOffPeakKwh = 0
  let batterySolarPeakKwh = 0
  let batterySolarOffPeakKwh = 0
  let batteryGridPeakKwh = 0
  let batteryGridOffPeakKwh = 0
  
  let solarDirectSavingsHourly = 0
  let batterySolarSavingsHourly = 0
  
  // Track demand for peak shaving
  let originalPeakDemandKw = 0
  let reducedPeakDemandKw = 0
  let totalPeakDeficitKwh = 0
  let totalPeakLoadKwh = 0
  
  hourlyData.forEach(h => {
    const rate = h.isPeakHour ? peakRate : offPeakRate
    
    // Solar direct consumption - uses tariff of the hour
    solarDirectSavingsHourly += h.usefulGeneration * rate
    
    if (h.isPeakHour) {
      solarDirectPeakKwh += h.usefulGeneration
      batterySolarPeakKwh += h.batteryDischargeSolar
      batteryGridPeakKwh += h.batteryDischargeGrid
    } else {
      solarDirectOffPeakKwh += h.usefulGeneration
      batterySolarOffPeakKwh += h.batteryDischargeSolar
      batteryGridOffPeakKwh += h.batteryDischargeGrid
    }
    
    // Battery solar discharge - uses tariff of the hour
    batterySolarSavingsHourly += h.batteryDischargeSolar * rate
    
    // Track both 24-hour demand (green tariff) and peak-window demand (blue tariff).
    const originalDemand = h.load
    const reducedDemand = Math.max(0, h.load - h.usefulGeneration - h.batteryDischarge)
    totalPeakLoadKwh += h.isPeakHour ? h.load : 0
    totalPeakDeficitKwh += h.isPeakHour ? reducedDemand : 0
    originalPeakDemandKw = Math.max(originalPeakDemandKw, originalDemand)
    reducedPeakDemandKw = Math.max(reducedPeakDemandKw, reducedDemand)
  })
  
  // ============================================
  // MONTHLY SAVINGS (x30)
  // ============================================
  
  // 1. Eco_Solar_Direta = soma hora a hora x 30
  const solarDirectSavings = solarDirectSavingsHourly * daysPerMonth
  
  // 2. Eco_Bateria_Solar = soma hora a hora x 30
  const batterySolarSavings = batterySolarSavingsHourly * daysPerMonth
  
  // 3. Eco_Peak_Shaving = reducao_demanda_kW x tarifa_demanda_R$/kW
  // CORRIGIDO: Usa tarifa de demanda, nao energia
  const contractedDemand = tariff.contractedDemand ?? 0
  const billedOriginalDemand = contractedDemand > 0 ? Math.min(contractedDemand, originalPeakDemandKw) : originalPeakDemandKw
  const billedReducedDemand = contractedDemand > 0 ? Math.min(contractedDemand, reducedPeakDemandKw) : reducedPeakDemandKw
  const demandReductionKw = Math.max(0, billedOriginalDemand - billedReducedDemand)
  const peakShavingSavings = demandReductionKw * demandRate
  
  // 4. Eco_Arbitragem = (Descarga_Ponta x Tarifa_Ponta) - (Compra_FP x Tarifa_FP) x 30
  // Energia de arbitragem descarregada na ponta
  const arbitrageBenefit = batteryGridPeakKwh * daysPerMonth * peakRate
  const arbitrageCost = arbitrageChargeKwh * daysPerMonth * offPeakRate
  const arbitrageNetSavings = arbitrageBenefit - arbitrageCost
  
  // ============================================
  // TOTAL BRUTO (antes do teto)
  // ============================================
  const grossMonthlySavings = solarDirectSavings + batterySolarSavings + peakShavingSavings + arbitrageNetSavings
  
  // ============================================
  // APLICAR TETO DE 95% DA FATURA
  // ============================================
  let monthlySavings = grossMonthlySavings
  let savingsCapApplied = false
  let savingsCapPercent = 0
  
  if (currentMonthlyBill > 0) {
    const maxSavings = Math.max(0, currentMonthlyBill - minimumMonthlyBillCost)
    savingsCapPercent = (grossMonthlySavings / currentMonthlyBill) * 100
    
    if (grossMonthlySavings > maxSavings) {
      monthlySavings = maxSavings
      savingsCapApplied = true
    }
  }
  
  const dailySavings = monthlySavings / daysPerMonth
  const annualSavings = monthlySavings * 12
  
  // ============================================
  // ANALISE MARGINAL - DIMENSIONAMENTO OTIMO
  // ============================================
  // Peak coverage = quanto da carga na ponta foi atendido
  const peakCoveragePercent = totalPeakLoadKwh > 0 
    ? ((totalPeakLoadKwh - totalPeakDeficitKwh) / totalPeakLoadKwh) * 100 
    : 100
  
  // Marginal analysis: would adding one more battery be worth it?
  // Assume each additional battery adds ~80% of its capacity in peak coverage
  // Additional savings = (additional kWh covered in peak) * (peakRate - offPeakRate) * 30
  const additionalBatteryKwh = batteryCapacityKwh
  const additionalPeakCoverageKwh = Math.min(totalPeakDeficitKwh, additionalBatteryKwh * 0.8)
  const marginalSavingsPerBattery = additionalPeakCoverageKwh * (peakRate - offPeakRate) * daysPerMonth
  
  // Marginal payback = cost of one battery / annual marginal savings
  const marginalBatteryCost = additionalBatteryKwh * batteryCostPerKwh
  const marginalPaybackYears = marginalSavingsPerBattery > 0 
    ? marginalBatteryCost / (marginalSavingsPerBattery * 12) 
    : Infinity
  
  // System is optimally sized if:
  // 1. Peak coverage is > 90% OR
  // 2. Marginal payback > 10 years OR
  // 3. Peak deficit is very small (< 10 kWh/dia)
  const isOptimallySized = peakCoveragePercent > 90 || marginalPaybackYears > 10 || totalPeakDeficitKwh < 10
  
  return {
    dailyGeneration: hourlyData.reduce((sum, h) => sum + h.usefulGeneration, 0),
    dailySolarDirectKwh: solarDirectKwh,
    dailyBatterySolarKwh: batterySolarKwh,
    dailyBatteryGridKwh: batteryGridKwh,
    dailyArbitrageChargeKwh: arbitrageChargeKwh,
    dailyArbitrageDischargeKwh: arbitrageDischargeKwh,
    solarDirectPeakKwh,
    solarDirectOffPeakKwh,
    batterySolarPeakKwh,
    batterySolarOffPeakKwh,
    solarDirectSavings,
    batterySolarSavings,
    peakShavingSavings,
    arbitrageBenefit,
    arbitrageCost,
    arbitrageNetSavings,
    grossMonthlySavings,
    monthlySavings,
    annualSavings,
    dailySavings,
    currentMonthlyBill,
    savingsCapApplied,
    savingsCapPercent,
    originalPeakDemandKw,
    reducedPeakDemandKw,
    demandReductionKw,
    paybackYears: 0,
    paybackDiscounted: 0,
    roi: 0,
    lcoe: 0,
    irr: 0,
    npv: 0,
    marginalSavingsPerBattery,
    marginalPaybackYears,
    isOptimallySized,
    peakDeficitKwh: totalPeakDeficitKwh,
    peakCoveragePercent,
    gridEnergySaved: solarDirectKwh + batterySolarKwh
  }
}

function calculateSizing(
  battery: {
    enabled: boolean
    capacity: number
    efficiency: number
    dod: number
    minSoc: number
    quantity: number
    dischargeWindowStart?: number
    dischargeWindowEnd?: number
    specs?: { nominalVoltage: number }
  },
  hourlyData: HourlySimulationResult[]
): SizingResults {
  const warnings: string[] = []
  const inDischargeWindow = (hour: number) => {
    const center = hour + 0.5
    const start = battery.dischargeWindowStart ?? 17.5
    const end = battery.dischargeWindowEnd ?? 21.5
    return start <= end ? center >= start && center < end : center >= start || center < end
  }
  const peakDeficits = hourlyData.filter((row) => inDischargeWindow(row.hour))
    .map((row) => Math.max(0, row.load - row.usefulGeneration))
  const requiredEnergy = peakDeficits.reduce((sum, value) => sum + value, 0)
  const requiredPower = Math.max(0, ...peakDeficits)
  const systemVoltage = battery.specs?.nominalVoltage ?? 48

  if (!battery.enabled) {
    return { requiredEnergy, correctedEnergy: 0, batteryCount: 0, requiredPower: 0, totalCapacity: 0, systemVoltage, peakCurrent: 0, warnings: [] }
  }

  const dod = battery.dod ?? 80
  const efficiency = battery.efficiency ?? 90
  const correctedEnergy = requiredEnergy / (dod / 100) / (efficiency / 100)
  const batteryCount = Math.ceil(correctedEnergy / battery.capacity)
  const totalCapacity = battery.capacity * battery.quantity

  return {
    requiredEnergy,
    correctedEnergy,
    batteryCount,
    requiredPower,
    totalCapacity,
    systemVoltage,
    peakCurrent: systemVoltage > 0 ? requiredPower / systemVoltage : 0,
    warnings
  }
}

export function generateSyntheticProfile(
  type: 'comercial' | 'industrial' | 'residencial' | 'personalizado',
  dailyConsumption: number
): number[] {
  let baseProfile: number[]
  
  switch (type) {
    case 'comercial':
      baseProfile = [...COMMERCIAL_PROFILE]
      break
    case 'industrial':
      baseProfile = [...INDUSTRIAL_PROFILE]
      break
    case 'residencial':
      baseProfile = [...RESIDENTIAL_PROFILE]
      break
    default:
      baseProfile = Array(24).fill(1)
  }
  
  const profileSum = baseProfile.reduce((a, b) => a + b, 0)
  const scale = dailyConsumption / profileSum
  
  return baseProfile.map(v => v * scale)
}

export function generateDefaultSolarProfile(peakPower: number): number[] {
  const totalDaily = peakPower * 4.5
  const sum = DEFAULT_SOLAR_PROFILE.reduce((a, b) => a + b, 0)
  return DEFAULT_SOLAR_PROFILE.map(v => (v / sum) * totalDaily)
}

export function generateSolarFromIrradiance(
  installedPower: number,
  performanceRatio: number,
  irradiance: number
): number[] {
  const pr = performanceRatio / 100
  const dailyGeneration = installedPower * irradiance * pr
  const sum = DEFAULT_SOLAR_PROFILE.reduce((a, b) => a + b, 0)
  return DEFAULT_SOLAR_PROFILE.map(v => (v / sum) * dailyGeneration)
}
