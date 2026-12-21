import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Modalidade } from '@/lib/modalidades'

import { MODALIDADES_VAZIA_MSG, ModalidadesContent } from './Modalidades'

function render(modalidades: Modalidade[]) {
  return renderToStaticMarkup(createElement(ModalidadesContent, { modalidades }))
}

const lista: Modalidade[] = [
  {
    id: 1,
    nome: 'Futsal',
    descricao: 'Treinos às terças.',
    imagem: { url: '/api/media/file/futsal.png', alt: 'Time de futsal', width: 800, height: 600 },
  },
  { id: 2, nome: 'Vôlei', descricao: null, imagem: null },
]

describe('página /modalidades', () => {
  it('um card por modalidade, na ordem recebida', () => {
    const html = render(lista)
    expect(html).toMatch(/<h1[^>]*>Modalidades<\/h1>/)
    expect([...html.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1])).toEqual(['Futsal', 'Vôlei'])
    expect(html.match(/<li/g)).toHaveLength(2)
  })

  it('card com imagem, nome e descrição', () => {
    const html = render(lista)
    expect(html).toContain('src="/api/media/file/futsal.png"')
    expect(html).toContain('alt="Time de futsal"')
    expect(html).toContain('Treinos às terças.')
  })

  it('sem imagem, mostra a imagem padrão; sem descrição, não mostra parágrafo vazio', () => {
    const html = render(lista)
    expect(html.match(/data-imagem-padrao/g)).toHaveLength(1)
    const card = html.slice(html.indexOf('data-imagem-padrao'))
    expect(card).toContain('Vôlei')
    expect(card).not.toMatch(/<p[\s>]/)
  })

  it('sem modalidades, mostra a mensagem amigável e nenhum card', () => {
    const html = render([])
    expect(html).toContain(MODALIDADES_VAZIA_MSG)
    expect(html).not.toContain('<li')
  })
})
