import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getCompradorLogado } from '@/lib/comprador-logado'
import { MENSAGEM_ENTRADA_INDISPONIVEL, ROTA_MINHA_CONTA, TEXTOS_ENTRAR } from '@/lib/entrar-textos'
import { CATEGORIA_ENTRADA_INDISPONIVEL } from '@/lib/registro-da-entrada'

// A Server Action precisa do Payload e dos cabeçalhos do Next; aqui só
// interessa o que a tela mostra.
vi.mock('./acoes', () => ({ pedirCodigo: vi.fn(), confirmarCodigo: vi.fn() }))
// A sessão do comprador vem do cookie e do banco; aqui, sem ninguém logado,
// a não ser no teste do redirecionamento.
vi.mock('@/lib/comprador-logado', () => ({ getCompradorLogado: vi.fn(async () => null) }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn((rota: string) => {
    throw new Error(`redirect:${rota}`)
  }),
}))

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
  it('em desenvolvimento e nos testes, mostra o formulário', async () => {
    const html = renderToStaticMarkup(await EntrarPage())
    expect(html).toContain('<form')
    expect(html).toContain(`>${TEXTOS_ENTRAR.botaoPedir}</button>`)
    expect(html).not.toContain(MENSAGEM_ENTRADA_INDISPONIVEL)
    expect(erroNoConsole).not.toHaveBeenCalled()
  })

  it('no build de produção sem ENTRAR_PROXY_CONFIAVEL, avisa em português e não mostra o formulário', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ENTRAR_PROXY_CONFIAVEL', '')

    const html = renderToStaticMarkup(await EntrarPage())

    expect(html).toContain(`>${TEXTOS_ENTRAR.titulo}</h1>`)
    expect(html).toContain(MENSAGEM_ENTRADA_INDISPONIVEL)
    expect(html).not.toContain('<form')
    expect(html).not.toContain('<input')
    expect(erroNoConsole.mock.calls.map(([linha]: unknown[]) => JSON.parse(linha as string))).toEqual([
      { categoria: CATEGORIA_ENTRADA_INDISPONIVEL },
    ])
  })

  it('no build de produção com ENTRAR_PROXY_CONFIAVEL=1, mostra o formulário', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ENTRAR_PROXY_CONFIAVEL', '1')
    const html = renderToStaticMarkup(await EntrarPage())
    expect(html).toContain('<form')
    expect(html).not.toContain(MENSAGEM_ENTRADA_INDISPONIVEL)
    expect(erroNoConsole).not.toHaveBeenCalled()
  })

  it('comprador já logado vai direto para /minha-conta (issue #63)', async () => {
    vi.mocked(getCompradorLogado).mockResolvedValueOnce({ id: 1, email: 'fulana@example.com' })
    await expect(EntrarPage()).rejects.toThrow(`redirect:${ROTA_MINHA_CONTA}`)
    expect(erroNoConsole).not.toHaveBeenCalled()
  })
})
