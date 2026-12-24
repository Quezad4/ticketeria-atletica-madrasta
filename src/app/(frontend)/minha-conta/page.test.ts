import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { getCompradorLogado } from '@/lib/comprador-logado'
import { ROTA_ENTRAR, ROTA_MINHA_CONTA_SAIR, TEXTOS_MINHA_CONTA } from '@/lib/entrar-textos'

// A sessão vem do cookie e do banco; aqui, o comprador logado é simulado.
vi.mock('@/lib/comprador-logado', () => ({ getCompradorLogado: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn((rota: string) => {
    throw new Error(`redirect:${rota}`)
  }),
}))

const { default: MinhaContaPage, metadata } = await import('./page')

describe('página /minha-conta (issue #63)', () => {
  it('sem sessão, vai para /entrar', async () => {
    vi.mocked(getCompradorLogado).mockResolvedValueOnce(null)
    await expect(MinhaContaPage()).rejects.toThrow(`redirect:${ROTA_ENTRAR}`)
  })

  it('com sessão: o e-mail, o aviso dos ingressos e o Sair por POST', async () => {
    vi.mocked(getCompradorLogado).mockResolvedValueOnce({ id: 1, email: 'fulana@example.com' })
    const html = renderToStaticMarkup(await MinhaContaPage())

    expect(html).toContain(`>${TEXTOS_MINHA_CONTA.titulo}</h1>`)
    expect(html).toContain('fulana@example.com')
    expect(html).toContain(TEXTOS_MINHA_CONTA.ingressosEmBreve)
    expect(html).toContain(`action="${ROTA_MINHA_CONTA_SAIR}" method="post"`)
    expect(html).toContain(`>${TEXTOS_MINHA_CONTA.botaoSair}</button>`)
  })

  it('fica fora dos buscadores', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false })
  })
})
