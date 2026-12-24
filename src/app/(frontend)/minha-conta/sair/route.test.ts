import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ROTA_ENTRAR, ROTA_MINHA_CONTA_SAIR_FALHOU } from '@/lib/entrar-textos'
import { CATEGORIA_FALHA_AO_SAIR } from '@/lib/registro-da-entrada'
import { NOME_DO_COOKIE_DO_COMPRADOR } from '@/lib/sessao-do-comprador'

const simulados = vi.hoisted(() => ({
  cookies: vi.fn(),
  getPayload: vi.fn(),
  encerrarSessao: vi.fn(),
  armazemDaSessao: vi.fn(),
}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: simulados.getPayload }))
vi.mock('next/headers', () => ({ cookies: simulados.cookies }))
vi.mock('@/lib/armazem-da-sessao', () => ({ armazemDaSessao: simulados.armazemDaSessao }))
vi.mock('@/lib/sessao-do-comprador', async (original) => ({
  ...(await original<typeof import('@/lib/sessao-do-comprador')>()),
  encerrarSessao: simulados.encerrarSessao,
}))

const rota = await import('./route')

let erroNoConsole: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  for (const simulado of Object.values(simulados)) simulado.mockReset()
  simulados.getPayload.mockResolvedValue({})
  simulados.armazemDaSessao.mockReturnValue({})
  simulados.cookies.mockResolvedValue({
    get: (nome: string) => (nome === NOME_DO_COOKIE_DO_COMPRADOR ? { value: 'token-da-sessao' } : undefined),
  })
  erroNoConsole = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  erroNoConsole.mockRestore()
})

function cookieApagado(resposta: Response) {
  const linha = resposta.headers.get('set-cookie') ?? ''
  expect(linha).toContain(`${NOME_DO_COOKIE_DO_COMPRADOR}=;`)
  expect(linha).toMatch(/Max-Age=0/i)
  expect(linha).toMatch(/HttpOnly/i)
}

describe('Sair da conta do comprador (issue #63)', () => {
  it('só aceita POST', () => {
    expect(Object.keys(rota).sort()).toEqual(['POST'])
  })

  it('apaga a sessão no banco e o cookie, e vai para /entrar sem cache', async () => {
    const resposta = await rota.POST()

    expect(simulados.encerrarSessao).toHaveBeenCalledTimes(1)
    expect(simulados.encerrarSessao.mock.calls[0][0]).toBe('token-da-sessao')
    expect(resposta.status).toBe(303)
    expect(resposta.headers.get('location')).toBe(ROTA_ENTRAR)
    expect(resposta.headers.get('cache-control')).toBe('no-store')
    cookieApagado(resposta)
    expect(erroNoConsole).not.toHaveBeenCalled()
  })

  it('com falha no banco: o cookie fica, volta para /minha-conta com o aviso, e o log leva só a categoria e a correlação', async () => {
    simulados.encerrarSessao.mockRejectedValue(new Error('segredo-do-banco token-da-sessao'))

    const resposta = await rota.POST()

    expect(simulados.encerrarSessao).toHaveBeenCalledTimes(1)
    expect(resposta.status).toBe(303)
    expect(resposta.headers.get('location')).toBe(ROTA_MINHA_CONTA_SAIR_FALHOU)
    expect(resposta.headers.get('location')).not.toBe(ROTA_ENTRAR)
    expect(resposta.headers.get('cache-control')).toBe('no-store')
    // Nenhum Set-Cookie: o cookie da sessão continua no navegador para tentar de novo.
    expect(resposta.headers.get('set-cookie')).toBeNull()
    expect(erroNoConsole).toHaveBeenCalledTimes(1)
    const [linha] = erroNoConsole.mock.calls[0]
    const registro = JSON.parse(linha as string)
    expect(Object.keys(registro).sort()).toEqual(['categoria', 'correlacao'])
    expect(registro.categoria).toBe(CATEGORIA_FALHA_AO_SAIR)
    expect(linha).not.toContain('token-da-sessao')
    expect(linha).not.toContain('segredo')
  })

  it('com o Payload fora do ar (falha antes da revogação), também mantém o cookie e mostra o aviso', async () => {
    simulados.getPayload.mockRejectedValue(new Error('sem conexão com o banco'))

    const resposta = await rota.POST()

    expect(simulados.encerrarSessao).not.toHaveBeenCalled()
    expect(resposta.status).toBe(303)
    expect(resposta.headers.get('location')).toBe(ROTA_MINHA_CONTA_SAIR_FALHOU)
    expect(resposta.headers.get('set-cookie')).toBeNull()
    expect(JSON.parse(erroNoConsole.mock.calls[0][0] as string).categoria).toBe(CATEGORIA_FALHA_AO_SAIR)
  })

  it('depois de uma falha, um novo Sair que consegue apagar a sessão segue o caminho de sucesso', async () => {
    simulados.encerrarSessao.mockRejectedValueOnce(new Error('falha passageira'))
    const falha = await rota.POST()
    expect(falha.headers.get('set-cookie')).toBeNull()

    const sucesso = await rota.POST()
    expect(simulados.encerrarSessao).toHaveBeenCalledTimes(2)
    expect(simulados.encerrarSessao.mock.calls[1][0]).toBe('token-da-sessao')
    expect(sucesso.headers.get('location')).toBe(ROTA_ENTRAR)
    cookieApagado(sucesso)
  })
})
