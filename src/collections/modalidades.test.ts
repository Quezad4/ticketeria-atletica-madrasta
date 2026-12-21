import type { Access } from 'payload'
import { describe, expect, it } from 'vitest'

import { trimText } from '../lib/trim-text'
import { validateOptionalOrder } from '../lib/validators'

import { Modalidades } from './Modalidades'

type AccessArgs = Parameters<Access>[0]

const visitante = { req: { user: null } } as unknown as AccessArgs
const logado = { req: { user: { id: 1, email: 'admin@example.com', collection: 'users' } } } as unknown as AccessArgs

function run(access: Access | undefined, args: AccessArgs) {
  if (!access) throw new Error('regra de acesso não definida')
  return access(args)
}

const field = (name: string) => Modalidades.fields.find((f) => 'name' in f && f.name === name)

describe('coleção Modalidades', () => {
  it('visitante só lê: não cria, não edita e não exclui', () => {
    expect(run(Modalidades.access?.read, visitante)).toBe(true)
    expect(run(Modalidades.access?.create, visitante)).toBe(false)
    expect(run(Modalidades.access?.update, visitante)).toBe(false)
    expect(run(Modalidades.access?.delete, visitante)).toBe(false)
  })

  it('usuário logado no /admin cria, edita e exclui', () => {
    expect(run(Modalidades.access?.create, logado)).toBe(true)
    expect(run(Modalidades.access?.update, logado)).toBe(true)
    expect(run(Modalidades.access?.delete, logado)).toBe(true)
  })

  it('tem nome, descrição, imagem e ordem', () => {
    expect(Modalidades.fields.map((f) => ('name' in f ? f.name : null))).toEqual(['nome', 'descricao', 'imagem', 'ordem'])
  })

  it('só o nome é obrigatório; a imagem vem da Mídia', () => {
    expect(field('nome')).toMatchObject({ type: 'text', required: true })
    expect(field('descricao')).toMatchObject({ type: 'textarea' })
    expect(field('imagem')).toMatchObject({ type: 'upload', relationTo: 'media' })
    expect(field('ordem')).toMatchObject({ type: 'number', validate: validateOptionalOrder })
    for (const name of ['descricao', 'imagem', 'ordem']) {
      expect(field(name)).not.toMatchObject({ required: true })
    }
  })
})

describe('nome e descrição', () => {
  it('perdem os espaços das pontas antes de validar (nome só com espaços é recusado)', () => {
    for (const name of ['nome', 'descricao']) {
      const f = field(name)
      const hooks = f && 'hooks' in f ? f.hooks?.beforeValidate : undefined
      expect(hooks).toContain(trimText)
    }
  })
})

describe('validação da ordem', () => {
  it('é opcional', () => {
    expect(validateOptionalOrder(null)).toBe(true)
    expect(validateOptionalOrder(undefined)).toBe(true)
  })

  it('aceita inteiro de 0 a 999 e recusa o resto', () => {
    expect(validateOptionalOrder(0)).toBe(true)
    expect(validateOptionalOrder(999)).toBe(true)
    for (const value of [-1, 1000, 1.5]) {
      expect(validateOptionalOrder(value)).toBe('Informe um número inteiro de 0 a 999.')
    }
  })
})
