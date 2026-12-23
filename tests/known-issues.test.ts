// Problemas confirmados na Etapa 1, escritos como o comportamento CORRETO esperado.
// Ficam marcados como "todo": rodam e mostram o resultado, mas não reprovam a suíte.
// Quem corrigir o item do plano tira o "todo" do teste e ele passa a ser obrigatório.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { buildYear } from '../lib/calendar'
import { makeInputs } from './helpers/fixtures'
import { ANEEL_NON_PEAK_HOLIDAYS_2026 } from './helpers/reference'

const todo = (code: string, item: string) => ({ todo: `${code} · plano item ${item}` })

describe('problemas conhecidos da Etapa 1 (todo até a correção)', () => {
  // Testa o calendário com os feriados móveis ligados. No padrão (desligado), 17/02, 03/04 e 04/06
  // contam como dias úteis: se o padrão passa a ser ligado é decisão do item 11 (registrada no doc de testes).
  test('M3: dias úteis de ponta seguem a ANEEL (terça de Carnaval, Paixão e Corpus Christi fora; segunda de Carnaval dentro)', todo('M3', '11'), () => {
    const inp = makeInputs({ movableHolidays: true })
    const year = buildYear(2026, inp.tariff, inp.consumption)
    const wrong = year.filter((d) => {
      const key = d.date.slice(5)
      const aneel = d.weekday >= 1 && d.weekday <= 5 && !ANEEL_NON_PEAK_HOLIDAYS_2026.has(key)
      return aneel !== d.isBusinessDay
    }).map((d) => d.date)
    assert.deepEqual(wrong, [])
  })
})
