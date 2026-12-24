// Item 13d (achado B3): dados no navegador e aviso de privacidade.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { clearBrowserData, isSimulatorKey, simulatorKeys } from '../lib/browser-data'
import { PRIVACY_TEXT, clearDescription } from '../lib/privacy-text'
import { PROJECTS_STORAGE_KEY } from '../lib/project-storage'
import { CUSTOM_BATTERIES_STORAGE_KEY } from '../lib/battery-catalog'

const ROOT = process.cwd()
const source = (path: string) => readFileSync(join(ROOT, path), 'utf8')
function sourceFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(join(ROOT, path)).isDirectory()) return sourceFiles(path)
    return /\.(ts|tsx)$/.test(name) ? [path] : []
  })
}
const appFiles = () => [...sourceFiles('app'), ...sourceFiles('components'), ...sourceFiles('lib'), ...sourceFiles('hooks')]

// localStorage de mentira com length e key(), como o do navegador.
function fakeStorage(entries: Record<string, string>) {
  const store = new Map(Object.entries(entries))
  return {
    store,
    get length() { return store.size },
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => void store.delete(key),
  }
}

describe('dados do simulador no navegador', () => {
  test('as chaves do simulador e só elas', () => {
    for (const key of [PROJECTS_STORAGE_KEY, CUSTOM_BATTERIES_STORAGE_KEY, 'gridzero:ui:energy-chart', 'gridzero:ui:simulation-view']) assert.equal(isSimulatorKey(key), true, key)
    for (const key of ['theme', 'ally-supports-cache', 'grid-zero', 'gridzero', 'gridzero-x', 'outro:gridzero:x']) assert.equal(isSimulatorKey(key), false, key)
  })
  test('toda chave que o código grava no navegador entra na limpeza', () => {
    const keys = new Set<string>()
    for (const file of appFiles()) {
      for (const match of source(file).matchAll(/['"`](grid-zero-[a-z-]+|gridzero:[a-z:-]+)['"`]/g)) keys.add(match[1])
    }
    keys.delete('gridzero:battery-catalog:updated') // nome de evento, não de chave
    assert.ok(keys.size >= 4, [...keys].join(', '))
    for (const key of keys) assert.equal(isSimulatorKey(key), true, key)
  })
  test('apagar remove projetos, baterias e escolhas das telas, e deixa as outras chaves', () => {
    const storage = fakeStorage({
      [PROJECTS_STORAGE_KEY]: '[{"id":"p1"}]', [CUSTOM_BATTERIES_STORAGE_KEY]: '[]', 'gridzero:ui:energy-chart': '{}', theme: 'dark',
    })
    assert.deepEqual(simulatorKeys(storage).sort(), [CUSTOM_BATTERIES_STORAGE_KEY, PROJECTS_STORAGE_KEY, 'gridzero:ui:energy-chart'].sort())
    const events: string[] = []
    const g = globalThis as unknown as { window?: unknown }
    const before = g.window
    // O evento vem depois de apagar: a aba Bateria relê a biblioteca já vazia.
    g.window = { dispatchEvent: (event: Event) => { events.push(`${event.type}:${simulatorKeys(storage).length}`); return true } }
    try {
      const removed = clearBrowserData(storage)
      assert.equal(removed.length, 3)
    } finally { g.window = before }
    assert.deepEqual([...storage.store.keys()], ['theme'])
    assert.deepEqual(events, ['gridzero:battery-catalog:updated:0'], 'a aba Bateria relê a biblioteca depois da limpeza')
  })
  test('sem navegador, não faz nada', () => {
    assert.deepEqual(clearBrowserData(null), [])
  })
})

describe('textos de privacidade', () => {
  const storage = 'Os projetos ficam salvos só neste navegador, sem criptografia e sem senha: quem usar este navegador consegue abri-los. Os dados dos projetos não vão para nenhum servidor.'
  const analytics = 'O site conta visitas com o Vercel Web Analytics, que registra a página aberta, de onde veio a visita, a localização aproximada (país, estado e cidade), o sistema, o navegador e o tipo de aparelho, de forma anônima e sem cookies de terceiros. Os dados dos projetos não entram nessa contagem.'
  test('aviso antes de apagar, com a contagem de projetos', () => {
    const after = 'Não dá para desfazer. O que está aberto na tela agora continua até você fechar a página; se você salvar de novo, ele volta a ficar neste navegador.'
    const rest = 'as baterias da sua biblioteca e as escolhas de visualização dos gráficos e da tabela'
    assert.equal(clearDescription(0), `Não há projetos salvos neste navegador. Apaga ${rest}. ${after}`)
    assert.equal(clearDescription(1), `Apaga deste navegador 1 projeto salvo, ${rest}. Exporte antes o que quiser guardar. ${after}`)
    assert.equal(clearDescription(3), `Apaga deste navegador 3 projetos salvos, ${rest}. Exporte antes o que quiser guardar. ${after}`)
  })
  test('os textos, palavra por palavra (o Analytics conforme a página de privacidade do Vercel Web Analytics)', () => {
    assert.equal(PRIVACY_TEXT.storage, `${storage} Para guardar em outro lugar, use Exportar.`)
    assert.equal(PRIVACY_TEXT.analytics, analytics)
    assert.equal(PRIVACY_TEXT.footer, `${storage} ${analytics}`, 'quem abre direto o simulador lê as duas partes')
  })
  test('"os dados dos projetos não vão para nenhum servidor": o código não faz pedidos de rede', () => {
    for (const file of appFiles()) {
      const code = source(file).replace(/\/\/.*$/gm, '')
      assert.doesNotMatch(code, /\bfetch\(|XMLHttpRequest|sendBeacon|new WebSocket|EventSource\(/, file)
    }
  })
  test('o Analytics continua só na versão compilada, sem eventos próprios', () => {
    assert.match(source('app/layout.tsx'), /process\.env\.NODE_ENV === 'production' && <Analytics \/>/)
    for (const file of appFiles()) assert.doesNotMatch(source(file), /from ['"]@vercel\/analytics['"]|\btrack\(/, file)
  })
})

describe('telas (leitura do código)', () => {
  // Sem comentários: um trecho comentado não conta como tela.
  const code = (path: string) => source(path).replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')
  test('Salvar Projeto diz onde o projeto fica, na descrição da janela', () => {
    assert.match(code('components/grid-zero/project-manager.tsx'), /<DialogDescription>\s*Salve sua configuração para editar depois\. \{PRIVACY_TEXT\.storage\}\s*<\/DialogDescription>/)
  })
  test('Abrir: a opção abre o aviso com a contagem de agora; Apagar limpa, Cancelar não', () => {
    const pm = code('components/grid-zero/project-manager.tsx')
    assert.match(pm, /<DropdownMenuItem variant="destructive" onSelect=\{openClearDialog\}>\s*<Trash2[^>]*\/>\s*\{PRIVACY_TEXT\.clearButton\}\s*<\/DropdownMenuItem>/)
    assert.match(pm, /const openClearDialog = \(\) => \{\n    setProjects\(getAllProjects\(\)\)\n    setClearOpen\(true\)\n  \}/)
    assert.match(pm, /<AlertDialog open=\{clearOpen\} onOpenChange=\{setClearOpen\}>/)
    assert.match(pm, /<AlertDialogDescription>\{clearDescription\(projects\.length\)\}<\/AlertDialogDescription>/)
    assert.match(pm, /<AlertDialogCancel>Cancelar<\/AlertDialogCancel>/)
    assert.match(pm, /<AlertDialogAction [^>]*onClick=\{handleClearBrowserData\}>\{PRIVACY_TEXT\.clearConfirm\}<\/AlertDialogAction>/)
    assert.equal((pm.match(/handleClearBrowserData/g) ?? []).length, 2, 'declarada e usada só no botão Apagar')
    assert.match(pm, /const handleClearBrowserData = \(\) => \{\n    try \{\n      clearBrowserData\(\)\n      toast\.success\(PRIVACY_TEXT\.cleared\)\n    \} catch \{\n      toast\.error\(PRIVACY_TEXT\.clearFailed\)\n    \}\n    setProjects\(getAllProjects\(\)\)/)
    assert.match(pm, /<Button ref=\{openButtonRef\}/)
    assert.match(pm, /onCloseAutoFocus=\{\(event\) => \{ event\.preventDefault\(\); openButtonRef\.current\?\.focus\(\) \}\}/)
    assert.match(pm, /aria-label=\{`Excluir o projeto \$\{project\.name\}`\}/)
  })
  test('rodapés do simulador e da página inicial, visíveis', () => {
    const footers: Array<[string, RegExp]> = [
      ['components/grid-zero/dashboard.tsx', /<p className="([^"]*)">\{PRIVACY_TEXT\.footer\}<\/p>/],
      ['components/landing/landing-page.tsx', /<p className="([^"]*)">\{PRIVACY_TEXT\.analytics\}<\/p>/],
    ]
    for (const [path, pattern] of footers) {
      const match = code(path).match(pattern)
      assert.ok(match, path)
      assert.doesNotMatch(match![1], /\b(hidden|sr-only|invisible)\b/, path)
      assert.doesNotMatch(code(path), /false && <p[^>]*>\{PRIVACY_TEXT/, path)
    }
  })
})
