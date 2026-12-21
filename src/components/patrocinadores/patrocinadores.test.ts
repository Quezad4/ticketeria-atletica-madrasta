import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Patrocinador } from '@/lib/patrocinadores'

import { PatrocinadoresFaixa } from './Patrocinadores'

function render(patrocinadores: Patrocinador[]) {
  return renderToStaticMarkup(createElement(PatrocinadoresFaixa, { patrocinadores }))
}

// Nomes fictícios: os patrocinadores reais são cadastrados pelo /admin.
const comLink: Patrocinador = {
  id: 1,
  nome: 'Farmácia Exemplo',
  logo: { url: '/api/media/file/farmacia.png', width: 300, height: 100 },
  link: 'https://farmacia.example.com',
}
const semLink: Patrocinador = {
  id: 2,
  nome: 'Academia Exemplo',
  logo: { url: '/api/media/file/academia.png', width: null, height: null },
  link: null,
}

describe('faixa de patrocinadores', () => {
  it('sem patrocinadores não renderiza nada, nem o título', () => {
    expect(render([])).toBe('')
  })

  it('título e um item por patrocinador, na ordem recebida', () => {
    const html = render([comLink, semLink])
    expect(html).toMatch(/<h2[^>]*>Patrocinadores<\/h2>/)
    expect(html.match(/<li/g)).toHaveLength(2)
    expect(html.indexOf('Farmácia Exemplo')).toBeLessThan(html.indexOf('Academia Exemplo'))
  })

  it('o nome é o texto alternativo do logo', () => {
    const html = render([comLink, semLink])
    expect(html).toContain('src="/api/media/file/farmacia.png"')
    expect(html).toContain('alt="Farmácia Exemplo"')
    expect(html).toContain('alt="Academia Exemplo"')
  })

  it('logo com link abre em nova aba com rel="noopener noreferrer" e avisa leitor de tela', () => {
    const html = render([comLink])
    expect(html).toMatch(
      /<a href="https:\/\/farmacia\.example\.com" target="_blank" rel="noopener noreferrer"[^>]*>/,
    )
    expect(html).toContain('(abre em nova aba)')
  })

  it('logo sem link não vira link', () => {
    const html = render([semLink])
    expect(html).not.toContain('<a')
    expect(html).not.toContain('abre em nova aba')
    expect(html).toContain('alt="Academia Exemplo"')
  })
})
