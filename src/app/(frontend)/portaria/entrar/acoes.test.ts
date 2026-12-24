import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CATEGORIA_FALHA_NO_LOGIN,
  ESTADO_INICIAL_DO_LOGIN,
  MENSAGEM_LOGIN_FALHOU,
  MENSAGEM_LOGIN_RECUSADO,
} from '@/lib/portaria'

const login = vi.fn()
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('@payloadcms/next/auth', () => ({ login: (...args: unknown[]) => login(...args) }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))

const { entrarNaPortaria } = await import('./acoes')

function formulario(email: string, password: string) {
  const dados = new FormData()
  dados.set('email', email)
  dados.set('password', password)
  return dados
}

// Dados que um erro inesperado pode carregar (requisição, parâmetros do banco).
const SENSIVEL = 'segredo-do-banco portaria@example.com senha-digitada'

describe('entrarNaPortaria: log de falha inesperada (PR #70)', () => {
  let erroNoConsole: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    login.mockReset()
    erroNoConsole = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    erroNoConsole.mockRestore()
  })

  it('não manda o erro para o log, só a categoria e a correlação', async () => {
    const erro = Object.assign(new Error(SENSIVEL), { data: { params: [SENSIVEL] }, cause: { query: SENSIVEL } })
    login.mockRejectedValue(erro)

    const estado = await entrarNaPortaria(ESTADO_INICIAL_DO_LOGIN, formulario('portaria@example.com', 'senha-digitada'))

    expect(estado).toEqual({ erro: MENSAGEM_LOGIN_FALHOU, email: 'portaria@example.com' })
    expect(erroNoConsole).toHaveBeenCalledTimes(1)
    const argumentos = erroNoConsole.mock.calls[0]
    expect(argumentos).toHaveLength(1)
    expect(argumentos).not.toContain(erro)
    const registro = JSON.parse(argumentos[0] as string)
    expect(Object.keys(registro).sort()).toEqual(['categoria', 'correlacao'])
    expect(registro.categoria).toBe(CATEGORIA_FALHA_NO_LOGIN)
    expect(argumentos[0]).not.toContain('segredo-do-banco')
    expect(argumentos[0]).not.toContain('senha-digitada')
    expect(argumentos[0]).not.toContain('portaria@example.com')
  })

  it('recusa do login (senha errada) não vai para o log', async () => {
    login.mockRejectedValue(Object.assign(new Error('x'), { name: 'AuthenticationError' }))

    const estado = await entrarNaPortaria(ESTADO_INICIAL_DO_LOGIN, formulario('portaria@example.com', 'errada'))

    expect(estado).toEqual({ erro: MENSAGEM_LOGIN_RECUSADO, email: 'portaria@example.com' })
    expect(erroNoConsole).not.toHaveBeenCalled()
  })
})
