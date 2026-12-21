import type { Access } from 'payload'
import { describe, expect, it } from 'vitest'

import { COMPETICOES_PADRAO, validateSlug } from '../lib/competicoes'
import { MAIN_NAV, isNavGroup } from '../lib/navigation'
import { trimText } from '../lib/trim-text'
import { validateOptionalOrder } from '../lib/validators'

import { Competicoes } from './Competicoes'

type AccessArgs = Parameters<Access>[0]

const visitante = { req: { user: null } } as unknown as AccessArgs
const logado = { req: { user: { id: 1, email: 'admin@example.com', collection: 'users' } } } as unknown as AccessArgs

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

  it('usuário logado no /admin cria, edita e exclui', () => {
    expect(run(Competicoes.access?.create, logado)).toBe(true)
    expect(run(Competicoes.access?.update, logado)).toBe(true)
    expect(run(Competicoes.access?.delete, logado)).toBe(true)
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
    expect(field('slug')).toMatchObject({ type: 'text', required: true, unique: true, validate: validateSlug })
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
