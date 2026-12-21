import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DiretoriaView } from '@/lib/diretoria'

import { DIRETORIA_VAZIA_MSG, DiretoriaContent } from './Diretoria'

function render(diretoria: DiretoriaView | null) {
  return renderToStaticMarkup(createElement(DiretoriaContent, { diretoria }))
}

// Nomes fictícios: a diretoria real é cadastrada pelo /admin.
const view: DiretoriaView = {
  ano: 2026,
  setores: [
    {
      setor: 'presidencia',
      titulo: 'Presidência',
      membros: [
        {
          id: 1,
          nome: 'Ana Exemplo',
          cargo: 'Presidente',
          foto: { url: '/api/media/file/ana.png', alt: 'Ana sorrindo', width: 300, height: 300 },
        },
      ],
    },
    {
      setor: 'marketing',
      titulo: 'Marketing',
      membros: [{ id: 2, nome: 'Bruno Exemplo', cargo: null, foto: null }],
    },
  ],
}

describe('página /diretoria', () => {
  it('título com o ano da gestão e um h2 por setor, na ordem recebida', () => {
    const html = render(view)
    expect(html).toContain('<h1')
    expect(html).toMatch(/<h1[^>]*>Diretoria <!-- -->2026<\/h1>|<h1[^>]*>Diretoria 2026<\/h1>/)
    const h2 = [...html.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1])
    expect(h2).toEqual(['Presidência', 'Marketing'])
  })

  it('card com foto, nome e cargo', () => {
    const html = render(view)
    expect(html).toContain('src="/api/media/file/ana.png"')
    expect(html).toContain('alt="Ana sorrindo"')
    expect(html).toContain('Ana Exemplo')
    expect(html).toContain('Presidente')
  })

  it('sem foto, mostra a imagem padrão; sem cargo, não mostra linha vazia', () => {
    const html = render(view)
    expect(html.match(/data-foto-padrao/g)).toHaveLength(1)
    const card = html.slice(html.indexOf('data-foto-padrao'))
    expect(card).toContain('Bruno Exemplo')
    expect(card).not.toContain('text-cinza-600')
  })

  it('sem membros, mostra a mensagem amigável e nenhum setor', () => {
    const html = render(null)
    expect(html).toContain(DIRETORIA_VAZIA_MSG)
    expect(html).toMatch(/<h1[^>]*>Diretoria<\/h1>/)
    expect(html).not.toContain('<h2')
    expect(html).not.toContain('<li')
  })
})
