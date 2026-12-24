// Item 13e (achado B2, de passagem no 13c): números das telas com vírgula decimal e ponto de milhar.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fmtFixed } from '../lib/format'

const ROOT = process.cwd()
const source = (path: string) => readFileSync(join(ROOT, path), 'utf8')

describe('fmtFixed', () => {
  const cases: Array<[number | null | undefined, number, string]> = [
    [6, 1, '6,0'],
    [6.4, 1, '6,4'],
    [12.63, 1, '12,6'],
    [1234.5, 2, '1.234,50'],
    [1470.4, 0, '1.470'],
    [0.53, 5, '0,53000'],
    [-84.89, 0, '-85'],
    [0, 2, '0,00'],
    [-0, 1, '0,0'],
    [-0.04, 1, '-0,0'],
    [Number.NaN, 1, '—'],
    [Number.POSITIVE_INFINITY, 1, '—'],
    [null, 1, '—'],
    [undefined, 2, '—'],
  ]
  // Num número que termina em 5 logo depois da última casa, o arredondamento é o do número como se escreve, igual ao
  // fmtNum que as outras telas já usam; o toFixed às vezes arredonda para baixo (2.675 dava "2.67").
  cases.push([2.675, 2, '2,68'])
  for (const [value, digits, expected] of cases) test(`${value} com ${digits} casas: ${expected}`, () => assert.equal(fmtFixed(value, digits), expected))
  test('as casas decimais seguem o pedido, como no toFixed', () => {
    for (const value of [0.05, 1.25, 99.995, 1e6 / 3, 17.4449, 0.004]) {
      for (const digits of [0, 1, 2]) assert.equal(fmtFixed(value, digits).replace(/\./g, '').replace(',', '.'), value.toFixed(digits), `${value} ${digits}`)
    }
  })
})

describe('telas sem toFixed', () => {
  // O único toFixed que fica é o valor do campo numérico do PR, que o navegador lê com ponto.
  const allowed = ["value={generation.lossMode === 'detailed' ? detailedPR.toFixed(1)"]
  const files = [...readdirSync(join(ROOT, 'components/grid-zero')).filter((name) => name.endsWith('.tsx')).map((name) => `components/grid-zero/${name}`), 'lib/finance-display.ts']
  for (const file of files) {
    test(file, () => {
      let code = source(file)
      for (const piece of allowed) code = code.replace(piece, '')
      assert.doesNotMatch(code, /\.toFixed\(/)
    })
  }
  test('o campo do PR continua com ponto', () => {
    assert.match(source('components/grid-zero/generation-inputs.tsx'), /type="number"[^>]*value=\{generation\.lossMode === 'detailed' \? detailedPR\.toFixed\(1\)/)
  })
})
