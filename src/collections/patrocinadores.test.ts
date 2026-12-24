import { APIError, type Access, type CollectionBeforeDeleteHook } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { admin, portaria, visitante } from '../access/usuarios-de-teste'
import { trimText } from '../lib/trim-text'
import { validateOptionalHttpUrl, validateOptionalOrder } from '../lib/validators'

import { Media } from './Media'
import { Patrocinadores, PATROCINADORES_SLUG, recusarExclusaoDeLogoEmUso } from './Patrocinadores'

type AccessArgs = Parameters<Access>[0]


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

  it('admin cria, edita e exclui', () => {
    expect(run(Patrocinadores.access?.create, admin)).toBe(true)
    expect(run(Patrocinadores.access?.update, admin)).toBe(true)
    expect(run(Patrocinadores.access?.delete, admin)).toBe(true)
  })

  it('portaria só lê, como visitante: não cria, não edita e não exclui (issue #59)', () => {
    expect(run(Patrocinadores.access?.read, portaria)).toBe(true)
    expect(run(Patrocinadores.access?.create, portaria)).toBe(false)
    expect(run(Patrocinadores.access?.update, portaria)).toBe(false)
    expect(run(Patrocinadores.access?.delete, portaria)).toBe(false)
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

describe('apagar da Mídia uma imagem usada como logo', () => {
  type HookArgs = Parameters<CollectionBeforeDeleteHook>[0]

  function chamar(nomes: string[], id: number | string = 7) {
    const find = vi.fn().mockResolvedValue({ docs: nomes.map((nome, i) => ({ id: i + 1, nome })) })
    const req = { payload: { find } }
    const args = { id, req, collection: Media, context: {} } as unknown as HookArgs
    return { find, req, result: recusarExclusaoDeLogoEmUso(args) }
  }

  it('a Mídia roda a verificação antes de apagar', () => {
    expect(Media.hooks?.beforeDelete).toContain(recusarExclusaoDeLogoEmUso)
  })

  it('imagem que não é logo de ninguém pode ser apagada', async () => {
    const { result } = chamar([])
    await expect(result).resolves.toBeUndefined()
  })

  it('imagem em uso é recusada com 400 e o nome do patrocinador', async () => {
    const { result } = chamar(['Padaria Exemplo'])
    const error = await result.catch((e: unknown) => e)
    expect(error).toBeInstanceOf(APIError)
    expect(error).toMatchObject({ status: 400, isPublic: true })
    expect((error as APIError).message).toBe(
      'Esta imagem é o logo do patrocinador "Padaria Exemplo". Troque o logo ou exclua o patrocinador antes de apagar a imagem.',
    )
  })

  it('procura todos os patrocinadores com esse logo, ativos ou inativos, na mesma transação', async () => {
    const { find, req, result } = chamar([], 42)
    await result
    expect(find).toHaveBeenCalledTimes(1)
    const query = find.mock.calls[0][0]
    expect(query).toMatchObject({
      collection: PATROCINADORES_SLUG,
      where: { logo: { equals: 42 } },
      pagination: false,
      overrideAccess: true,
      req,
    })
    // Sem filtro de ativo: um inativo também segura a imagem.
    expect(JSON.stringify(query.where)).not.toContain('ativo')
  })
})
