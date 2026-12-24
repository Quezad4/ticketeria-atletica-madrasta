import type { Access, PayloadRequest } from 'payload'
import { afterAll, describe, expect, it, vi } from 'vitest'

import { ehAdmin } from '../access'
import { podeEntrarNaPortaria } from '../lib/portaria'
import { COLECAO_COMPRADORES, Compradores } from './Compradores'
import { COLECAO_CODIGOS_DE_ENTRADA, COLECAO_PEDIDOS_DE_CODIGO, CodigosDeEntrada, PedidosDeCodigo } from './EntradaDoComprador'

const admin = { id: 1, collection: 'users', papel: 'admin' }
const portaria = { id: 2, collection: 'users', papel: 'portaria' }
const comprador = { id: 3, collection: COLECAO_COMPRADORES, email: 'fulana@exemplo.com' }

function pode(regra: Access | undefined, user: unknown): unknown {
  if (!regra) return 'sem regra'
  return regra({ req: { user } as unknown as PayloadRequest })
}

describe('coleção de compradores (issue #62)', () => {
  it('é separada de users e não é de login: o comprador não entra no /admin nem na /portaria', () => {
    expect(Compradores.slug).not.toBe('users')
    expect(Compradores.auth).toBeFalsy()
    expect(ehAdmin({ ...comprador, papel: 'admin' })).toBe(false)
    expect(podeEntrarNaPortaria({ ...comprador, papel: 'admin' })).toBe(false)
  })

  it('guarda só o e-mail e as datas de criação e do último acesso (LGPD)', () => {
    const campos = Compradores.fields.map((campo) => ('name' in campo ? campo.name : null))
    expect(campos).toEqual(['email', 'ultimoAcesso'])
    expect(Compradores.timestamps).toBe(true)
  })

  it('o admin lê e apaga; ninguém cria nem edita pela API ou pelo painel', () => {
    const { access } = Compradores
    for (const user of [admin, portaria, comprador, null]) {
      expect(pode(access?.create, user)).toBe(false)
      expect(pode(access?.update, user)).toBe(false)
    }
    expect(pode(access?.read, admin)).toBe(true)
    expect(pode(access?.delete, admin)).toBe(true)
    for (const user of [portaria, comprador, null]) {
      expect(pode(access?.read, user)).toBe(false)
      expect(pode(access?.delete, user)).toBe(false)
    }
  })
})

describe('coleções internas dos códigos e dos pedidos (issue #62)', () => {
  it('ninguém, nem o admin, lê, cria, edita ou apaga pela API; ficam fora do painel e do GraphQL', () => {
    for (const colecao of [CodigosDeEntrada, PedidosDeCodigo]) {
      for (const operacao of ['read', 'create', 'update', 'delete'] as const) {
        for (const user of [admin, portaria, comprador, null]) {
          expect(pode(colecao.access?.[operacao], user), `${colecao.slug} ${operacao}`).toBe(false)
        }
      }
      expect(colecao.admin?.hidden).toBe(true)
      expect(colecao.graphQL).toBe(false)
    }
  })

  it('não têm campo de e-mail, código ou IP em texto', () => {
    expect(CodigosDeEntrada.fields.map((campo) => ('name' in campo ? campo.name : null))).toEqual([
      'emailHash',
      'codigoHash',
      'expiraEm',
    ])
    expect(PedidosDeCodigo.fields.map((campo) => ('name' in campo ? campo.name : null))).toEqual(['chave', 'pedidoEm'])
  })

  it('o hash do e-mail é único: só um código por e-mail', () => {
    const campo = CodigosDeEntrada.fields.find((c) => 'name' in c && c.name === 'emailHash')
    expect(campo && 'unique' in campo ? campo.unique : undefined).toBe(true)
  })

  afterAll(() => {
    vi.unstubAllEnvs()
  })

  it('as três coleções estão na config do Payload', { timeout: 60_000 }, async () => {
    // A config lê estas variáveis ao carregar; montar a config não conecta ao banco.
    vi.stubEnv('PAYLOAD_SECRET', 'segredo-so-do-teste-unitario')
    vi.stubEnv('DATABASE_URI', 'postgres://ninguem@127.0.0.1:1/nenhum')
    const config = await (await import('../payload.config')).default
    const slugs = config.collections.map((colecao) => colecao.slug)
    expect(slugs).toEqual(expect.arrayContaining([COLECAO_COMPRADORES, COLECAO_CODIGOS_DE_ENTRADA, COLECAO_PEDIDOS_DE_CODIGO]))
  })
})
