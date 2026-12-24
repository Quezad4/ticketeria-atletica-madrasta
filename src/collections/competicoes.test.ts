import { APIError, type Access, type CollectionBeforeDeleteHook } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { admin, portaria, visitante } from '../access/usuarios-de-teste'
import { COMPETICOES_PADRAO, mensagemExclusaoDoMenu, validateSlug } from '../lib/competicoes'
import { MAIN_NAV, isNavGroup } from '../lib/navigation'
import { trimText } from '../lib/trim-text'
import { validateOptionalOrder } from '../lib/validators'

import { Competicoes, recusarExclusaoDaCompeticaoDoMenu, validateSlugCompeticaoLivre } from './Competicoes'

type AccessArgs = Parameters<Access>[0]


function run(access: Access | undefined, args: AccessArgs) {
  if (!access) throw new Error('regra de acesso não definida')
  return access(args)
}

const field = (name: string) => Competicoes.fields.find((f) => 'name' in f && f.name === name)

describe('coleção Competições', () => {
  it('visitante só lê: não cria, não edita e não exclui', () => {
    expect(run(Competicoes.access?.read, visitante)).toBe(true)
    expect(run(Competicoes.access?.create, visitante)).toBe(false)
    expect(run(Competicoes.access?.update, visitante)).toBe(false)
    expect(run(Competicoes.access?.delete, visitante)).toBe(false)
  })

  it('admin cria, edita e exclui', () => {
    expect(run(Competicoes.access?.create, admin)).toBe(true)
    expect(run(Competicoes.access?.update, admin)).toBe(true)
    expect(run(Competicoes.access?.delete, admin)).toBe(true)
  })

  it('portaria só lê, como visitante: não cria, não edita e não exclui (issue #59)', () => {
    expect(run(Competicoes.access?.read, portaria)).toBe(true)
    expect(run(Competicoes.access?.create, portaria)).toBe(false)
    expect(run(Competicoes.access?.update, portaria)).toBe(false)
    expect(run(Competicoes.access?.delete, portaria)).toBe(false)
  })

  it('tem só os campos da issue #13', () => {
    expect(Competicoes.fields.map((f) => ('name' in f ? f.name : null))).toEqual([
      'nome',
      'slug',
      'resumo',
      'texto',
      'imagens',
      'datas',
      'ordem',
    ])
  })

  it('nome e slug são obrigatórios; o slug é único', () => {
    expect(field('nome')).toMatchObject({ type: 'text', required: true })
    expect(field('slug')).toMatchObject({ type: 'text', required: true, unique: true, validate: validateSlugCompeticaoLivre })
    for (const name of ['resumo', 'texto', 'imagens', 'datas', 'ordem']) {
      expect(field(name)).not.toMatchObject({ required: true })
    }
  })

  it('texto rico, galeria da Mídia, lista de datas e ordem validada', () => {
    expect(field('resumo')).toMatchObject({ type: 'textarea' })
    expect(field('texto')).toMatchObject({ type: 'richText' })
    expect(field('imagens')).toMatchObject({ type: 'upload', relationTo: 'media', hasMany: true })
    expect(field('ordem')).toMatchObject({ type: 'number', validate: validateOptionalOrder })

    const datas = field('datas')
    expect(datas).toMatchObject({ type: 'array' })
    const subcampos = datas && 'fields' in datas ? datas.fields : []
    expect(subcampos).toMatchObject([
      { name: 'data', type: 'date', required: true },
      { name: 'descricao', type: 'text', required: true },
    ])
  })

  it('textos perdem os espaços das pontas antes de validar (só espaços é recusado)', () => {
    const datas = field('datas')
    const descricao = datas && 'fields' in datas ? datas.fields.find((f) => 'name' in f && f.name === 'descricao') : null
    for (const f of [field('nome'), field('slug'), field('resumo'), descricao]) {
      const hooks = f && 'hooks' in f ? f.hooks?.beforeValidate : undefined
      expect(hooks).toContain(trimText)
    }
  })
})

describe('exclusão das competições do menu (issue #32)', () => {
  type HookArgs = Parameters<CollectionBeforeDeleteHook>[0]

  function chamar(doc: { nome?: string; slug?: string } | null) {
    const findByID = vi.fn().mockResolvedValue(doc)
    const req = { payload: { findByID } }
    const run = () => recusarExclusaoDaCompeticaoDoMenu({ id: 7, req } as unknown as HookArgs)
    return { findByID, req, run }
  }

  it('o hook está ligado no beforeDelete da coleção', () => {
    expect(Competicoes.hooks?.beforeDelete).toContain(recusarExclusaoDaCompeticaoDoMenu)
  })

  it('excluir uma das 5 do menu é recusado com 400 e mensagem clara', async () => {
    for (const { nome, slug } of COMPETICOES_PADRAO) {
      const { run } = chamar({ nome, slug })
      const erro = await run().catch((e: unknown) => e)
      expect(erro).toBeInstanceOf(APIError)
      expect(erro).toMatchObject({ status: 400, message: mensagemExclusaoDoMenu(nome), isPublic: true })
    }
  })

  it('competição comum, ou que não existe mais, segue para a exclusão', async () => {
    await expect(chamar({ nome: 'Torneio X', slug: 'torneio-x' }).run()).resolves.toBeUndefined()
    await expect(chamar(null).run()).resolves.toBeUndefined()
  })

  it('lê o slug do próprio documento, na mesma transação, sem erro se ele sumiu', async () => {
    const { findByID, req, run } = chamar({ nome: 'Torneio X', slug: 'torneio-x' })
    await run()
    expect(findByID).toHaveBeenCalledOnce()
    expect(findByID.mock.calls[0][0]).toMatchObject({
      collection: 'competicoes',
      id: 7,
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      req,
    })
  })
})

describe('competições de fábrica', () => {
  it('são as 5 do submenu Competições, com os mesmos nomes e endereços', () => {
    const grupo = MAIN_NAV.find(isNavGroup)
    expect(grupo?.children).toEqual(
      COMPETICOES_PADRAO.map(({ nome, slug }) => ({ label: nome, href: `/competicoes/${slug}` })),
    )
  })

  it('têm slug válido e ordem na mesma sequência do menu', () => {
    COMPETICOES_PADRAO.forEach(({ slug, ordem }, index) => {
      expect(validateSlug(slug)).toBe(true)
      expect(ordem).toBe(index + 1)
    })
  })
})
