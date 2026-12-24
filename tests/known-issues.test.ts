// Problemas confirmados na Etapa 1, escritos como o comportamento CORRETO esperado.
// Ficam marcados como "todo": rodam e mostram o resultado, mas não reprovam a suíte.
// Quem corrigir o item do plano tira o "todo" do teste e ele passa a ser obrigatório.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { buildYear } from '../lib/calendar'
import { makeInputs } from './helpers/fixtures'
import { ANEEL_NON_PEAK_HOLIDAYS_2026 } from './helpers/reference'

// Nenhum problema conhecido está aberto agora. Para um novo, use: test('…', { todo: 'código · plano item N' }, () => …)

describe('problemas conhecidos da Etapa 1 (todo até a correção)', () => {
  // M3 corrigido no item 11b: o calendário segue a ANEEL sempre, sem depender de chave. Virou teste obrigatório.
  test('M3: dias úteis de ponta seguem a ANEEL (terça de Carnaval, Paixão e Corpus Christi fora; segunda de Carnaval dentro)', () => {
    const inp = makeInputs()
    const year = buildYear(2026, inp.tariff, inp.consumption)
    const wrong = year.filter((d) => {
      const key = d.date.slice(5)
      const aneel = d.weekday >= 1 && d.weekday <= 5 && !ANEEL_NON_PEAK_HOLIDAYS_2026.has(key)
      return aneel !== d.isBusinessDay
    }).map((d) => d.date)
    assert.deepEqual(wrong, [])
  })
})
