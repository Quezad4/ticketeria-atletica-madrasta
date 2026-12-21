import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import CaminhoInexistente from '@/app/(frontend)/[...caminho]/page'
import NotFound from '@/app/(frontend)/not-found'

import { NAO_ENCONTRADO, NaoEncontrado } from './NaoEncontrado'

describe('página não encontrada (issue #34)', () => {
  it('fala português e tem um link para o Início', () => {
    const html = renderToStaticMarkup(createElement(NaoEncontrado))
    expect(html).toContain(`<h1`)
    expect(html).toContain(`>${NAO_ENCONTRADO.titulo}</h1>`)
    expect(html).toContain(NAO_ENCONTRADO.mensagem)
    expect(html).toMatch(new RegExp(`<a [^>]*href="/"[^>]*>${NAO_ENCONTRADO.link}</a>`))
    expect(html).not.toMatch(/could not be found|not found/i)
  })

  it('o not-found do site mostra essa página', () => {
    expect(renderToStaticMarkup(createElement(NotFound))).toBe(renderToStaticMarkup(createElement(NaoEncontrado)))
  })

  it('a rota pega-tudo responde com o 404 do Next', () => {
    // notFound() lança um erro especial que o Next transforma em status 404.
    const error = (() => {
      try {
        CaminhoInexistente()
      } catch (e) {
        return e as { digest?: string }
      }
    })()
    expect(error?.digest).toMatch(/;404$/)
  })
})
