// Geração FV (item 11c, achados M4 e M6): uma conta só (lib/generation.ts) para o motor, a aba Fotovoltaico e os
// avisos; curva do dia pelo sol do local; série do ano importada usada hora a hora; trocar o modo recalcula.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  averageDayCurve, DEFAULT_LATITUDE, dayGeneration, monthSolarShape, parseGenerationRows, parseLatitude, resolveGeneration, solarDayShape, withGenerationTotals,
} from '../lib/generation'
import { simulateYear } from '../lib/year-simulation'
import { buildProjectFile, parseProjectFile } from '../lib/project-file'
import { DEFAULT_SOLAR_PROFILE } from '../lib/grid-zero-types'
import { defaultGeneration } from '../lib/defaults'
import { makeInputs, REFERENCE_YEAR } from './helpers/fixtures'
import { refSolarShape } from './helpers/reference'

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const near = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b}`)
const source = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8')

describe('curva do dia pelo sol (M4)', () => {
  test('a 15° S e a 23,5° S não há geração das 19 h às 5 h em nenhum mês; a hora 18 é menos de 1% do dia', () => {
    for (const lat of [-15, -23.5]) {
      for (let m = 0; m < 12; m++) {
        const shape = monthSolarShape(lat, m), total = sum(shape)
        for (const h of [0, 1, 2, 3, 4, 19, 20, 21, 22, 23]) assert.equal(shape[h], 0, `lat ${lat}, mês ${m + 1}, ${h} h`)
        assert.ok(shape[18] / total < (lat === -15 ? 0.01 : 0.02), `lat ${lat}, mês ${m + 1}: hora 18 com ${(shape[18] / total * 100).toFixed(2)}%`)
      }
    }
  })
  test('simétrica em torno do meio-dia solar (12 h) e igual à integral numérica da referência', () => {
    for (const lat of [-30, -15, -3, 5]) for (let m = 0; m < 12; m++) {
      const shape = monthSolarShape(lat, m), ref = refSolarShape(lat, m)
      for (let h = 0; h < 24; h++) {
        near(shape[h], shape[23 - h], 1e-12, `simetria lat ${lat} mês ${m + 1} ${h} h`)
        near(shape[h], ref[h], 1e-6, `referência lat ${lat} mês ${m + 1} ${h} h`)
      }
    }
  })
  test('duração do dia: equinócio com 12 h de sol; verão austral mais longo ao sul', () => {
    const daylight = (shape: number[]) => shape.filter((v) => v > 0).length
    // Perto do equinócio (dia 80, declinação de −0,4° pela fórmula de Cooper) o sol nasce perto das 6 h e se põe perto
    // das 18 h: as horas 5 e 18 recebem só uma fração mínima.
    const equinox = solarDayShape(-15, 80), peak = Math.max(...equinox)
    assert.deepEqual(equinox.map((v) => v > peak * 1e-3 ? 1 : 0), [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0])
    assert.ok(daylight(monthSolarShape(-23.5, 0)) > daylight(monthSolarShape(-23.5, 5)), 'janeiro mais longo que junho a 23,5° S')
  })
  test('a curva de partida da tela não gera às 18 h nem às 19 h', () => {
    assert.equal(DEFAULT_SOLAR_PROFILE[18], 0)
    assert.equal(DEFAULT_SOLAR_PROFILE[19], 0)
    assert.equal(DEFAULT_SOLAR_PROFILE.length, 24)
  })
  test('a latitude muda só a forma do dia, não a energia do mês', () => {
    const a = makeInputs(), b = makeInputs()
    b.generation.latitude = -28
    const ra = resolveGeneration(a.generation, REFERENCE_YEAR), rb = resolveGeneration(b.generation, REFERENCE_YEAR)
    assert.deepEqual(ra.monthlyKwh, rb.monthlyKwh)
    assert.notDeepEqual(ra.shape(0), rb.shape(0))
    assert.equal(resolveGeneration({ ...a.generation, latitude: undefined }).shape(3).join(), monthSolarShape(DEFAULT_LATITUDE, 3).join())
  })
})

describe('energia de cada mês pela conta única (M6)', () => {
  const base = () => makeInputs().generation
  test('calculado: kWp × irradiância do mês × PR × dias; no modo anual, a média em todos os meses', () => {
    const g = base()
    const r = resolveGeneration(g, REFERENCE_YEAR)
    const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    r.monthlyKwh.forEach((kwh, m) => near(kwh, g.installedPower * g.irradiance.monthlyValues[m] * 0.8 * days[m], 1e-9, `mês ${m + 1}`))
    const annual = resolveGeneration({ ...g, irradiance: { ...g.irradiance, mode: 'annual', annualAverage: 5 } }, REFERENCE_YEAR)
    annual.monthlyKwh.forEach((kwh, m) => near(kwh, g.installedPower * 5 * 0.8 * days[m], 1e-9, `anual, mês ${m + 1}`))
    near(resolveGeneration(g, 2028).monthlyKwh[1], g.installedPower * g.irradiance.monthlyValues[1] * 0.8 * 29, 1e-9, 'fevereiro de 2028 com 29 dias')
  })
  test('os totais guardados no projeto não são lidos: totais errados não mudam a simulação', () => {
    const good = makeInputs(), stale = makeInputs()
    stale.generation.monthlyGeneration = Array(12).fill(1)
    stale.generation.annualGeneration = 12
    stale.generation.hourlyGeneration = Array(24).fill(5)
    assert.equal(simulateYear(stale, REFERENCE_YEAR, false).totalGenerated, simulateYear(good, REFERENCE_YEAR, false).totalGenerated)
  })
  test('manual mensal e manual diário', () => {
    const monthly = resolveGeneration({ ...base(), inputMode: 'manual', manualMode: 'monthly', manualMonthlyKwh: Array.from({ length: 12 }, (_, m) => 1000 + m) }, REFERENCE_YEAR)
    assert.deepEqual(monthly.monthlyKwh, Array.from({ length: 12 }, (_, m) => 1000 + m))
    const daily = resolveGeneration({ ...base(), inputMode: 'manual', manualMode: 'daily', manualDailyKwh: Array(12).fill(10) }, REFERENCE_YEAR)
    assert.deepEqual(daily.monthlyKwh, [310, 280, 310, 300, 310, 300, 310, 310, 300, 310, 300, 310])
    assert.equal(daily.shape(0).join(), monthSolarShape(DEFAULT_LATITUDE, 0).join(), 'manual usa a curva do sol')
  })
  test('curva importada de um dia: a soma da curva em cada dia do mês; por mês, quando há uma curva por mês', () => {
    const day = [0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 6, 5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0]
    const r = resolveGeneration({ ...base(), inputMode: 'imported', hourlyGeneration: day, importedHourlyKwh: undefined }, REFERENCE_YEAR)
    assert.equal(r.monthlyKwh[0], 42 * 31)
    assert.deepEqual(r.shape(5), day)
    const profiles = Array.from({ length: 12 }, (_, m) => day.map((v) => v * (m + 1)))
    const byMonth = resolveGeneration({ ...base(), inputMode: 'imported', hourlyGeneration: day, monthlyHourlyProfiles: profiles }, REFERENCE_YEAR)
    assert.equal(byMonth.monthlyKwh[2], 42 * 3 * 31)
  })
  test('trocar o modo recalcula: os totais guardados seguem o modo escolhido', () => {
    const g = withGenerationTotals({ ...base(), inputMode: 'calculated' })
    const asManual = withGenerationTotals({ ...g, inputMode: 'manual', manualMode: 'monthly', manualMonthlyKwh: Array(12).fill(500) })
    assert.equal(asManual.annualGeneration, 6000)
    assert.deepEqual(asManual.monthlyGeneration, Array(12).fill(500))
    const back = withGenerationTotals({ ...asManual, inputMode: 'calculated' })
    assert.deepEqual(back.monthlyGeneration, g.monthlyGeneration)
    const inputs = makeInputs()
    const calc = simulateYear(inputs, REFERENCE_YEAR, false).totalGenerated
    const manual = simulateYear({ ...inputs, generation: { ...inputs.generation, inputMode: 'manual', manualMode: 'monthly', manualMonthlyKwh: Array(12).fill(500) } }, REFERENCE_YEAR, false).totalGenerated
    near(manual, 6000, 1e-6)
    assert.notEqual(calc, manual)
  })
  test('estado inicial da tela: totais iguais aos da conta única', () => {
    const r = resolveGeneration(defaultGeneration)
    r.monthlyKwh.forEach((kwh, m) => near(defaultGeneration.monthlyGeneration[m], kwh, 1e-6, `mês ${m + 1}`))
    near(defaultGeneration.annualGeneration, r.annualKwh, 1e-6)
  })
})

describe('curva importada sem curva, ano bissexto e projetos antigos (revisão do item 11c)', () => {
  const legacy = [0, 0, 0, 0, 0, 0.05, 0.15, 0.35, 0.55, 0.75, 0.9, 0.95, 1.0, 0.95, 0.85, 0.7, 0.5, 0.3, 0.1, 0.02, 0, 0, 0, 0]
  test('modo de curva importada sem curva dada: usa a geração calculada, não a curva de partida de 15 kWp', () => {
    const inputs = makeInputs()
    const calculated = simulateYear(inputs, REFERENCE_YEAR, false).totalGenerated
    // Projeto novo: a curva guardada é a de partida da tela (estado inicial, 15 kWp).
    const fresh = { ...inputs, generation: { ...inputs.generation, inputMode: 'imported' as const, hourlyGeneration: defaultGeneration.hourlyGeneration } }
    assert.equal(resolveGeneration(fresh.generation, REFERENCE_YEAR).importedMissing, true)
    near(simulateYear(fresh, REFERENCE_YEAR, false).totalGenerated, calculated, 1e-6, 'projeto novo')
    // Projeto antigo: a curva guardada é a antiga, das 5 h às 20 h, escalada pela potência.
    const old = { ...inputs, generation: { ...inputs.generation, mode: 'manual' as const, inputMode: undefined, hourlyGeneration: legacy.map((v) => v * 87.3) } }
    const r = resolveGeneration(old.generation, REFERENCE_YEAR)
    assert.equal(r.importedMissing, true)
    assert.equal(r.shape(0)[19], 0, 'sem a curva antiga às 19 h')
    near(simulateYear(old, REFERENCE_YEAR, false).totalGenerated, calculated, 1e-6, 'projeto antigo')
  })
  test('curva dada pelo usuário vale, mesmo igual à de partida quando marcada como dele', () => {
    const g = makeInputs().generation
    const typed = [0, 0, 0, 0, 0, 0, 2, 5, 9, 12, 14, 15, 15, 14, 12, 9, 5, 2, 0, 0, 0, 0, 0, 0]
    assert.equal(resolveGeneration({ ...g, inputMode: 'imported', hourlyGeneration: typed }, REFERENCE_YEAR).importedMissing, false)
    const same = { ...g, inputMode: 'imported' as const, hourlyGeneration: defaultGeneration.hourlyGeneration, dayCurveFromUser: true }
    const r = resolveGeneration(same, REFERENCE_YEAR)
    assert.equal(r.importedMissing, false)
    near(r.monthlyKwh[0], sum(defaultGeneration.hourlyGeneration) * 31, 1e-9)
  })
  test('a curva média de partida tem a energia do ano', () => {
    const r = resolveGeneration(makeInputs().generation, REFERENCE_YEAR)
    near(sum(averageDayCurve(r, REFERENCE_YEAR)) * 365, r.annualKwh, 1e-6)
  })
  test('ano bissexto: a aba (totais guardados) e o motor dão a mesma geração em cada mês', () => {
    const inputs = makeInputs()
    inputs.tariff.referenceYear = 2028
    const totals = withGenerationTotals(inputs.generation, 2028)
    const result = simulateYear(inputs, 2028, false)
    const byMonth = Array.from({ length: 12 }, (_, m) => result.days.filter((d) => d.day.month === m).reduce((acc, d) => acc + sum(d.hourlyData.map((h) => h.originalGeneration)), 0))
    byMonth.forEach((kwh, m) => near(totals.monthlyGeneration[m], kwh, 1e-6, `mês ${m + 1}`))
    near(totals.annualGeneration, result.totalGenerated, 1e-6)
  })
  test('CSV: cabeçalhos com maiúsculas e acento valem; mais de uma linha na mesma hora não vira série', () => {
    const rows: Record<string, string>[] = [{ Data: '01/01/2026', Hora: '12:00', 'Geração': '3,5' }, { DATA: '01/01/2026', HORA: '13:00', KWH: '4' }]
    const parsed = parseGenerationRows(rows)
    assert.equal(parsed.rows, 2)
    assert.equal(parsed.averageDay[12], 3.5)
    assert.equal(parsed.averageDay[13], 4)
    const quarter = [{ data: '01/01/2026', hora: '12:00', kWh: '1' }, { data: '01/01/2026', hora: '12:15', kWh: '1' }]
    const q = parseGenerationRows(quarter)
    assert.equal(q.repeatedHours, true)
    assert.equal(q.series, undefined)
    // Sem data, horas quebradas em minutos também são recusadas (antes viravam o dia médio com ¼ da energia).
    const undated = Array.from({ length: 96 }, (_, i) => ({ Hora: `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`, 'Geração': '0,4' }))
    assert.equal(parseGenerationRows(undated).repeatedHours, true)
    assert.equal(parseGenerationRows([{ hora: '12:00', kWh: '1' }, { hora: '2026-01-01 13:00', kWh: '1' }]).repeatedHours, false, 'hora cheia, com ou sem data')
    assert.equal(parseGenerationRows([{ hora: '2026-01-01T13:00', kWh: '1' }, { hora: '2026-01-01T13:30', kWh: '1' }]).repeatedHours, true, 'data e hora juntas com minutos')
    // Arquivo horário com a hora no meio do intervalo: um valor por hora, aceito como série.
    const halfPast = Array.from({ length: 8760 }, (_, i) => ({ hora: `${String(i % 24).padStart(2, '0')}:30`, kWh: String(i % 24 === 12 ? 5 : 0) }))
    assert.equal(parseGenerationRows(halfPast).series?.length, 8760)
  })
})

describe('série do ano importada (M6)', () => {
  // Série de teste: cada hora com um valor diferente, para pegar qualquer troca de dia ou de hora.
  const series8760 = Array.from({ length: 8760 }, (_, i) => (i % 24 >= 6 && i % 24 < 18 ? 1 + (i % 97) / 10 : 0))
  test('o motor usa a série hora a hora, sem virar um dia médio', () => {
    const inputs = makeInputs({ mode: 'pv-only' })
    inputs.generation = { ...inputs.generation, inputMode: 'imported', mode: 'manual', importedHourlyKwh: series8760 }
    const rows = simulateYear(inputs, REFERENCE_YEAR, false).days.flatMap((d) => d.hourlyData)
    assert.equal(rows.length, 8760)
    rows.forEach((r, i) => assert.equal(r.originalGeneration, series8760[i], `hora ${i}`))
    near(resolveGeneration(inputs.generation, REFERENCE_YEAR).annualKwh, sum(series8760), 1e-6)
  })
  test('ano bissexto simulado com série de 8.760 horas: 29/02 repete 28/02; série de 8.784 num ano comum pula 29/02', () => {
    const g = { ...makeInputs().generation, inputMode: 'imported' as const, importedHourlyKwh: series8760 }
    const r = resolveGeneration(g, 2028)
    const feb28 = series8760.slice((31 + 27) * 24, (31 + 28) * 24)
    assert.deepEqual(dayGeneration(r, g, 1, 29, 29), feb28)
    const leap = Array.from({ length: 8784 }, (_, i) => i)
    const g2 = { ...g, importedHourlyKwh: leap }
    assert.deepEqual(dayGeneration(resolveGeneration(g2, 2026), g2, 2, 1, 31), leap.slice(60 * 24, 61 * 24), '1º/03 é o dia 61 da série bissexta')
  })
  test('CSV com data e hora: ano inteiro vira série; em ordem sem data também; menos horas vira o dia médio', () => {
    const rows: Record<string, string>[] = []
    const months = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    let i = 0
    months.forEach((n, m) => { for (let d = 1; d <= n; d++) for (let h = 0; h < 24; h++) rows.push({ data: `${String(d).padStart(2, '0')}/${String(m + 1).padStart(2, '0')}/2025`, hora: `${String(h).padStart(2, '0')}:00`, geracao: String(series8760[i++]).replace('.', ',') }) })
    const dated = parseGenerationRows(rows.slice().reverse())
    assert.equal(dated.series?.length, 8760)
    dated.series!.forEach((v, k) => near(v, series8760[k], 1e-12, `hora ${k}`))
    const iso = parseGenerationRows(rows.map((r, k) => ({ hora: `2025-${r.data.slice(3, 5)}-${r.data.slice(0, 2)} ${r.hora}`, kWh: String(series8760[k]) })))
    assert.equal(iso.series?.length, 8760, 'data e hora na mesma coluna')
    const plain = parseGenerationRows(rows.map((r) => ({ hora: r.hora, geracao: r.geracao })))
    assert.equal(plain.series?.length, 8760, 'em ordem, sem data')
    const partial = parseGenerationRows(rows.slice(0, 48).map((r) => ({ hora: r.hora, geracao: r.geracao })))
    assert.equal(partial.series, undefined)
    assert.equal(partial.rows, 48)
    assert.deepEqual(partial.averageDay, rows.slice(0, 24).map((_, h) => (series8760[h] + series8760[24 + h]) / 2))
    assert.equal(parseGenerationRows(rows.slice(1)).series, undefined, 'faltando uma hora: não é série do ano')
  })
  test('o arquivo do projeto leva a série e a latitude de ida e volta', () => {
    const inputs = makeInputs()
    inputs.generation = { ...inputs.generation, inputMode: 'imported', importedHourlyKwh: series8760, latitude: -22.9 }
    const file = buildProjectFile({ name: 'série', ...inputs, investment: undefined, customBatteries: [] } as never)
    const parsed = parseProjectFile(JSON.stringify(file), 'serie.gridzero')
    assert.ok(parsed.ok)
    if (!parsed.ok) return
    assert.deepEqual(parsed.project.generation.importedHourlyKwh, series8760)
    assert.equal(parsed.project.generation.latitude, -22.9)
  })
})

describe('aba Fotovoltaico', () => {
  const tab = source('components/grid-zero/generation-inputs.tsx')
  test('toda mudança passa pela conta única e a tela mostra o que o motor usa', () => {
    assert.match(tab, /const commit = \(next: GenerationData\) => onChange\(withGenerationTotals\(next, referenceYear\)\)/)
    assert.match(tab, /const resolved = resolveGeneration\(generation, referenceYear\)/)
    assert.match(source('components/grid-zero/dashboard.tsx'), /referenceYear=\{referenceYearOf\(tariff\)\}/)
    assert.equal([...tab.matchAll(/(?<![A-Za-z])onChange\(/g)].length, 1, 'só o commit chama onChange')
    assert.match(tab, /const max = Math\.max\(1, \.\.\.resolved\.monthlyKwh\)/)
    assert.ok(!/generation\.monthlyAverage|generation\.annualGeneration/.test(tab), 'resumo pela conta única')
  })
  test('modo calculado não sobrescreve a curva de um dia; só a curva importada e a edição por hora mexem nela', () => {
    const writers = [...tab.matchAll(/hourlyGeneration(?::|,| \})/g)].length
    assert.equal(writers, 3, 'edição por hora e importação (série e dia médio)')
    assert.ok(!/generateSolarFromIrradiance/.test(tab))
  })
  test('latitude: vazio usa a padrão; aceita sinal e vírgula; limite de 66°', () => {
    assert.equal(parseLatitude(''), undefined)
    assert.equal(parseLatitude('-14,8'), -14.8)
    assert.equal(parseLatitude('-22.9'), -22.9)
    assert.ok(Number.isNaN(parseLatitude('-')!))
    assert.ok(Number.isNaN(parseLatitude('abc')!))
    assert.equal(parseLatitude('-80'), -66)
    assert.equal(parseLatitude('+5'), 5)
  })
})
