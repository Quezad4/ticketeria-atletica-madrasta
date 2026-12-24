import type { Payload } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import {
  CHAMADAS,
  classificarLink,
  linkExiste,
  MSG_LINK_FORMATO,
  MSG_LINK_SEM_TEXTO,
  MSG_TEXTO_SEM_LINK,
  msgLinkInexistente,
  PAGINA_INICIAL_VAZIA,
  QUEM_SOMOS_TITULO_PADRAO,
  ROTAS_FIXAS,
  rotaInterna,
  TITULO_PADRAO,
  toPaginaInicial,
  validateLinkDoBotao,
  validateTextoDoBotao,
} from './pagina-inicial'

type Options = Parameters<typeof validateLinkDoBotao>[1]

/** Banco falso: só existem as competições e Páginas com estes slugs. */
function bancoCom(slugs: { competicoes?: string[]; paginas?: string[] }) {
  const count = vi.fn(async ({ collection, where }: { collection: string; where: { slug: { equals: string } } }) => {
    const lista = (collection === 'competicoes' ? slugs.competicoes : slugs.paginas) ?? []
    return { totalDocs: lista.includes(where.slug.equals) ? 1 : 0 }
  })
  return { count } as unknown as Pick<Payload, 'count'> & { count: typeof count }
}

function opcoes(siblingData: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const payload = bancoCom({ competicoes: ['jim'], paginas: ['associacao'] })
  const options = {
    event: 'submit',
    siblingData,
    req: { payload, t: (key: string) => key },
    ...extra,
  } as unknown as Options
  return { options, count: payload.count }
}

const textoRico = (text: string) => ({
  root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text }] }] },
})

const imagem = { url: '/api/media/file/torcida.png', alt: 'Torcida no ginásio', width: 1200, height: 800 }

describe('rotaInterna', () => {
  it('rotas fixas do site', () => {
    for (const rota of ROTAS_FIXAS) expect(rotaInterna(rota)).toEqual({ href: rota, rota: { tipo: 'fixa' } })
  })

  it('barra final é tirada', () => {
    expect(rotaInterna('/modalidades/')).toEqual({ href: '/modalidades', rota: { tipo: 'fixa' } })
  })

  it('competição e Página pelo slug', () => {
    expect(rotaInterna('/competicoes/jim')).toEqual({ href: '/competicoes/jim', rota: { tipo: 'competicao', slug: 'jim' } })
    expect(rotaInterna('/associacao')).toEqual({ href: '/associacao', rota: { tipo: 'pagina', slug: 'associacao' } })
  })

  it('recusa âncora, busca, outro site, maiúsculas, subcaminho e rota reservada', () => {
    for (const valor of [
      '/#',
      '/modalidades#x',
      '/modalidades?x=1',
      '//outro-site.com',
      '/Modalidades',
      '/a/b/c',
      '/diretoria/x',
      '/admin',
      '/api',
      '/media',
      '/patrocinadores',
      '/-x-',
    ]) {
      expect(rotaInterna(valor), valor).toBeNull()
    }
  })
})

describe('classificarLink', () => {
  it('caminho do site ou https:// completo', () => {
    expect(classificarLink(' /modalidades ')).toEqual({ href: '/modalidades', externo: false, rota: { tipo: 'fixa' } })
    expect(classificarLink('https://loja.madrasta.com.br')).toEqual({ href: 'https://loja.madrasta.com.br', externo: true })
  })

  it('recusa vazio, "#", javascript:, http://, mailto: e texto qualquer', () => {
    for (const valor of [undefined, null, 1, '', '  ', '#', '#quem-somos', 'javascript:alert(1)', 'http://x.com', 'mailto:a@b.c', 'modalidades']) {
      expect(classificarLink(valor), String(valor)).toBeNull()
    }
  })
})

describe('linkExiste', () => {
  const payload = bancoCom({ competicoes: ['jim'], paginas: ['associacao'] })

  it('link externo e rota fixa existem sem consultar o banco', async () => {
    const count = vi.fn()
    expect(await linkExiste({ count }, classificarLink('https://x.com')!)).toBe(true)
    expect(await linkExiste({ count }, classificarLink('/diretoria')!)).toBe(true)
    expect(count).not.toHaveBeenCalled()
  })

  it('competição e Página precisam estar cadastradas', async () => {
    expect(await linkExiste(payload, classificarLink('/competicoes/jim')!)).toBe(true)
    expect(await linkExiste(payload, classificarLink('/competicoes/copinha')!)).toBe(false)
    expect(await linkExiste(payload, classificarLink('/associacao')!)).toBe(true)
    expect(await linkExiste(payload, classificarLink('/estatuto')!)).toBe(false)
  })

  it('consulta com as regras de acesso de quem pede', async () => {
    const req = { user: null }
    await linkExiste(payload, classificarLink('/associacao')!, req)
    expect(payload.count).toHaveBeenLastCalledWith({
      collection: 'paginas',
      where: { slug: { equals: 'associacao' } },
      overrideAccess: false,
      req,
    })
  })
})

describe('validação do botão', () => {
  it('texto e link vazios passam', async () => {
    expect(await validateTextoDoBotao(undefined, opcoes({}).options)).toBe(true)
    expect(await validateLinkDoBotao(undefined, opcoes({}).options)).toBe(true)
  })

  it('texto sem link e link sem texto são recusados', async () => {
    expect(await validateLinkDoBotao('', opcoes({ textoBotao: 'Seja sócio' }).options)).toBe(MSG_TEXTO_SEM_LINK)
    expect(await validateTextoDoBotao('', opcoes({ linkBotao: '/associacao' }).options)).toBe(MSG_LINK_SEM_TEXTO)
  })

  it('link fora do formato é recusado sem consultar o banco', async () => {
    for (const link of ['#', 'javascript:alert(1)', '/admin', 'www.madrasta.com.br']) {
      const { options, count } = opcoes({ textoBotao: 'Ir' })
      expect(await validateLinkDoBotao(link, options), link).toBe(MSG_LINK_FORMATO)
      expect(count).not.toHaveBeenCalled()
    }
  })

  it('link para página que não existe é recusado com o endereço', async () => {
    const { options } = opcoes({ textoBotao: 'Ir' })
    expect(await validateLinkDoBotao('/estatuto', options)).toBe(msgLinkInexistente('/estatuto'))
    expect(await validateLinkDoBotao('/competicoes/copinha', options)).toBe(msgLinkInexistente('/competicoes/copinha'))
    expect(msgLinkInexistente('/estatuto')).toBe(
      'O endereço /estatuto não existe no site. Confira o endereço ou crie a página antes.',
    )
  })

  it('link para página que existe passa', async () => {
    for (const link of ['/', '/modalidades', '/associacao', '/competicoes/jim', 'https://loja.madrasta.com.br']) {
      expect(await validateLinkDoBotao(link, opcoes({ textoBotao: 'Ir' }).options), link).toBe(true)
    }
  })

  it('enquanto edita no painel (onChange), não consulta o banco', async () => {
    const { options, count } = opcoes({ textoBotao: 'Ir' }, { event: 'onChange' })
    expect(await validateLinkDoBotao('/estatuto', options)).toBe(true)
    expect(count).not.toHaveBeenCalled()
  })

  it('mantém a validação padrão do Payload (tamanho máximo)', async () => {
    const { options } = opcoes({ linkBotao: '/associacao' }, { maxLength: 5 })
    expect(await validateTextoDoBotao('Seja sócio', options)).not.toBe(true)
  })
})

describe('CHAMADAS', () => {
  it('Diretoria, Modalidades e Competições, nesta ordem, para rotas que existem', () => {
    expect(CHAMADAS.map((c) => c.titulo)).toEqual(['Diretoria', 'Modalidades', 'Competições'])
    for (const chamada of CHAMADAS) expect(rotaInterna(chamada.href)?.rota).toEqual({ tipo: 'fixa' })
  })
})

describe('toPaginaInicial', () => {
  it('sem documento ou com tudo vazio, nenhuma seção', () => {
    expect(toPaginaInicial(null, true)).toEqual(PAGINA_INICIAL_VAZIA)
    expect(toPaginaInicial({}, true)).toEqual(PAGINA_INICIAL_VAZIA)
    expect(
      toPaginaInicial(
        {
          destaque: { titulo: '  ', subtitulo: '', imagem: null, textoBotao: null, linkBotao: null },
          quemSomos: { titulo: 'Só o título', texto: textoRico('   '), imagem: 7 },
        },
        true,
      ),
    ).toEqual(PAGINA_INICIAL_VAZIA)
  })

  it('destaque completo', () => {
    const inicio = toPaginaInicial(
      {
        destaque: {
          titulo: ' Bem-vindo ',
          subtitulo: 'Medicina UFG',
          imagem,
          textoBotao: 'Seja sócio',
          linkBotao: '/associacao/',
        },
      },
      true,
    )
    expect(inicio.destaque).toEqual({
      titulo: 'Bem-vindo',
      subtitulo: 'Medicina UFG',
      imagem,
      botao: { texto: 'Seja sócio', href: '/associacao', externo: false },
    })
    expect(inicio.quemSomos).toBeNull()
  })

  it('botão só com texto, link aceito e página que existe', () => {
    const destaque = (textoBotao: string | null, linkBotao: string | null, ok = true) =>
      toPaginaInicial({ destaque: { titulo: 'Oi', textoBotao, linkBotao } }, ok).destaque?.botao
    expect(destaque('Ir', 'https://x.com')).toEqual({ texto: 'Ir', href: 'https://x.com', externo: true })
    expect(destaque(null, '/modalidades')).toBeNull()
    expect(destaque('Ir', null)).toBeNull()
    expect(destaque('Ir', '#')).toBeNull()
    expect(destaque('Ir', 'javascript:alert(1)')).toBeNull()
    expect(destaque('Ir', '/estatuto', false)).toBeNull()
  })

  it('destaque sem título, mas com imagem: título padrão e alt da imagem', () => {
    const inicio = toPaginaInicial({ destaque: { imagem: { ...imagem, alt: '' } } }, true)
    expect(inicio.destaque).toEqual({
      titulo: null,
      subtitulo: null,
      imagem: { ...imagem, alt: TITULO_PADRAO },
      botao: null,
    })
  })

  it('imagem só com id (sem carregar) não aparece', () => {
    expect(toPaginaInicial({ destaque: { imagem: 7 } }, true).destaque).toBeNull()
  })

  it('Quem somos com texto ou imagem; título padrão quando vazio', () => {
    const comTexto = toPaginaInicial({ quemSomos: { texto: textoRico('Somos a Madrasta.') } }, true).quemSomos
    expect(comTexto?.titulo).toBe(QUEM_SOMOS_TITULO_PADRAO)
    expect(comTexto?.texto).toEqual(textoRico('Somos a Madrasta.'))
    expect(comTexto?.imagem).toBeNull()

    const comImagem = toPaginaInicial({ quemSomos: { titulo: 'Nossa história', imagem } }, true).quemSomos
    expect(comImagem).toEqual({ titulo: 'Nossa história', texto: null, imagem })
  })
})
