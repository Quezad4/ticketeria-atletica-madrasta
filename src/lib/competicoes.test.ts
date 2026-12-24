import { describe, expect, it } from 'vitest'

import {
  COMPETICOES_PADRAO,
  type CompeticaoDoc,
  SLUGS_DO_MENU,
  formatarData,
  isSlugDoMenu,
  isValidSlug,
  mensagemExclusaoDoMenu,
  mensagemSlugDoMenu,
  safeHref,
  toCompeticao,
  toCompeticoesCards,
  toDatas,
  toImagens,
  toTexto,
  validateSlug,
  validateSlugCompeticao,
} from './competicoes'

const paragrafo = (text: string) => ({ type: 'paragraph', children: text ? [{ type: 'text', text }] : [] })
const texto = (...children: object[]) => ({ root: { type: 'root', children } })

const imagem = { url: '/api/media/file/jim.png', alt: 'Torcida no Jim', width: 800, height: 600 }

describe('slug', () => {
  it('aceita minúsculas sem acento, números e hífens entre eles', () => {
    for (const slug of ['jim', 'maior-inter', 'copinha-2027']) expect(isValidSlug(slug)).toBe(true)
  })

  it('recusa maiúscula, acento, espaço, barra, hífen nas pontas ou duplo', () => {
    for (const slug of ['Jim', 'competição', 'maior inter', 'a/b', '-jim', 'jim-', 'maior--inter', '', '../admin']) {
      expect(isValidSlug(slug)).toBe(false)
    }
    expect(isValidSlug('a'.repeat(61))).toBe(false)
    expect(isValidSlug(null)).toBe(false)
  })

  it('validate: vazio pede o slug; formato errado explica a regra', () => {
    expect(validateSlug('')).toBe('Informe o slug.')
    expect(validateSlug(undefined)).toBe('Informe o slug.')
    expect(validateSlug('Maior Inter')).toMatch(/^Use só letras minúsculas sem acento, números e hífens/)
    expect(validateSlug('maior-inter')).toBe(true)
  })
})

describe('slugs das competições do menu (issue #32)', () => {
  it('são os 5 do submenu, e só eles', () => {
    expect(SLUGS_DO_MENU).toEqual(COMPETICOES_PADRAO.map((c) => c.slug))
    for (const slug of SLUGS_DO_MENU) expect(isSlugDoMenu(slug)).toBe(true)
    for (const slug of ['jim-2027', 'JIM', ' jim', 'copa', '', null, undefined, 1]) expect(isSlugDoMenu(slug)).toBe(false)
  })

  it('editar uma do menu mantendo o slug é aceito', () => {
    for (const slug of SLUGS_DO_MENU) {
      expect(validateSlugCompeticao(slug, { operation: 'update', previousValue: slug })).toBe(true)
    }
  })

  it('trocar o slug de uma do menu é recusado com mensagem clara, mesmo para slug válido, inválido ou vazio', () => {
    for (const novo of ['jim-2027', 'outro', 'Jim', '', undefined, null]) {
      expect(validateSlugCompeticao(novo, { operation: 'update', previousValue: 'jim' })).toBe(mensagemSlugDoMenu('jim'))
    }
    expect(mensagemSlugDoMenu('maior-inter')).toBe(
      'Este endereço (/competicoes/maior-inter) é usado no menu do site e não pode ser alterado.',
    )
  })

  it('outras competições continuam mudando de slug, com a validação de formato', () => {
    expect(validateSlugCompeticao('novo-slug', { operation: 'update', previousValue: 'torneio-x' })).toBe(true)
    expect(validateSlugCompeticao('Novo Slug', { operation: 'update', previousValue: 'torneio-x' })).toBe(
      validateSlug('Novo Slug'),
    )
    // Uma competição comum pode até assumir um slug do menu que esteja livre
    // (ex.: recriar a Jim): o slug único no banco impede duplicar.
    expect(validateSlugCompeticao('jim', { operation: 'update', previousValue: 'torneio-x' })).toBe(true)
  })

  it('na criação não há slug anterior: vale só o formato', () => {
    expect(validateSlugCompeticao('jim', { operation: 'create' })).toBe(true)
    expect(validateSlugCompeticao('', { operation: 'create' })).toBe('Informe o slug.')
    expect(validateSlugCompeticao('maior-inter')).toBe(true)
  })

  it('mensagem de exclusão cita a competição e o que continua editável', () => {
    expect(mensagemExclusaoDoMenu('Jim')).toBe(
      'A competição "Jim" está no menu do site e não pode ser excluída. Nome, texto, datas, imagens e ordem continuam editáveis.',
    )
    expect(mensagemExclusaoDoMenu('  ')).toMatch(/^Esta competição está no menu do site/)
    expect(mensagemExclusaoDoMenu(null)).toMatch(/^Esta competição está no menu do site/)
  })
})

describe('datas', () => {
  it('mostra por extenso no fuso da Atlética, sem pular de dia', () => {
    // O /admin grava o dia escolhido ao meio-dia (UTC).
    expect(formatarData('2026-03-10T12:00:00.000Z')).toEqual({ iso: '2026-03-10', texto: '10 de março de 2026' })
    // Meia-noite em Goiânia (03:00 UTC) continua sendo o mesmo dia.
    expect(formatarData('2026-12-01T03:00:00.000Z')).toEqual({ iso: '2026-12-01', texto: '1 de dezembro de 2026' })
    expect(formatarData('não é data')).toBeNull()
  })

  it('mantém a ordem do /admin e descarta item sem data válida ou sem descrição', () => {
    expect(
      toDatas([
        { data: '2026-05-02T12:00:00.000Z', descricao: ' Final ' },
        { data: '2026-05-01T12:00:00.000Z', descricao: 'Abertura' },
        { data: null, descricao: 'Sem data' },
        { data: '2026-05-03T12:00:00.000Z', descricao: '   ' },
      ]),
    ).toEqual([
      { iso: '2026-05-02', texto: '2 de maio de 2026', descricao: 'Final' },
      { iso: '2026-05-01', texto: '1 de maio de 2026', descricao: 'Abertura' },
    ])
    expect(toDatas(null)).toEqual([])
  })
})

describe('imagens', () => {
  it('usa só imagens carregadas; sem texto alternativo, usa o nome da competição', () => {
    expect(toImagens([imagem, 7, null, { url: null }, { url: '/api/media/file/b.png', alt: ' ' }], 'Jim')).toEqual([
      imagem,
      { url: '/api/media/file/b.png', alt: 'Imagem de Jim', width: null, height: null },
    ])
    expect(toImagens(undefined, 'Jim')).toEqual([])
  })
})

describe('texto rico', () => {
  it('editor vazio, só espaços ou ausente conta como sem texto', () => {
    expect(toTexto(null)).toBeNull()
    expect(toTexto({})).toBeNull()
    expect(toTexto(texto(paragrafo('')))).toBeNull()
    expect(toTexto(texto(paragrafo('   '), paragrafo('')))).toBeNull()
  })

  it('com alguma letra, mesmo dentro de lista, devolve o texto', () => {
    const lista = texto({ type: 'list', children: [{ type: 'listitem', children: [{ type: 'text', text: 'Futsal' }] }] })
    expect(toTexto(lista)).toBe(lista)
    expect(toTexto(texto(paragrafo('O maior evento')))).not.toBeNull()
  })
})

describe('links do texto', () => {
  it('mantém https, http, mailto, tel e caminhos do próprio site', () => {
    for (const url of ['https://madrasta.com.br', 'http://exemplo.com/a?b=1', 'mailto:contato@exemplo.com', 'tel:+5562999999999', '/contato', '#datas']) {
      expect(safeHref(url)).toBe(url)
    }
  })

  it('recusa javascript:, data:, outro protocolo e endereço que sai do site com //', () => {
    for (const url of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,oi', 'ftp://x.com', '//malicioso.com', '/\\malicioso.com', 'texto', '', null, 42]) {
      expect(safeHref(url)).toBeNull()
    }
  })
})

describe('cards da /competicoes', () => {
  const docs: CompeticaoDoc[] = [
    { id: 1, nome: 'Copinha', slug: 'copinha', ordem: 5 },
    { id: 2, nome: 'Sem ordem', slug: 'sem-ordem', ordem: null },
    { id: 3, nome: 'Jim', slug: 'jim', ordem: 1, resumo: ' Jogos de inverno ', imagens: [imagem] },
    { id: 4, nome: '   ', slug: 'em-branco', ordem: 2 },
    { id: 5, nome: 'Slug ruim', slug: 'Slug Ruim', ordem: 3 },
    { id: 6, nome: 'Amistoso', slug: 'amistoso', ordem: 5 },
  ]

  it('ordena pelo campo ordem (sem ordem no fim, empate pelo nome) e pula nome ou slug inválido', () => {
    expect(toCompeticoesCards(docs).map((c) => c.nome)).toEqual(['Jim', 'Amistoso', 'Copinha', 'Sem ordem'])
  })

  it('capa é a primeira imagem da galeria; resumo vazio vira null', () => {
    const [jim, amistoso] = toCompeticoesCards(docs)
    expect(jim).toEqual({ id: 3, nome: 'Jim', slug: 'jim', resumo: 'Jogos de inverno', capa: imagem })
    expect(amistoso).toMatchObject({ resumo: null, capa: null })
  })
})

describe('página da competição', () => {
  it('só com o nome: texto null, sem datas e sem galeria', () => {
    expect(toCompeticao({ id: 1, nome: ' Jim ', slug: 'jim' })).toEqual({
      nome: 'Jim',
      slug: 'jim',
      texto: null,
      datas: [],
      galeria: [],
    })
  })

  it('completa: texto, datas e galeria', () => {
    const conteudo = texto(paragrafo('O maior evento'))
    const competicao = toCompeticao({
      id: 1,
      nome: 'Jim',
      slug: 'jim',
      texto: conteudo,
      datas: [{ data: '2026-07-20T12:00:00.000Z', descricao: 'Abertura' }],
      imagens: [imagem],
    })
    expect(competicao).toEqual({
      nome: 'Jim',
      slug: 'jim',
      texto: conteudo,
      datas: [{ iso: '2026-07-20', texto: '20 de julho de 2026', descricao: 'Abertura' }],
      galeria: [imagem],
    })
  })

  it('sem nome ou com slug inválido não vira página', () => {
    expect(toCompeticao({ id: 1, nome: '', slug: 'jim' })).toBeNull()
    expect(toCompeticao({ id: 1, nome: 'Jim', slug: 'JIM' })).toBeNull()
  })
})
