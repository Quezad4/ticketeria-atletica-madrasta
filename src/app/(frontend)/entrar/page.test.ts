import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MENSAGEM_ENTRADA_INDISPONIVEL, TEXTOS_ENTRAR } from '@/lib/entrar-textos'
import { CATEGORIA_ENTRADA_INDISPONIVEL } from '@/lib/registro-da-entrada'

// A Server Action precisa do Payload e dos cabeçalhos do Next; aqui só
// interessa o que a tela mostra.
vi.mock('./acoes', () => ({ pedirCodigo: vi.fn() }))

const { default: EntrarPage } = await import('./page')

let erroNoConsole: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  erroNoConsole = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  erroNoConsole.mockRestore()
  vi.unstubAllEnvs()
})

describe('página /entrar e o proxy confiável (issue #62)', () => {
  it('em desenvolvimento e nos testes, mostra o formulário', () => {
    const html = renderToStaticMarkup(EntrarPage())
    expect(html).toContain('<form')
    expect(html).toContain(`>${TEXTOS_ENTRAR.botaoPedir}</button>`)
    expect(html).not.toContain(MENSAGEM_ENTRADA_INDISPONIVEL)
    expect(erroNoConsole).not.toHaveBeenCalled()
  })

  it('no build de produção sem ENTRAR_PROXY_CONFIAVEL, avisa em português e não mostra o formulário', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ENTRAR_PROXY_CONFIAVEL', '')

    const html = renderToStaticMarkup(EntrarPage())

    expect(html).toContain(`>${TEXTOS_ENTRAR.titulo}</h1>`)
    expect(html).toContain(MENSAGEM_ENTRADA_INDISPONIVEL)
    expect(html).not.toContain('<form')
    expect(html).not.toContain('<input')
    expect(erroNoConsole.mock.calls.map(([linha]: unknown[]) => JSON.parse(linha as string))).toEqual([
      { categoria: CATEGORIA_ENTRADA_INDISPONIVEL },
    ])
  })

  it('no build de produção com ENTRAR_PROXY_CONFIAVEL=1, mostra o formulário', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ENTRAR_PROXY_CONFIAVEL', '1')
    const html = renderToStaticMarkup(EntrarPage())
    expect(html).toContain('<form')
    expect(html).not.toContain(MENSAGEM_ENTRADA_INDISPONIVEL)
    expect(erroNoConsole).not.toHaveBeenCalled()
  })
})
