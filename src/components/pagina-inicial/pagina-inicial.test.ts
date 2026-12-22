import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CompeticaoCard } from '@/lib/competicoes'
import { PAGINA_INICIAL_VAZIA, type PaginaInicial } from '@/lib/pagina-inicial'
import type { TextoRico } from '@/lib/rich-text'

import { PaginaInicialContent } from './PaginaInicial'

const textoRico = (text: string): TextoRico =>
  ({
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      children: [
        {
          type: 'paragraph',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }],
        },
      ],
    },
  }) as TextoRico

const imagem = (nome: string) => ({ url: `/api/media/file/${nome}.png`, alt: nome, width: 1200, height: 800 })

const completa: PaginaInicial = {
  destaque: {
    titulo: 'Bem-vindo à Madrasta',
    subtitulo: 'Atlética de Medicina da UFG',
    imagem: imagem('torcida'),
    botao: { texto: 'Seja sócio', href: '/associacao', externo: false },
  },
  quemSomos: { titulo: 'Quem somos', texto: textoRico('Fundada por estudantes.'), imagem: imagem('fundadores') },
}

const competicoes: CompeticaoCard[] = [
  { id: 1, nome: 'Jim', slug: 'jim', resumo: 'Jogos internos.', capa: null },
  { id: 2, nome: 'Intermed', slug: 'intermed', resumo: null, capa: imagem('intermed') },
]

const render = (paginaInicial: PaginaInicial, lista: CompeticaoCard[] = []) =>
  renderToStaticMarkup(createElement(PaginaInicialContent, { paginaInicial, competicoes: lista }))

const hrefs = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])

describe('página inicial', () => {
  it('mostra as seções nesta ordem: destaque, Quem somos, chamadas e competições', () => {
    const html = render(completa, competicoes)
    const ordem = ['destaque', 'quem-somos', 'chamadas', 'competicoes'].map((secao) =>
      html.indexOf(`data-secao="${secao}"`),
    )
    expect(ordem.every((pos) => pos >= 0)).toBe(true)
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem)
  })

  it('destaque com título (h1), subtítulo, imagem e botão', () => {
    const html = render(completa)
    expect(html.match(/<h1/g)).toHaveLength(1)
    expect(html).toMatch(/<h1[^>]*>Bem-vindo à Madrasta<\/h1>/)
    expect(html).toContain('Atlética de Medicina da UFG')
    expect(html).toContain('src="/api/media/file/torcida.png"')
    expect(html).toMatch(/<a[^>]*href="\/associacao"[^>]*>Seja sócio<\/a>/)
  })

  it('botão com link externo abre em nova aba', () => {
    const html = render({
      ...completa,
      destaque: { ...completa.destaque!, botao: { texto: 'Loja', href: 'https://loja.example.com', externo: true } },
    })
    expect(html).toMatch(/href="https:\/\/loja\.example\.com" target="_blank" rel="noopener noreferrer"/)
    expect(html).toContain('(abre em nova aba)')
  })

  it('Quem somos com título, texto e imagem', () => {
    const html = render(completa)
    expect(html).toMatch(/<h2[^>]*>Quem somos<\/h2>/)
    expect(html).toContain('Fundada por estudantes.')
    expect(html).toContain('src="/api/media/file/fundadores.png"')
  })

  it('chamadas para Diretoria, Modalidades e Competições', () => {
    const html = render(PAGINA_INICIAL_VAZIA)
    for (const [titulo, href] of [
      ['Diretoria', '/diretoria'],
      ['Modalidades', '/modalidades'],
      ['Competições', '/competicoes'],
    ]) {
      expect(html).toMatch(new RegExp(`<h2[^>]*><a[^>]*href="${href}"[^>]*>${titulo}</a></h2>`))
    }
  })

  it('cards das competições com o nome em h3, abaixo do h2 da seção', () => {
    const html = render(PAGINA_INICIAL_VAZIA, competicoes)
    expect(html).toMatch(/<h2[^>]*id="home-competicoes"[^>]*>Competições<\/h2>/)
    expect(html).toMatch(/<h3[^>]*><a[^>]*href="\/competicoes\/jim"[^>]*>Jim<\/a><\/h3>/)
    expect(html).toMatch(/<h3[^>]*><a[^>]*href="\/competicoes\/intermed"[^>]*>Intermed<\/a><\/h3>/)
  })

  it('sem conteúdo cadastrado: só o nome da Atlética e as chamadas', () => {
    const html = render(PAGINA_INICIAL_VAZIA)
    expect(html).toMatch(/<h1[^>]*>Atlética Madrasta<\/h1>/)
    expect(html).not.toContain('data-secao="destaque"')
    expect(html).not.toContain('data-secao="quem-somos"')
    expect(html).not.toContain('data-secao="competicoes"')
    expect(html).not.toContain('<img')
    expect(html).toContain('data-secao="chamadas"')
  })

  it('destaque sem título usa o nome da Atlética no h1', () => {
    const html = render({ ...completa, destaque: { ...completa.destaque!, titulo: null } })
    expect(html).toMatch(/<h1[^>]*>Atlética Madrasta<\/h1>/)
  })

  it('nenhum link vazio ou só com "#"', () => {
    for (const href of hrefs(render(completa, competicoes))) {
      expect(href).not.toBe('')
      expect(href.startsWith('#')).toBe(false)
    }
  })
})
