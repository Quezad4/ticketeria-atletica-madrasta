import type { Access } from 'payload'
import { describe, expect, it } from 'vitest'

import { PAGINAS_SLUG } from '../lib/paginas'
import { trimText } from '../lib/trim-text'

import { Paginas, validateSlugPaginaLivre } from './Paginas'
import { textoEditor } from './texto-editor'

type AccessArgs = Parameters<Access>[0]

const visitante = { req: { user: null } } as unknown as AccessArgs
const logado = { req: { user: { id: 1, email: 'admin@example.com', collection: 'users' } } } as unknown as AccessArgs

function run(access: Access | undefined, args: AccessArgs) {
  if (!access) throw new Error('regra de acesso não definida')
  return access(args)
}

const field = (name: string) => Paginas.fields.find((f) => 'name' in f && f.name === name)

describe('coleção Páginas', () => {
  it('slug da coleção', () => {
    expect(Paginas.slug).toBe(PAGINAS_SLUG)
  })

  it('visitante só lê: não cria, não edita e não exclui', () => {
    expect(run(Paginas.access?.read, visitante)).toBe(true)
    expect(run(Paginas.access?.create, visitante)).toBe(false)
    expect(run(Paginas.access?.update, visitante)).toBe(false)
    expect(run(Paginas.access?.delete, visitante)).toBe(false)
  })

  it('usuário logado no /admin cria, edita e exclui', () => {
    expect(run(Paginas.access?.create, logado)).toBe(true)
    expect(run(Paginas.access?.update, logado)).toBe(true)
    expect(run(Paginas.access?.delete, logado)).toBe(true)
  })

  it('tem só os campos da issue #15', () => {
    expect(Paginas.fields.map((f) => ('name' in f ? f.name : null))).toEqual(['titulo', 'slug', 'conteudo', 'imagem'])
  })

  it('título e slug obrigatórios; slug único e validado; conteúdo e imagem opcionais', () => {
    expect(field('titulo')).toMatchObject({ type: 'text', required: true })
    expect(field('slug')).toMatchObject({ type: 'text', required: true, unique: true, validate: validateSlugPaginaLivre })
    expect(field('conteudo')).toMatchObject({ type: 'richText', editor: textoEditor })
    expect(field('imagem')).toMatchObject({ type: 'upload', relationTo: 'media' })
    for (const name of ['conteudo', 'imagem']) {
      expect(field(name)).not.toMatchObject({ required: true })
    }
  })

  it('título e slug perdem os espaços das pontas antes de validar', () => {
    for (const f of [field('titulo'), field('slug')]) {
      const hooks = f && 'hooks' in f ? f.hooks?.beforeValidate : undefined
      expect(hooks).toContain(trimText)
    }
  })
})
