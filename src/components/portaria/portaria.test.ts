import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { ROTA_PORTARIA_SAIR, TEXTOS_PORTARIA } from '@/lib/portaria-textos'

// A Server Action do login precisa do Payload e dos cookies do Next; aqui só
// interessa o que a tela mostra.
vi.mock('@/app/(frontend)/portaria/entrar/acoes', () => ({ entrarNaPortaria: vi.fn() }))

const { EntrarNaPortaria, PaginaDaPortaria } = await import('./Portaria')

describe('telas da portaria (issue #60)', () => {
  it('o login fala português e pede e-mail e senha', () => {
    const html = renderToStaticMarkup(createElement(EntrarNaPortaria))
    expect(html).toContain(`>${TEXTOS_PORTARIA.tituloEntrar}</h1>`)
    const campos = html.match(/<input[^>]*>/g) ?? []
    expect(campos).toHaveLength(2)
    for (const [tipo, nome] of [
      ['email', 'email'],
      ['password', 'password'],
    ]) {
      const campo = campos.find((c) => c.includes(`name="${nome}"`))
      expect(campo, nome).toContain(`type="${tipo}"`)
      expect(campo, nome).toContain('required')
    }
    expect(html).toContain(`>${TEXTOS_PORTARIA.botaoEntrar}</button>`)
    expect(html).not.toMatch(/\bLog ?in\b|Password|Sign in/)
  })

  it('a página mostra o aviso da Fase 5, quem entrou e o botão Sair', () => {
    const html = renderToStaticMarkup(createElement(PaginaDaPortaria, { email: 'portaria@example.com' }))
    expect(html).toContain('Check-in disponível na Fase 5')
    expect(html).toContain('<strong class="text-preto">portaria@example.com</strong>')
    // Sair é um formulário comum com POST, que não depende de JavaScript.
    const form = html.match(/<form[^>]*>/)?.[0]
    expect(form).toContain(`action="${ROTA_PORTARIA_SAIR}"`)
    expect(form).toContain(`method="post"`)
    expect(html).toContain(`>${TEXTOS_PORTARIA.botaoSair}</button>`)
  })

  it('o e-mail é escapado como texto', () => {
    const html = renderToStaticMarkup(createElement(PaginaDaPortaria, { email: '<b>x</b>@example.com' }))
    expect(html).not.toContain('<b>x</b>')
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;@example.com')
  })
})
