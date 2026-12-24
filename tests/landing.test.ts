// Página inicial (item 9 do plano, achado A8): só afirmações que dá para conferir no simulador.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const source = readFileSync(join(process.cwd(), 'components/landing/landing-page.tsx'), 'utf8')
const layout = readFileSync(join(process.cwd(), 'app/layout.tsx'), 'utf8')

describe('página inicial', () => {
  test('sem métricas, clientes, depoimento ou prazos inventados', () => {
    for (const invented of ['98.5', '2.4x', '< 3min', 'Ricardo Costa', 'SunTech', 'GreenPower', 'EcoBattery', 'PowerGrid', 'Energia Solar Co.', 'empresas líderes', '156.2', '94.7%', '18.3%', 'menos de 2 segundos', 'gratuitamente', 'precisao', 'precisão', 'modo ilha', 'capacidade ideal', 'Todos os direitos reservados', '2024', '8.760 horas', 'janelas de carga e descarga', 'paga o Fio B']) {
      assert.ok(!source.includes(invented), invented)
    }
  })

  test('sem links vazios nem botões que não fazem nada', () => {
    assert.ok(!/href="#"/.test(source), 'link para #')
    for (const button of ['Solicitar Demo', 'Agendar Demonstracao', 'Agendar Demonstração']) assert.ok(!source.includes(button), button)
    // As âncoras usadas existem na página.
    for (const anchor of source.matchAll(/href="#([a-z-]+)"/g)) assert.ok(source.includes(`id="${anchor[1]}"`), `âncora ${anchor[1]}`)
    // Botão dentro de link é HTML inválido: o link vai dentro do botão (Button asChild).
    assert.ok(!/<(a|Link)\b[^>]*>\s*<Button/.test(source), 'botão dentro de link')
  })

  test('um nome só para o produto, igual ao título da página', () => {
    assert.match(layout, /title: 'Grid-Zero Sizing Platform/)
    assert.ok(!source.includes('BESS Sizing Platform') && !source.includes('BESS Platform'))
    assert.ok(source.includes('Grid-Zero Sizing Platform'))
  })
})
