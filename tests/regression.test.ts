// Regressão: números anuais de cada cenário contra a última versão aprovada (snapshots/regression.json).
// Qualquer mudança no motor que altere um número reprova aqui. Se a mudança for intencional,
// gere de novo com GZ_UPDATE_SNAPSHOT=1 pnpm test e explique cada número que mudou na revisão.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { SCENARIOS } from './helpers/fixtures'
import { runScenario } from './helpers/checks'

const FILE = path.join(process.cwd(), 'tests', 'snapshots', 'regression.json')
const r3 = (n: number) => Math.round(n * 1000) / 1000

function metrics(id: string): Record<string, number | string[]> {
  const { result } = runScenario(id)
  const total = (pick: (m: (typeof result.months)[number]) => number) => r3(result.months.reduce((s, m) => s + pick(m), 0))
  return {
    totalConsumed: r3(result.totalConsumed), totalGenerated: r3(result.totalGenerated), gridImport: r3(result.gridImport),
    importPeak: total((m) => m.importPeak), gridExport: r3(result.gridExport), curtailedEnergy: r3(result.curtailedEnergy),
    storedEnergy: r3(result.storedEnergy), dischargedEnergy: r3(result.dischargedEnergy), generatorEnergy: r3(result.generatorEnergy),
    selfConsumptionPercent: r3(result.selfConsumptionPercent), cyclesPerDay: r3(result.cyclesPerDay), gridChargeShortfallKwh: r3(result.gridChargeShortfallKwh),
    billBefore: total((m) => m.billBefore.total), billAfter: total((m) => m.billAfter.total), annualSavings: r3(result.economic.annualSavings),
    savingsNone: r3(result.scenarios.none.annualSavings), savingsPvOnly: r3(result.scenarios.pvOnly.annualSavings), savingsPvBess: r3(result.scenarios.pvBess.annualSavings),
    warnings: result.warnings.map((w) => w.id),
  }
}

describe('regressão dos números anuais', () => {
  const current = Object.fromEntries(SCENARIOS.map((s) => [s.id, metrics(s.id)]))
  if (process.env.GZ_UPDATE_SNAPSHOT === '1') {
    fs.mkdirSync(path.dirname(FILE), { recursive: true })
    // Uma linha por cenário: a falha do teste já lista cada número que mudou.
    fs.writeFileSync(FILE, '{\n' + Object.entries(current).map(([id, m]) => `  ${JSON.stringify(id)}: ${JSON.stringify(m)}`).join(',\n') + '\n}\n')
  }
  const saved: Record<string, Record<string, number | string[]>> = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {}
  for (const s of SCENARIOS) {
    test(`cenário ${s.id}: ${s.description}`, () => {
      assert.ok(saved[s.id], `sem referência gravada para ${s.id}; rode GZ_UPDATE_SNAPSHOT=1 pnpm test`)
      const changed: string[] = []
      for (const [key, value] of Object.entries(current[s.id])) {
        const old = saved[s.id][key]
        const same = Array.isArray(value) ? JSON.stringify(value) === JSON.stringify(old) : typeof old === 'number' && Math.abs(value - old) <= 0.01 + Math.abs(old) * 1e-9
        if (!same) changed.push(`${key}: ${JSON.stringify(old)} → ${JSON.stringify(value)}`)
      }
      assert.deepEqual(changed, [], `números que mudaram:\n${changed.join('\n')}`)
    })
  }
})
