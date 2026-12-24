import { en } from '@payloadcms/translations/languages/en'
import { APIError, ValidationError, type Access, type FieldAccess, type PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { PAPEL_PADRAO, Users } from '../collections/Users'
import { MENSAGEM_PAINEL_SEM_PERMISSAO, MENSAGEM_PAINEL_SO_ADMIN, TRADUCOES_DO_PAINEL } from '../lib/painel'

import { PAPEIS } from './index'
import {
  MENSAGEM_ULTIMO_ADMIN_APAGAR,
  MENSAGEM_ULTIMO_ADMIN_REBAIXAR,
  escolherPapelNaCriacao,
  lerUsuarios,
  papelAoSalvar,
  protegerUltimoAdmin,
  trocarPapel,
} from './usuarios'
import { USUARIO_ADMIN, USUARIO_PORTARIA, USUARIO_SEM_PAPEL, admin, portaria, semPapel, visitante } from './usuarios-de-teste'

type AccessArgs = Parameters<Access>[0]
type FieldAccessArgs = Parameters<FieldAccess>[0]

function run(access: Access | undefined, args: AccessArgs) {
  if (!access) throw new Error('regra de acesso não definida')
  return access(args)
}

const campoPapel = Users.fields.find((field) => 'name' in field && field.name === 'papel')

/**
 * Pedido falso com um banco de usuários em memória. O `count` entende só os
 * filtros que as regras usam: papel igual e id diferente.
 */
function fakeReq(user: unknown, usuarios: { id: number; papel: string }[]) {
  const count = vi.fn(async ({ where }: { where?: { and?: Record<string, { equals?: unknown; not_equals?: unknown }>[] } }) => {
    const filtros = where?.and ?? []
    const totalDocs = usuarios.filter((u) =>
      filtros.every((filtro) => {
        if (filtro.papel) return u.papel === filtro.papel.equals
        if (filtro.id) return String(u.id) !== String(filtro.id.not_equals)
        return true
      }),
    ).length
    return { totalDocs }
  })
  const findByID = vi.fn(async ({ id }: { id: number | string }) => usuarios.find((u) => String(u.id) === String(id)) ?? null)
  const req = { user, payload: { count, findByID } } as unknown as PayloadRequest
  return { req, count, findByID }
}

const doisAdmins = [
  { id: 1, papel: 'admin' },
  { id: 5, papel: 'admin' },
  { id: 2, papel: 'portaria' },
]
const umAdmin = [
  { id: 1, papel: 'admin' },
  { id: 2, papel: 'portaria' },
]

type ArgsDoSalvar = Parameters<typeof papelAoSalvar>[0]
const salvar = (args: Partial<ArgsDoSalvar>) => papelAoSalvar(args as ArgsDoSalvar)
type ArgsDoApagar = Parameters<typeof protegerUltimoAdmin>[0]
const apagar = (args: Partial<ArgsDoApagar>) => protegerUltimoAdmin(args as ArgsDoApagar)

describe('campo Papel da coleção users (issue #59)', () => {
  it('é obrigatório e só aceita admin ou portaria', () => {
    expect(PAPEIS).toEqual(['admin', 'portaria'])
    expect(campoPapel).toMatchObject({
      type: 'select',
      required: true,
      options: [
        { value: 'admin', label: 'Admin' },
        { value: 'portaria', label: 'Portaria' },
      ],
    })
  })

  it('tem padrão fixo admin, que vira o padrão da coluna e migra os usuários que já existem', () => {
    // Um padrão em função não vai para o banco: a coluna nova ficaria sem
    // valor nos usuários antigos, e o push do schema pararia pedindo confirmação.
    expect(PAPEL_PADRAO).toBe('admin')
    expect(campoPapel).toMatchObject({ defaultValue: 'admin' })
  })

  it('o papel é escolhido só pelo admin e nunca trocado pelo próprio usuário', () => {
    expect(campoPapel).toMatchObject({ access: { create: escolherPapelNaCriacao, update: trocarPapel } })
  })
})

describe('acesso à coleção users (issue #59)', () => {
  it('só o admin entra no /admin', () => {
    expect(run(Users.access?.admin as Access, admin)).toBe(true)
    expect(run(Users.access?.admin as Access, portaria)).toBe(false)
    expect(run(Users.access?.admin as Access, semPapel)).toBe(false)
    expect(run(Users.access?.admin as Access, visitante)).toBe(false)
  })

  it('só o admin cria, edita, desbloqueia e apaga usuários', () => {
    for (const operacao of ['create', 'update', 'delete', 'unlock'] as const) {
      const access = Users.access?.[operacao] as Access
      expect(run(access, admin), operacao).toBe(true)
      expect(run(access, portaria), operacao).toBe(false)
      expect(run(access, semPapel), operacao).toBe(false)
      expect(run(access, visitante), operacao).toBe(false)
    }
  })

  it('a leitura usa a regra lerUsuarios', () => {
    expect(Users.access?.read).toBe(lerUsuarios)
  })

  it('o admin lê todos; a portaria só o próprio cadastro; o visitante nada', () => {
    expect(run(lerUsuarios, admin)).toBe(true)
    expect(run(lerUsuarios, portaria)).toEqual({ id: { equals: USUARIO_PORTARIA.id } })
    expect(run(lerUsuarios, semPapel)).toEqual({ id: { equals: USUARIO_SEM_PAPEL.id } })
    expect(run(lerUsuarios, visitante)).toBe(false)
  })

  it('a senha mínima e o bloqueio de login continuam valendo para os dois papéis', () => {
    expect(Users.auth).toMatchObject({ maxLoginAttempts: 5, lockTime: 10 * 60 * 1000 })
    expect(Users.hooks?.beforeOperation?.length).toBe(1)
  })

  it('os hooks do papel estão ligados', () => {
    expect(Users.hooks?.beforeChange).toContain(papelAoSalvar)
    expect(Users.hooks?.beforeDelete).toContain(protegerUltimoAdmin)
  })
})

describe('quem escolhe e troca o papel', () => {
  const comoCampo = (user: unknown, id?: number | string) => ({ req: { user }, id }) as unknown as FieldAccessArgs

  it('na criação, só o admin escolhe o papel', () => {
    expect(escolherPapelNaCriacao(comoCampo(USUARIO_ADMIN))).toBe(true)
    expect(escolherPapelNaCriacao(comoCampo(USUARIO_PORTARIA))).toBe(false)
    expect(escolherPapelNaCriacao(comoCampo(null))).toBe(false)
  })

  it('o admin troca o papel de outro usuário', () => {
    expect(trocarPapel(comoCampo(USUARIO_ADMIN, 5))).toBe(true)
    expect(trocarPapel(comoCampo(USUARIO_ADMIN, '5'))).toBe(true)
  })

  it('ninguém troca o próprio papel, nem com o id em texto', () => {
    expect(trocarPapel(comoCampo(USUARIO_ADMIN, USUARIO_ADMIN.id))).toBe(false)
    expect(trocarPapel(comoCampo(USUARIO_ADMIN, String(USUARIO_ADMIN.id)))).toBe(false)
    const peloDoc = { req: { user: USUARIO_ADMIN }, doc: { id: USUARIO_ADMIN.id } } as unknown as FieldAccessArgs
    expect(trocarPapel(peloDoc)).toBe(false)
  })

  it('portaria e visitante não trocam papel de ninguém', () => {
    expect(trocarPapel(comoCampo(USUARIO_PORTARIA, USUARIO_PORTARIA.id))).toBe(false)
    expect(trocarPapel(comoCampo(USUARIO_PORTARIA, 1))).toBe(false)
    expect(trocarPapel(comoCampo(null, 1))).toBe(false)
  })
})

describe('primeiro usuário', () => {
  it('com a coleção vazia vira admin, mesmo se o pedido mandar portaria', async () => {
    const { req } = fakeReq(null, [])
    const data = await salvar({ operation: 'create', data: { email: 'a@example.com', papel: 'portaria' }, req })
    expect(data).toMatchObject({ papel: 'admin', email: 'a@example.com' })
  })

  it('com usuários cadastrados, o papel escolhido pelo admin fica', async () => {
    const { req } = fakeReq(USUARIO_ADMIN, umAdmin)
    const data = await salvar({ operation: 'create', data: { papel: 'portaria' }, req })
    expect(data).toEqual({ papel: 'portaria' })
  })
})

describe('último admin', () => {
  it('não pode virar portaria', async () => {
    const { req } = fakeReq(USUARIO_ADMIN, umAdmin)
    const erro = await salvar({ operation: 'update', data: { papel: 'portaria' }, originalDoc: { id: 1, papel: 'admin' }, req }).catch(
      (e: unknown) => e,
    )
    expect(erro).toBeInstanceOf(ValidationError)
    expect(erro).toMatchObject({ status: 400, data: { errors: [{ path: 'papel', message: MENSAGEM_ULTIMO_ADMIN_REBAIXAR }] } })
  })

  it('com outro admin, um admin pode virar portaria', async () => {
    const { req } = fakeReq(USUARIO_ADMIN, doisAdmins)
    const data = await salvar({ operation: 'update', data: { papel: 'portaria' }, originalDoc: { id: 5, papel: 'admin' }, req })
    expect(data).toEqual({ papel: 'portaria' })
  })

  it('editar o último admin sem mudar o papel continua valendo, sem consultar o banco', async () => {
    const { req, count } = fakeReq(USUARIO_ADMIN, umAdmin)
    const data = await salvar({ operation: 'update', data: { papel: 'admin', email: 'b@example.com' }, originalDoc: { id: 1, papel: 'admin' }, req })
    expect(data).toMatchObject({ email: 'b@example.com' })
    expect(count).not.toHaveBeenCalled()
  })

  it('não pode ser apagado', async () => {
    const { req } = fakeReq(USUARIO_ADMIN, umAdmin)
    const erro = await apagar({ id: 1, req }).catch((e: unknown) => e)
    expect(erro).toBeInstanceOf(APIError)
    expect(erro).toMatchObject({ status: 400, message: MENSAGEM_ULTIMO_ADMIN_APAGAR, isPublic: true })
  })

  it('com outro admin, um admin pode ser apagado', async () => {
    const { req } = fakeReq(USUARIO_ADMIN, doisAdmins)
    await expect(apagar({ id: 5, req })).resolves.toBeUndefined()
  })

  it('apagar um usuário da portaria não depende de quantos admins existem', async () => {
    const { req, count } = fakeReq(USUARIO_ADMIN, umAdmin)
    await expect(apagar({ id: 2, req })).resolves.toBeUndefined()
    expect(count).not.toHaveBeenCalled()
  })

  it('a trava conta os admins na mesma transação do pedido', async () => {
    const { req, count } = fakeReq(USUARIO_ADMIN, doisAdmins)
    await apagar({ id: 5, req })
    expect(count).toHaveBeenCalledWith(expect.objectContaining({ collection: 'users', overrideAccess: true, req }))
  })

  it('operação do servidor sem usuário (Local API) não passa pela trava, como não passa pelo access', async () => {
    const { req, count, findByID } = fakeReq(null, umAdmin)
    await expect(apagar({ id: 1, req })).resolves.toBeUndefined()
    const data = await salvar({ operation: 'update', data: { papel: 'portaria' }, originalDoc: { id: 1, papel: 'admin' }, req })
    expect(data).toEqual({ papel: 'portaria' })
    expect(count).not.toHaveBeenCalled()
    expect(findByID).not.toHaveBeenCalled()
  })
})

describe('página "não autorizado" do /admin', () => {
  it('mostra a recusa em português', () => {
    expect(TRADUCOES_DO_PAINEL.en.error).toEqual({
      unauthorizedAdmin: MENSAGEM_PAINEL_SO_ADMIN,
      notAllowedToAccessPage: MENSAGEM_PAINEL_SEM_PERMISSAO,
    })
  })

  it('usa chaves que existem no Payload (quebra se uma atualização as renomear)', () => {
    const chaves = Object.keys(en.translations.error)
    expect(chaves).toContain('unauthorizedAdmin')
    expect(chaves).toContain('notAllowedToAccessPage')
  })
})
