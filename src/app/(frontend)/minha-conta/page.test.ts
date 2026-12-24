import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { getCompradorLogado } from '@/lib/comprador-logado'
import {
  MENSAGEM_SAIR_FALHOU,
  PARAMETRO_SAIR_FALHOU,
  ROTA_ENTRAR,
  ROTA_MINHA_CONTA_SAIR,
  TEXTOS_MINHA_CONTA,
} from '@/lib/entrar-textos'

// A sessão vem do cookie e do banco; aqui, o comprador logado é simulado.
vi.mock('@/lib/comprador-logado', () => ({ getCompradorLogado: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn((rota: string) => {
    throw new Error(`redirect:${rota}`)
  }),
}))

const { default: MinhaContaPage, metadata } = await import('./page')

const comParametros = (parametros: Record<string, string | string[] | undefined> = {}) => ({
  searchParams: Promise.resolve(parametros),
})

async function paginaLogada(parametros?: Record<string, string | string[] | undefined>) {
  vi.mocked(getCompradorLogado).mockResolvedValueOnce({ id: 1, email: 'fulana@example.com' })
  return renderToStaticMarkup(await MinhaContaPage(comParametros(parametros)))
}

describe('página /minha-conta (issue #63)', () => {
  it('sem sessão, vai para /entrar', async () => {
    vi.mocked(getCompradorLogado).mockResolvedValueOnce(null)
    await expect(MinhaContaPage(comParametros())).rejects.toThrow(`redirect:${ROTA_ENTRAR}`)
  })

  it('sem sessão, vai para /entrar mesmo com o aviso de falha ao sair no endereço', async () => {
    vi.mocked(getCompradorLogado).mockResolvedValueOnce(null)
    await expect(
      MinhaContaPage(comParametros({ [PARAMETRO_SAIR_FALHOU.nome]: PARAMETRO_SAIR_FALHOU.valor })),
    ).rejects.toThrow(`redirect:${ROTA_ENTRAR}`)
  })

  it('com sessão: o e-mail, o aviso dos ingressos e o Sair por POST, sem aviso de falha', async () => {
    const html = await paginaLogada()

    expect(html).toContain(`>${TEXTOS_MINHA_CONTA.titulo}</h1>`)
    expect(html).toContain('fulana@example.com')
    expect(html).toContain(TEXTOS_MINHA_CONTA.ingressosEmBreve)
    expect(html).toContain(`action="${ROTA_MINHA_CONTA_SAIR}" method="post"`)
    expect(html).toContain(`>${TEXTOS_MINHA_CONTA.botaoSair}</button>`)
    expect(html).not.toContain(MENSAGEM_SAIR_FALHOU)
    expect(html).not.toContain('role="alert"')
  })

  it('depois de um Sair que falhou: aviso em português e o botão Sair de novo', async () => {
    const html = await paginaLogada({ [PARAMETRO_SAIR_FALHOU.nome]: PARAMETRO_SAIR_FALHOU.valor })

    expect(html).toMatch(new RegExp(`<p id="aviso-do-sair" role="alert"[^>]*>${MENSAGEM_SAIR_FALHOU}</p>`))
    expect(html).toContain('aria-describedby="aviso-do-sair"')
    expect(html).toContain(`action="${ROTA_MINHA_CONTA_SAIR}" method="post"`)
    expect(html).toContain(`>${TEXTOS_MINHA_CONTA.botaoSair}</button>`)
    expect(html).toContain('fulana@example.com')
  })

  it('outro valor do parâmetro não mostra o aviso', async () => {
    for (const valor of ['ok', '', ['falhou', 'falhou']]) {
      expect(await paginaLogada({ [PARAMETRO_SAIR_FALHOU.nome]: valor })).not.toContain(MENSAGEM_SAIR_FALHOU)
    }
  })

  it('fica fora dos buscadores', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false })
  })
})
