import type { Access, SanitizedConfig } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { ACESSO_DAS_TRAVAS, COLECAO_TRAVAS, restringirTravasAAdmin } from './travas'
import { admin, portaria, semPapel, visitante } from './usuarios-de-teste'

type AccessArgs = Parameters<Access>[0]

const OPERACOES = ['create', 'read', 'update', 'delete'] as const

const recusados: [string, AccessArgs][] = [
  ['portaria', portaria],
  ['usuário sem papel', semPapel],
  ['visitante', visitante],
]

describe('travas de edição na config do Payload (payload-locked-documents)', () => {
  let config: SanitizedConfig

  beforeAll(async () => {
    // A config lê estas variáveis ao carregar; montar a config não conecta ao banco.
    vi.stubEnv('PAYLOAD_SECRET', 'segredo-so-do-teste-unitario')
    vi.stubEnv('DATABASE_URI', 'postgres://ninguem@127.0.0.1:1/nenhum')
    config = await (await import('../payload.config')).default
    // Carregar a config inteira (todas as coleções e o Payload) leva alguns
    // segundos, mais com a suíte toda rodando em paralelo.
  }, 60_000)

  afterAll(() => {
    vi.unstubAllEnvs()
  })

  const regra = (operacao: (typeof OPERACOES)[number]) => {
    const travas = config.collections.find((collection) => collection.slug === COLECAO_TRAVAS)
    if (!travas) throw new Error(`${COLECAO_TRAVAS} não está na config`)
    return travas.access[operacao] as Access
  }

  it.each(OPERACOES)('%s: só admin, na config efetiva', async (operacao) => {
    expect(regra(operacao)).toBe(ACESSO_DAS_TRAVAS[operacao])
    expect(await regra(operacao)(admin)).toBe(true)
    for (const [quem, args] of recusados) expect(await regra(operacao)(args), quem).toBe(false)
  })
})

describe('restringirTravasAAdmin', () => {
  const configCom = (...collections: { slug: string; access: Record<string, unknown> }[]) =>
    ({ collections }) as unknown as SanitizedConfig

  it('troca só as quatro operações das travas e mantém as outras regras e coleções', () => {
    const outra = () => true
    const config = restringirTravasAAdmin(
      configCom({ slug: 'modalidades', access: { read: outra } }, { slug: COLECAO_TRAVAS, access: { read: outra, unlock: outra } }),
    )
    const [modalidades, travas] = config.collections
    expect(modalidades.access.read).toBe(outra)
    expect(travas.access).toEqual({ ...ACESSO_DAS_TRAVAS, unlock: outra })
  })

  it('falha se a coleção de travas não estiver na config, em vez de deixar a regra padrão', () => {
    expect(() => restringirTravasAAdmin(configCom({ slug: 'modalidades', access: {} }))).toThrow(COLECAO_TRAVAS)
  })
})
