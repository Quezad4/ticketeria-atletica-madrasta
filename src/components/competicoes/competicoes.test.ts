import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Competicao, CompeticaoCard, TextoRico } from '@/lib/competicoes'

import { COMPETICOES_VAZIA_MSG, CompeticaoContent, CompeticoesContent } from './Competicoes'

const imagem = { url: '/api/media/file/jim.png', alt: 'Torcida no Jim', width: 800, height: 600 }

function renderLista(competicoes: CompeticaoCard[]) {
  return renderToStaticMarkup(createElement(CompeticoesContent, { competicoes }))
}

function renderPagina(competicao: Competicao) {
  return renderToStaticMarkup(createElement(CompeticaoContent, { competicao }))
}

const link = (url: string, text: string, newTab = false) => ({
  type: 'link',
  version: 3,
  fields: { url, newTab, linkType: 'custom' },
  children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }],
})

const textoRico = (...children: object[]): TextoRico => ({
  root: {
    type: 'root',
    version: 1,
    direction: 'ltr',
    format: '',
    indent: 0,
    children: [{ type: 'paragraph', version: 1, direction: 'ltr', format: '', indent: 0, children }],
  },
} as TextoRico)

const texto = (text: string) => ({ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' })

const vazia: Competicao = { nome: 'Copinha', slug: 'copinha', texto: null, datas: [], galeria: [] }

describe('página /competicoes', () => {
  const lista: CompeticaoCard[] = [
    { id: 1, nome: 'Jim', slug: 'jim', resumo: 'Jogos de inverno.', capa: imagem },
    { id: 2, nome: 'Copinha', slug: 'copinha', resumo: null, capa: null },
  ]

  it('um card por competição, na ordem recebida, com link para a página', () => {
    const html = renderLista(lista)
    expect(html).toMatch(/<h1[^>]*>Competições<\/h1>/)
    expect([...html.matchAll(/<h2[^>]*><a[^>]*>([^<]+)<\/a><\/h2>/g)].map((m) => m[1])).toEqual(['Jim', 'Copinha'])
    expect(html).toContain('href="/competicoes/jim"')
    expect(html).toContain('href="/competicoes/copinha"')
    expect(html.match(/<li/g)).toHaveLength(2)
  })

  it('card com capa e resumo; sem imagem, imagem padrão e nenhum parágrafo vazio', () => {
    const html = renderLista(lista)
    expect(html).toContain('src="/api/media/file/jim.png"')
    expect(html).toContain('Jogos de inverno.')
    expect(html.match(/data-imagem-padrao/g)).toHaveLength(1)
    const copinha = html.slice(html.indexOf('data-imagem-padrao'))
    expect(copinha).not.toMatch(/<p[\s>]/)
  })

  it('sem competições, mostra a mensagem amigável e nenhum card', () => {
    const html = renderLista([])
    expect(html).toContain(COMPETICOES_VAZIA_MSG)
    expect(html).not.toContain('<li')
  })
})

describe('página /competicoes/[slug]', () => {
  it('só com o nome: sem texto, sem Datas e sem Galeria', () => {
    const html = renderPagina(vazia)
    expect(html).toMatch(/<h1[^>]*>Copinha<\/h1>/)
    expect(html).toContain('href="/competicoes"')
    expect(html).not.toContain('Datas')
    expect(html).not.toContain('Galeria')
    expect(html).not.toContain('<h2')
  })

  it('mostra texto, datas com <time> e galeria', () => {
    const html = renderPagina({
      ...vazia,
      texto: textoRico(texto('O maior campeonato do ano.')),
      datas: [{ iso: '2026-07-20', texto: '20 de julho de 2026', descricao: 'Abertura' }],
      galeria: [imagem],
    })
    expect(html).toContain('O maior campeonato do ano.')
    expect(html).toMatch(/<h2[^>]*>Datas<\/h2>/)
    expect(html).toContain('<time dateTime="2026-07-20"')
    expect(html).toContain('20 de julho de 2026')
    expect(html).toContain('Abertura')
    expect(html).toMatch(/<h2[^>]*>Galeria<\/h2>/)
    expect(html).toContain('alt="Torcida no Jim"')
  })

  it('link seguro do texto vira <a>; aba nova ganha noopener', () => {
    const html = renderPagina({
      ...vazia,
      texto: textoRico(link('https://exemplo.com', 'site'), link('/contato', 'contato', true)),
    })
    expect(html).toContain('<a href="https://exemplo.com">site</a>')
    expect(html).toContain('<a href="/contato" target="_blank" rel="noopener noreferrer">contato</a>')
  })

  it('link com javascript: ou outro protocolo vira texto, sem <a>', () => {
    const html = renderPagina({
      ...vazia,
      texto: textoRico(link('javascript:alert(1)', 'clique'), link('data:text/html,oi', 'dados')),
    })
    expect(html).toContain('clique')
    expect(html).toContain('dados')
    expect(html).not.toMatch(/javascript:|data:text/)
    expect(html).not.toMatch(/<a[^>]*>(clique|dados)/)
  })
})
