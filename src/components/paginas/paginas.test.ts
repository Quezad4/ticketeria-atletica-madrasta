import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Pagina } from '@/lib/paginas'
import type { TextoRico } from '@/lib/rich-text'
import type { SiteSettings } from '@/lib/site-settings'

import { CONTATO_VAZIO_MSG, ContatoContent, PaginaContent } from './Paginas'

const texto = (text: string) => ({ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' })
const link = (url: string, text: string) => ({
  type: 'link',
  version: 3,
  fields: { url, newTab: false, linkType: 'custom' },
  children: [texto(text)],
})
const textoRico = (...children: object[]): TextoRico =>
  ({
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      children: [{ type: 'paragraph', version: 1, direction: 'ltr', format: '', indent: 0, children }],
    },
  }) as TextoRico

const imagem = { url: '/api/media/file/associacao.png', alt: 'Sócios na arquibancada', width: 1200, height: 600 }

type Canais = Pick<SiteSettings, 'contato' | 'redes'>

const semCanais: Canais = { contato: { email: null, telefone: null }, redes: [] }
const comCanais: Canais = {
  contato: { email: 'contato@madrasta.com.br', telefone: { label: '(62) 99999-0000', href: 'tel:+5562999990000' } },
  redes: [{ label: 'Instagram', href: 'https://instagram.com/madrasta' }],
}

const renderPagina = (pagina: Pagina) => renderToStaticMarkup(createElement(PaginaContent, { pagina }))
const renderContato = (settings: Canais, pagina: Pagina | null = null) =>
  renderToStaticMarkup(createElement(ContatoContent, { settings, pagina }))

describe('página /<slug>', () => {
  it('título, imagem de destaque e conteúdo', () => {
    const html = renderPagina({
      titulo: 'Associação',
      slug: 'associacao',
      conteudo: textoRico(texto('Seja sócio da Madrasta.')),
      imagem,
    })
    expect(html).toMatch(/<h1[^>]*>Associação<\/h1>/)
    expect(html).toContain('src="/api/media/file/associacao.png"')
    expect(html).toContain('alt="Sócios na arquibancada"')
    expect(html).toContain('Seja sócio da Madrasta.')
  })

  it('sem imagem e sem conteúdo, só o título', () => {
    const html = renderPagina({ titulo: 'Estatuto', slug: 'estatuto', conteudo: null, imagem: null })
    expect(html).toMatch(/<h1[^>]*>Estatuto<\/h1>/)
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<p')
  })

  it('link inseguro do conteúdo vira texto sem link', () => {
    const html = renderPagina({
      titulo: 'Associação',
      slug: 'associacao',
      conteudo: textoRico(link('https://example.com/', 'Planos'), link('javascript:alert(1)', 'Clique')),
      imagem: null,
    })
    expect(html).toContain('href="https://example.com/"')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('Clique')
  })
})

describe('página /contato', () => {
  it('mostra e-mail, telefone e redes das Configurações, com links', () => {
    const html = renderContato(comCanais)
    expect(html).toMatch(/<h1[^>]*>Contato<\/h1>/)
    expect(html).toContain('href="mailto:contato@madrasta.com.br"')
    expect(html).toContain('href="tel:+5562999990000"')
    expect(html).toContain('(62) 99999-0000')
    expect(html).toContain('href="https://instagram.com/madrasta"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).not.toContain(CONTATO_VAZIO_MSG)
  })

  it('não tem formulário', () => {
    const html = renderContato(comCanais, { titulo: 'Contato', slug: 'contato', conteudo: textoRico(texto('Oi')), imagem })
    for (const tag of ['<form', '<input', '<textarea', '<button']) {
      expect(html).not.toContain(tag)
    }
  })

  it('texto da Página contato aparece antes dos canais', () => {
    const html = renderContato(comCanais, {
      titulo: 'Fale conosco',
      slug: 'contato',
      conteudo: textoRico(texto('Respondemos em até 2 dias.')),
      imagem: null,
    })
    const posTexto = html.indexOf('Respondemos em até 2 dias.')
    expect(posTexto).toBeGreaterThan(-1)
    expect(posTexto).toBeLessThan(html.indexOf('mailto:'))
  })

  it('campo vazio não aparece: só e-mail', () => {
    const html = renderContato({ contato: { email: 'a@b.com', telefone: null }, redes: [] })
    expect(html).toContain('mailto:a@b.com')
    expect(html).not.toContain('tel:')
    expect(html).not.toContain('WhatsApp')
    expect(html).not.toContain('Redes sociais')
  })

  it('campo vazio não aparece: só redes', () => {
    const html = renderContato({ ...semCanais, redes: comCanais.redes })
    expect(html).toContain('Redes sociais')
    expect(html).not.toContain('Fale com a gente')
    expect(html).not.toContain('<dl')
  })

  it('sem nada cadastrado, só o título e um aviso', () => {
    const html = renderContato(semCanais)
    expect(html).toMatch(/<h1[^>]*>Contato<\/h1>/)
    expect(html).toContain(CONTATO_VAZIO_MSG)
    expect(html).not.toContain('<h2')
  })

  it('com o texto da Página e sem canais, sem aviso', () => {
    const html = renderContato(semCanais, { titulo: 'Contato', slug: 'contato', conteudo: textoRico(texto('Oi')), imagem: null })
    expect(html).toContain('Oi')
    expect(html).not.toContain(CONTATO_VAZIO_MSG)
  })
})
