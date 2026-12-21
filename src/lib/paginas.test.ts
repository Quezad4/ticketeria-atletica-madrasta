import { describe, expect, it } from 'vitest'

import { MAIN_NAV, isNavGroup } from './navigation'
import { CONTATO_SLUG, isSlugReservado, SLUGS_RESERVADOS, toImagemDestaque, toPagina, validateSlugPagina } from './paginas'

const conteudo = (text: string) => ({
  root: {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text }] }],
  },
})

const imagem = { url: '/api/media/file/associacao.png', alt: 'Sócios na arquibancada', width: 1200, height: 600 }

describe('slug da Página', () => {
  it('aceita slug no formato, como associacao', () => {
    for (const slug of ['associacao', 'quem-somos', 'estatuto-2026']) {
      expect(validateSlugPagina(slug)).toBe(true)
    }
  })

  it('é obrigatório', () => {
    for (const slug of [null, undefined, '']) {
      expect(validateSlugPagina(slug)).toBe('Informe o slug.')
    }
  })

  it('recusa maiúscula, acento, espaço, barra, ponto e hífen nas pontas', () => {
    for (const slug of ['Associacao', 'associação', 'quem somos', 'a/b', 'favicon.ico', '-a', 'a-', 'a--b', 'x'.repeat(61)]) {
      expect(validateSlugPagina(slug)).toMatch(/^Use só letras minúsculas/)
    }
  })

  it('recusa slugs que são rotas do site, com mensagem clara', () => {
    for (const slug of ['admin', 'api', 'diretoria', 'modalidades', 'competicoes', 'patrocinadores', 'media']) {
      expect(isSlugReservado(slug)).toBe(true)
      expect(validateSlugPagina(slug)).toBe(`O endereço /${slug} já é usado pelo site. Escolha outro slug.`)
    }
  })

  it('aceita contato: é o texto do topo da /contato', () => {
    expect(CONTATO_SLUG).toBe('contato')
    expect(isSlugReservado(CONTATO_SLUG)).toBe(false)
    expect(validateSlugPagina(CONTATO_SLUG)).toBe(true)
  })

  it('toda rota fixa do menu (fora Associação, que é Página) é reservada ou é a contato', () => {
    const rotas = MAIN_NAV.flatMap((item) => (isNavGroup(item) ? [] : [item.href]))
      .map((href) => href.split('/')[1])
      .filter((slug) => slug !== '' && slug !== 'associacao')
    expect(rotas.length).toBeGreaterThan(0)
    for (const slug of rotas) {
      expect(slug === CONTATO_SLUG || (SLUGS_RESERVADOS as readonly string[]).includes(slug), slug).toBe(true)
    }
  })
})

describe('toPagina', () => {
  it('converte título, slug, conteúdo e imagem de destaque', () => {
    const doc = { titulo: '  Associação ', slug: 'associacao', conteudo: conteudo('Seja sócio.'), imagem }
    expect(toPagina(doc)).toEqual({
      titulo: 'Associação',
      slug: 'associacao',
      conteudo: doc.conteudo,
      imagem,
    })
  })

  it('conteúdo vazio e imagem ausente viram null', () => {
    expect(toPagina({ titulo: 'Contato', slug: 'contato', conteudo: conteudo('   '), imagem: null })).toEqual({
      titulo: 'Contato',
      slug: 'contato',
      conteudo: null,
      imagem: null,
    })
  })

  it('sem título ou com slug inválido, não há página', () => {
    expect(toPagina({ titulo: '   ', slug: 'associacao' })).toBeNull()
    expect(toPagina({ titulo: 'Associação', slug: 'Associação' })).toBeNull()
    expect(toPagina({ titulo: 'Associação', slug: null })).toBeNull()
  })
})

describe('toImagemDestaque', () => {
  it('só imagem carregada e com endereço; id solto fica de fora', () => {
    expect(toImagemDestaque(7, 'Associação')).toBeNull()
    expect(toImagemDestaque({ url: null, alt: 'x' }, 'Associação')).toBeNull()
    expect(toImagemDestaque(null, 'Associação')).toBeNull()
  })

  it('sem texto alternativo usa o título; sem dimensões, null', () => {
    expect(toImagemDestaque({ url: '/a.png', alt: '  ' }, 'Associação')).toEqual({
      url: '/a.png',
      alt: 'Associação',
      width: null,
      height: null,
    })
  })
})
