import { en } from '@payloadcms/translations/languages/en'
import { APIError, ValidationError, type Access, type FieldAccess, type PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { PAPEL_PADRAO, Users } from '../collections/Users'
import { MENSAGEM_PAINEL_SEM_PERMISSAO, MENSAGEM_PAINEL_SO_ADMIN, TRADUCOES_DO_PAINEL } from '../lib/painel'
import { exigirSenhaMinima } from '../lib/senha'

import { PAPEIS } from './index'
import {
  ErroUltimoAdmin,
  MENSAGEM_NADA_APAGADO,
  MENSAGEM_ULTIMO_ADMIN_APAGAR,
  MENSAGEM_ULTIMO_ADMIN_REBAIXAR,
  escolherPapelNaCriacao,
  explicarRecusaDoUltimoAdmin,
  lerUsuarios,
  papelAoSalvar,
  protegerUltimoAdmin,
  protegerUltimoAdminEmLote,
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

type UsuarioFalso = { id: number; papel: string }
type Condicao = { equals?: unknown; not_equals?: unknown; in?: unknown[]; not_in?: unknown[] }
type FiltroFalso = { and?: FiltroFalso[]; id?: Condicao; papel?: Condicao }

/** Confere uma condição do `where` do Payload; entende só equals, not_equals, in e not_in. */
function confere(valor: unknown, condicao: Condicao): boolean {
  const igual = (outro: unknown) => String(outro) === String(valor)
  if ('equals' in condicao && !igual(condicao.equals)) return false
  if ('not_equals' in condicao && igual(condicao.not_equals)) return false
  if (condicao.in && !condicao.in.some(igual)) return false
  if (condicao.not_in && condicao.not_in.some(igual)) return false
  return true
}

/** Aplica um `where` com `and`, `id` e `papel` (os filtros que as regras usam). */
function filtrar(usuarios: UsuarioFalso[], where?: FiltroFalso): UsuarioFalso[] {
  const passa = (u: UsuarioFalso, filtro: FiltroFalso): boolean =>
    (filtro.and ?? []).every((parte) => passa(u, parte)) &&
    (!filtro.id || confere(u.id, filtro.id)) &&
    (!filtro.papel || confere(u.papel, filtro.papel))
  return usuarios.filter((u) => !where || passa(u, where))
}

/** Pedido falso com um banco de usuários em memória (`count`, `find` e `findByID`). */
function fakeReq(user: unknown, usuarios: UsuarioFalso[]) {
  const count = vi.fn(async ({ where }: { where?: FiltroFalso }) => ({ totalDocs: filtrar(usuarios, where).length }))
  const find = vi.fn(async ({ where }: { where?: FiltroFalso }) => ({ docs: filtrar(usuarios, where) }))
  const findByID = vi.fn(async ({ id }: { id: number | string }) => usuarios.find((u) => String(u.id) === String(id)) ?? null)
  const req = { user, payload: { count, find, findByID } } as unknown as PayloadRequest
  return { req, count, find, findByID }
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
type ArgsDaOperacao = Parameters<typeof protegerUltimoAdminEmLote>[0]
/** Roda a trava de antes da operação como o Payload roda: uma vez, com o `where` (lote) ou o `id`. */
const operacao = async (operation: string, args: Record<string, unknown>, req: PayloadRequest): Promise<unknown> =>
  await protegerUltimoAdminEmLote({ operation, args, req } as unknown as ArgsDaOperacao)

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
    expect(Users.hooks?.beforeOperation).toEqual([exigirSenhaMinima, protegerUltimoAdminEmLote])
  })

  it('os hooks do papel estão ligados', () => {
    expect(Users.hooks?.beforeChange).toContain(papelAoSalvar)
    expect(Users.hooks?.beforeDelete).toContain(protegerUltimoAdmin)
    expect(Users.hooks?.beforeOperation).toContain(protegerUltimoAdminEmLote)
    expect(Users.hooks?.afterError).toEqual([explicarRecusaDoUltimoAdmin])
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

describe('último admin em exclusão em lote (o Payload roda o beforeDelete de cada documento ao mesmo tempo)', () => {
  it('apagar em lote os dois últimos admins é recusado com a mesma mensagem', async () => {
    const { req } = fakeReq(USUARIO_ADMIN, doisAdmins)
    const erro = await operacao('delete', { where: { id: { in: [1, 5] } } }, req).catch((e: unknown) => e)
    expect(erro).toBeInstanceOf(APIError)
    expect(erro).toMatchObject({ status: 400, message: MENSAGEM_ULTIMO_ADMIN_APAGAR, isPublic: true })
  })

  it('"selecionar todos e apagar" é recusado', async () => {
    const { req } = fakeReq(USUARIO_ADMIN, doisAdmins)
    const erro = await operacao('delete', { where: { id: { in: ['1', '5', '2'] } } }, req).catch((e: unknown) => e)
    expect(erro).toMatchObject({ status: 400, message: MENSAGEM_ULTIMO_ADMIN_APAGAR })
  })

  it('um filtro sem ids (ex.: todos os admins) também é recusado', async () => {
    const { req } = fakeReq(USUARIO_ADMIN, doisAdmins)
    const erro = await operacao('delete', { where: { papel: { equals: 'admin' } } }, req).catch((e: unknown) => e)
    expect(erro).toMatchObject({ status: 400, message: MENSAGEM_ULTIMO_ADMIN_APAGAR })
  })

  it('apagar pelo id o último admin é recusado antes de qualquer documento', async () => {
    const { req } = fakeReq(USUARIO_ADMIN, umAdmin)
    const erro = await operacao('delete', { id: 1 }, req).catch((e: unknown) => e)
    expect(erro).toMatchObject({ status: 400, message: MENSAGEM_ULTIMO_ADMIN_APAGAR })
  })

  it('apagar em lote um admin e a portaria passa quando sobra outro admin', async () => {
    const tresAdmins = [...doisAdmins, { id: 7, papel: 'admin' }]
    const { req } = fakeReq(USUARIO_ADMIN, tresAdmins)
    await expect(operacao('delete', { where: { id: { in: [5, 7, 2] } } }, req)).resolves.toBeUndefined()
  })

  it('apagar em lote só a portaria não consulta quantos admins sobram', async () => {
    const { req, count } = fakeReq(USUARIO_ADMIN, umAdmin)
    await expect(operacao('delete', { where: { id: { in: [2] } } }, req)).resolves.toBeUndefined()
    expect(count).not.toHaveBeenCalled()
  })

  it('consulta o banco na mesma transação do pedido, ignorando o access', async () => {
    const { req, find, count } = fakeReq(USUARIO_ADMIN, doisAdmins)
    await operacao('delete', { where: { id: { in: [5] } } }, req)
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ collection: 'users', overrideAccess: true, pagination: false, req }))
    expect(count).toHaveBeenCalledWith(expect.objectContaining({ collection: 'users', overrideAccess: true, req }))
  })

  it('outras operações não passam pela trava', async () => {
    const { req, find } = fakeReq(USUARIO_ADMIN, umAdmin)
    for (const operation of ['create', 'read', 'update', 'login', 'forgotPassword']) {
      await expect(operacao(operation, { where: { id: { in: [1] } }, id: 1 }, req)).resolves.toBeUndefined()
    }
    expect(find).not.toHaveBeenCalled()
  })

  it('só olha pedidos de admin: portaria e visitante são barrados pelo access, sem saber quem é admin', async () => {
    for (const user of [USUARIO_PORTARIA, USUARIO_SEM_PAPEL, null]) {
      const { req, find, count } = fakeReq(user, umAdmin)
      await expect(operacao('delete', { where: { id: { in: [1] } } }, req)).resolves.toBeUndefined()
      expect(find).not.toHaveBeenCalled()
      expect(count).not.toHaveBeenCalled()
    }
  })
})

describe('aviso do painel ao recusar a exclusão do último admin (issue #66)', () => {
  type ArgsDoErro = Parameters<typeof explicarRecusaDoUltimoAdmin>[0]
  const respostaRest = { errors: [{ message: MENSAGEM_ULTIMO_ADMIN_APAGAR }] }
  const depoisDoErro = async (error: Error, result?: unknown): Promise<unknown> =>
    await explicarRecusaDoUltimoAdmin({ error, result, req: {}, context: {}, collection: Users } as unknown as ArgsDoErro)

  it('as duas travas recusam com o mesmo erro: 400, público e com a mensagem em português', async () => {
    const umPorVez = await apagar({ id: 1, req: fakeReq(USUARIO_ADMIN, umAdmin).req }).catch((e: unknown) => e)
    const emLote = await operacao('delete', { where: { id: { in: [1, 5] } } }, fakeReq(USUARIO_ADMIN, doisAdmins).req).catch(
      (e: unknown) => e,
    )
    for (const erro of [umPorVez, emLote]) {
      expect(erro).toBeInstanceOf(ErroUltimoAdmin)
      expect(erro).toMatchObject({ name: 'ErroUltimoAdmin', status: 400, isPublic: true, message: MENSAGEM_ULTIMO_ADMIN_APAGAR })
    }
  })

  it('a resposta da REST ganha o formato de exclusão em lote que a lista do painel lê', async () => {
    const resultado = await depoisDoErro(new ErroUltimoAdmin(), respostaRest)
    expect(resultado).toEqual({
      response: { docs: [], message: MENSAGEM_NADA_APAGADO, errors: [{ message: MENSAGEM_ULTIMO_ADMIN_APAGAR }] },
    })
  })

  it('o status continua o do erro (400): o hook não muda o status', async () => {
    const resultado = await depoisDoErro(new ErroUltimoAdmin(), respostaRest)
    expect(resultado).not.toHaveProperty('status')
  })

  it('outros erros seguem como o Payload responde', async () => {
    const outros = [new APIError(MENSAGEM_ULTIMO_ADMIN_APAGAR, 400, undefined, true), new APIError('outro', 403), new Error('falhou')]
    for (const erro of outros) {
      await expect(depoisDoErro(erro, { errors: [{ message: erro.message }] })).resolves.toBeUndefined()
    }
  })

  it('fora da REST (sem resposta formatada) não faz nada', async () => {
    await expect(depoisDoErro(new ErroUltimoAdmin(), undefined)).resolves.toBeUndefined()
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
