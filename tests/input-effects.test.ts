// Item 11d do plano: entradas que o motor ignorava (M5) e a fatura nova com a trava de economia (M10).
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { simulateYear } from '../lib/year-simulation'
import { validateInputs } from '../lib/validation'
import { postoConsumptionCheck } from '../lib/bill'
import { cellText, readXlsxRecords, recordsFromSheet } from '../lib/spreadsheet'
import { parseGenerationRows } from '../lib/generation'
import { makeInputs, REFERENCE_YEAR, type CaseOptions } from './helpers/fixtures'

const run = (inputs: ReturnType<typeof makeInputs>) => simulateYear(inputs, REFERENCE_YEAR, true)
const ids = (list: { id: string }[]) => list.map((w) => w.id)

describe('M10: fatura nova com a trava de economia', () => {
  const capped = () => {
    const inp = makeInputs({ mode: 'pv-bess', bess: true, genset: true })
    inp.tariff.currentMonthlyBill = 12000 // teto de R$ 12.000/mês de economia na fatura
    return run(inp)
  }

  test('com a trava, fatura atual menos fatura nova é a economia na fatura, mês a mês e no ano', () => {
    const r = capped()
    assert.ok(r.economic.savingsCapApplied)
    for (const m of r.months) {
      assert.ok(Math.abs(m.billBefore.total - m.billAfter.total - m.billSavings) < 1e-6, `mês ${m.month + 1}`)
      const lines = m.billAfter.lines.reduce((s, line) => s + line.value, 0)
      assert.ok(Math.abs(lines - m.billAfter.total) < 1e-6, `linhas somam o total no mês ${m.month + 1}`)
    }
    const before = r.months.reduce((s, m) => s + m.billBefore.total, 0)
    const after = r.months.reduce((s, m) => s + m.billAfter.total, 0)
    assert.ok(Math.abs(before - after - 144000) < 1e-6, `${(before - after).toFixed(2)}`)
    assert.ok(Math.abs((r.scenarios?.pvBess.annualBillAfter ?? 0) - after) < 1e-6, 'o cenário mostrado na aba usa a mesma fatura')
    // A cascata da aba Econômico desce da fatura atual pelas parcelas: agora chega à fatura nova.
    const e = r.economic
    const parts = e.solarDirectSavings + e.batterySolarSavings + e.peakShavingSavings + e.arbitrageNetSavings + (e.generatorEnergySavings ?? 0) + (e.compensationSavings ?? 0) - (e.fioBCostMonthly ?? 0)
    assert.ok(Math.abs(parts - (before - after) / 12) < 1e-6, `parcelas ${parts.toFixed(2)}, fatura atual − nova ${((before - after) / 12).toFixed(2)}`)
  })

  test('a linha de ajuste soma o que a trava cortou', () => {
    const r = capped()
    const cut = r.months.reduce((s, m) => s + (m.billAfter.lines.find((line) => line.key === 'savingsCap')?.value ?? 0), 0)
    const expected = (r.economic.savingsCapCut ?? 0) * 12
    assert.ok(Math.abs(cut - expected) < 1e-6, `${cut} × ${expected}`)
    assert.ok(cut > 0)
  })

  test('o corte da trava cai só nos meses com economia; um mês que perde fica como está', () => {
    // Arbitragem que perde dinheiro (ponta quase do preço da fora ponta) e sem sol de maio a agosto: nesses meses o
    // sistema aumenta a fatura. Nos outros, o sol dá economia, e a trava baixa corta só ali.
    const inp = makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only' })
    inp.tariff.peakRate = 0.55
    inp.tariff.demandRate = 0
    inp.generation.irradiance.monthlyValues = inp.generation.irradiance.monthlyValues.map((value, month) => month >= 4 && month <= 7 ? 0 : value)
    const free = run(inp)
    inp.tariff.currentMonthlyBill = 500
    const r = run(inp)
    assert.ok(r.economic.savingsCapApplied)
    const losing = free.months.filter((m) => m.billSavings < 0).map((m) => m.month)
    assert.ok(losing.length > 0, 'há mês em que o sistema aumenta a fatura')
    for (const month of losing) {
      const capped = r.months[month]
      assert.equal(capped.billSavings, free.months[month].billSavings, `mês ${month + 1} fica como está`)
      assert.ok(!capped.billAfter.lines.some((line) => line.key === 'savingsCap'))
    }
    assert.ok(Math.abs(r.months.reduce((s, m) => s + m.billSavings, 0) - 500 * 12) < 1e-6, 'economia do ano no teto')
    for (const m of r.months) assert.ok(Math.abs(m.billBefore.total - m.billAfter.total - m.billSavings) < 1e-6)
  })

  test('sem a trava, a fatura nova não ganha a linha de ajuste', () => {
    const r = run(makeInputs({ mode: 'pv-bess', bess: true }))
    assert.ok(!r.economic.savingsCapApplied)
    assert.ok(r.months.every((m) => !m.billAfter.lines.some((line) => line.key === 'savingsCap')))
  })
})

describe('M5: janela de descarga segue a ponta da tarifa', () => {
  const arbitrage = (o: Partial<{ start: number; end: number }>, peak = { start: 18, end: 21 }) => {
    const options: CaseOptions = { mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'auto_optimization' }
    const inp = makeInputs(options)
    inp.battery.allowChargeOutsideWindow = true
    inp.tariff.peakHours = peak
    if (o.start !== undefined) inp.battery.dischargeWindowStart = o.start
    if (o.end !== undefined) inp.battery.dischargeWindowEnd = o.end
    return run(inp)
  }
  const hourly = (r: ReturnType<typeof run>) => r.days.flatMap((d) => d.hourlyData.map((h) => [h.batteryChargeGrid, h.batteryDischarge, h.gridImport]))

  test('os campos de janela de descarga não mudam o resultado, também com carga fora da janela', () => {
    assert.deepEqual(hourly(arbitrage({ start: 0, end: 1 })), hourly(arbitrage({})))
    const moved = { start: 17, end: 20 }
    assert.deepEqual(hourly(arbitrage({ start: 0, end: 1 }, moved)), hourly(arbitrage({ start: 18, end: 21 }, moved)))
  })

  test('com carga fora da janela, a rede não carrega a bateria no horário da ponta, também nos dias sem ponta', () => {
    const r = arbitrage({ start: 0, end: 1 }, { start: 17, end: 20 })
    const charged = r.days.filter((d) => !d.day.isBusinessDay).flatMap((d) => d.hourlyData.filter((h) => h.hour === 18 || h.hour === 19)).reduce((s, h) => s + h.batteryChargeGrid, 0)
    assert.equal(charged, 0)
  })
})

describe('M5: C-rate confere as potências da bateria', () => {
  const warnings = (patch: Partial<ReturnType<typeof makeInputs>['battery']>, enabled = true) => {
    const inp = makeInputs({ mode: 'pv-bess', bess: enabled })
    Object.assign(inp.battery, patch)
    return validateInputs(inp)
  }

  test('potências dentro do C-rate não avisam', () => {
    assert.ok(!ids(warnings({ cRate: 0.5 })).includes('battery-power-above-crate')) // 125 kW ≤ 0,5 × 260 = 130 kW
    assert.ok(!ids(warnings({ cRate: undefined })).includes('battery-power-above-crate'))
  })

  test('potência acima do C-rate avisa, com os números', () => {
    const one = warnings({ cRate: 0.5, chargePower: 150 }).find((w) => w.id === 'battery-power-above-crate')
    assert.ok(one)
    assert.equal(one.field, 'cRate')
    assert.match(one.message, /^A potência de carga \(150 kW por unidade\) passa do limite pelo C-rate da aba \(0,5 C × 260 kWh = 130 kW\)\./)
    const both = warnings({ cRate: 0.25 }).find((w) => w.id === 'battery-power-above-crate')
    assert.ok(both)
    assert.match(both.message, /^As potências de carga e de descarga \(125 e 125 kW por unidade\) passam do limite pelo C-rate da aba \(0,25 C × 260 kWh = 65 kW\)\./)
  })

  test('bateria fora da simulação não avisa', () => {
    assert.ok(!ids(warnings({ cRate: 0.25 }, false)).includes('battery-power-above-crate'))
  })
})

describe('M5: consumo por posto da fatura confere a carga simulada', () => {
  const months = Array.from({ length: 12 }, (_, month) => ({ month, loadPeak: 1000 + month * 10, loadOffPeak: 20000 }))

  test('sem tarifa, nada a conferir', () => {
    const tariff = makeInputs().tariff
    tariff.enabled = false
    assert.equal(postoConsumptionCheck(tariff, months), null)
  })

  test('sem mês de referência, compara com a média dos meses', () => {
    const tariff = { ...makeInputs().tariff, monthlyPeakConsumption: 1000, monthlyOffPeakConsumption: 0, billReferenceMonth: null }
    const check = postoConsumptionCheck(tariff, months)!
    assert.equal(check.basis, 'average')
    assert.ok(Math.abs(check.simulatedPeak - 1055) < 1e-9)
    assert.ok(Math.abs(check.peakDiffPercent! - 5.5) < 1e-9)
    assert.equal(check.offPeakDiffPercent, null, 'sem valor informado não há diferença')
  })

  test('com mês de referência, compara com aquele mês', () => {
    const tariff = { ...makeInputs().tariff, monthlyPeakConsumption: 1500, monthlyOffPeakConsumption: 16000, billReferenceMonth: 3 }
    const check = postoConsumptionCheck(tariff, months)!
    assert.equal(check.basis, 'reference')
    assert.equal(check.month, 2)
    assert.equal(check.simulatedPeak, 1020)
    assert.ok(Math.abs(check.peakDiffPercent! - (1020 - 1500) / 1500 * 100) < 1e-9)
    assert.ok(Math.abs(check.offPeakDiffPercent! - 25) < 1e-9)
  })
})

describe('M5: planilha .xlsx na curva FV', () => {
  test('texto das células do Excel', () => {
    assert.equal(cellText(new Date(Date.UTC(1899, 11, 30, 13, 0))), '13:00')
    assert.equal(cellText(new Date(Date.UTC(1899, 11, 30, 12, 59, 59, 999))), '13:00', 'arredonda ao minuto')
    assert.equal(cellText(new Date(Date.UTC(2026, 2, 5, 7, 0))), '2026-03-05 07:00')
    assert.equal(cellText(new Date(Date.UTC(2026, 2, 5))), '2026-03-05 00:00')
    assert.equal(cellText(12.5), '12.5')
    assert.equal(cellText('12,5'), '12,5')
    assert.equal(cellText({ formula: 'A1*2', result: 7 }), '7')
    assert.equal(cellText({ richText: [{ text: 'Gera' }, { text: 'ção' }] }), 'Geração')
    assert.equal(cellText({ error: '#DIV/0!' }), '')
    assert.equal(cellText(null), '')
    assert.equal(cellText(undefined), '')
  })

  test('linhas da aba viram registros pelo cabeçalho; linha vazia e coluna sem nome saem', () => {
    const records = recordsFromSheet([[' Hora ', 'Geração', undefined, 'x'], ['10:00', 5, 'sem nome', ''], [undefined, '', undefined, undefined], ['11:00', 6]])
    assert.deepEqual(records, [{ Hora: '10:00', 'Geração': '5', x: '' }, { Hora: '11:00', 'Geração': '6', x: '' }])
    assert.deepEqual(recordsFromSheet([]), [])
  })

  const xlsx = async (fill: (sheet: import('exceljs').Worksheet) => void) => {
    const ExcelJS = await import('exceljs')
    const workbook = new ExcelJS.Workbook()
    fill(workbook.addWorksheet('Geração'))
    const buffer = await workbook.xlsx.writeBuffer()
    const bytes = Buffer.from(buffer as ArrayBuffer)
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  }

  test('um dia com células de hora do Excel vira a curva de um dia', async () => {
    const data = await xlsx((sheet) => {
      sheet.addRow(['Hora', 'Geração (kWh)'])
      sheet.getRow(1).getCell(2).value = 'Geração'
      for (let hour = 0; hour < 24; hour++) {
        const row = sheet.addRow([new Date(Date.UTC(1899, 11, 30, hour, 0)), hour >= 6 && hour <= 18 ? hour * 1.5 : 0])
        row.getCell(1).numFmt = 'hh:mm'
      }
    })
    const parsed = parseGenerationRows(await readXlsxRecords(data))
    assert.equal(parsed.rows, 24)
    assert.equal(parsed.series, undefined)
    assert.deepEqual(parsed.averageDay, Array.from({ length: 24 }, (_, hour) => hour >= 6 && hour <= 18 ? hour * 1.5 : 0))
  })

  test('o ano inteiro com data e hora do Excel vira a série horária', async () => {
    const values: number[] = []
    const data = await xlsx((sheet) => {
      sheet.addRow(['Data', 'Hora', 'Geracao'])
      for (let index = 0; index < 8760; index++) {
        const day = Math.floor(index / 24), hour = index % 24
        const value = hour >= 6 && hour <= 18 ? Math.round((1 + (day % 7) + hour) * 100) / 100 : 0
        values.push(value)
        const row = sheet.addRow([new Date(Date.UTC(2026, 0, 1 + day)), new Date(Date.UTC(1899, 11, 30, hour, 0)), value])
        row.getCell(1).numFmt = 'dd/mm/yyyy'
        row.getCell(2).numFmt = 'hh:mm'
      }
    })
    const parsed = parseGenerationRows(await readXlsxRecords(data))
    assert.equal(parsed.repeatedHours, false)
    assert.ok(parsed.series, 'série do ano')
    assert.equal(parsed.series.length, 8760)
    assert.deepEqual(parsed.series, values)
  })
})
