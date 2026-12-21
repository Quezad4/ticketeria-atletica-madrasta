import type { Access } from 'payload'
import { describe, expect, it } from 'vitest'

import { trimText } from '../lib/trim-text'
import { validateOptionalHttpUrl, validateOptionalOrder } from '../lib/validators'

import { Patrocinadores } from './Patrocinadores'

type AccessArgs = Parameters<Access>[0]

const visitante = { req: { user: null } } as unknown as AccessArgs
const logado = { req: { user: { id: 1, email: 'admin@example.com', collection: 'users' } } } as unknown as AccessArgs

function run(access: Access | undefined, args: AccessArgs) {
  if (!access) throw new Error('regra de acesso não definida')
  return access(args)
}

const field = (name: string) => Patrocinadores.fields.find((f) => 'name' in f && f.name === name)

describe('coleção Patrocinadores', () => {
  it('visitante só lê: não cria, não edita e não exclui', () => {
    expect(run(Patrocinadores.access?.read, visitante)).toBe(true)
    expect(run(Patrocinadores.access?.create, visitante)).toBe(false)
    expect(run(Patrocinadores.access?.update, visitante)).toBe(false)
    expect(run(Patrocinadores.access?.delete, visitante)).toBe(false)
  })

  it('usuário logado no /admin cria, edita e exclui', () => {
    expect(run(Patrocinadores.access?.create, logado)).toBe(true)
    expect(run(Patrocinadores.access?.update, logado)).toBe(true)
    expect(run(Patrocinadores.access?.delete, logado)).toBe(true)
  })

  // Campo novo (principalmente dado de contato de pessoa) precisa de decisão
  // do PM: este teste quebra se alguém acrescentar um campo sem atualizar a lista.
  it('guarda apenas nome, logo, link, ordem e ativo', () => {
    const names = Patrocinadores.fields.map((f) => ('name' in f ? f.name : null))
    expect(names).toEqual(['nome', 'logo', 'link', 'ordem', 'ativo'])
  })

  it('obrigatórios: nome e logo (da Mídia); link e ordem opcionais', () => {
    expect(field('nome')).toMatchObject({ type: 'text', required: true })
    expect(field('logo')).toMatchObject({ type: 'upload', relationTo: 'media', required: true })
    for (const name of ['link', 'ordem']) {
      expect(field(name)).not.toMatchObject({ required: true })
    }
  })

  it('o link só aceita http:// ou https://', () => {
    expect(field('link')).toMatchObject({ type: 'text', validate: validateOptionalHttpUrl })
  })

  it('ordem de 0 a 999, inteira', () => {
    expect(field('ordem')).toMatchObject({ type: 'number', min: 0, max: 999, validate: validateOptionalOrder })
  })

  it('ativo é sim/não e começa marcado', () => {
    expect(field('ativo')).toMatchObject({ type: 'checkbox', defaultValue: true })
  })

  it('nome e link perdem os espaços das pontas antes de validar (nome só com espaços é recusado)', () => {
    for (const name of ['nome', 'link']) {
      const f = field(name)
      const hooks = f && 'hooks' in f ? f.hooks?.beforeValidate : undefined
      expect(hooks).toContain(trimText)
    }
  })
})
