import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ESTADO_INICIAL_DA_CONFIRMACAO,
  ESTADO_INICIAL_DO_PEDIDO,
  MENSAGEM_CODIGO_INCOMPLETO,
  MENSAGEM_CODIGO_RECUSADO,
  MENSAGEM_CONFIRMACAO_FALHOU,
  MENSAGEM_EMAIL_INVALIDO,
  MENSAGEM_ENTRADA_INDISPONIVEL,
  MENSAGEM_PEDIDO_FALHOU,
  mensagemDeCodigoEnviado,
  mensagemDeEspera,
  ROTA_MINHA_CONTA,
} from '@/lib/entrar-textos'
import {
  CATEGORIA_ENTRADA_INDISPONIVEL,
  CATEGORIA_FALHA_NA_CONFIRMACAO,
  CATEGORIA_FALHA_NO_PEDIDO,
} from '@/lib/registro-da-entrada'
import { NOME_DO_COOKIE_DO_COMPRADOR } from '@/lib/sessao-do-comprador'

const cabecalhos = new Headers()
const simulados = vi.hoisted(() => ({
  pedirCodigoDeEntrada: vi.fn(),
  getPayload: vi.fn(),
  headers: vi.fn(),
  armazemDoPayload: vi.fn(),
  enviarEmail: vi.fn(),
  confirmarCodigoDeEntrada: vi.fn(),
  armazemDaSessao: vi.fn(),
  cookies: vi.fn(),
  gravarCookie: vi.fn(),
  redirect: vi.fn(),
}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: simulados.getPayload }))
vi.mock('next/headers', () => ({ headers: simulados.headers, cookies: simulados.cookies }))
vi.mock('next/navigation', () => ({ redirect: simulados.redirect }))
vi.mock('@/lib/armazem-da-sessao', () => ({ armazemDaSessao: simulados.armazemDaSessao }))
vi.mock('@/lib/sessao-do-comprador', async (original) => ({
  ...(await original<typeof import('@/lib/sessao-do-comprador')>()),
  confirmarCodigoDeEntrada: simulados.confirmarCodigoDeEntrada,
}))
vi.mock('@/lib/armazem-de-codigos', () => ({ armazemDoPayload: simulados.armazemDoPayload }))
vi.mock('@/lib/email', () => ({ enviarEmail: simulados.enviarEmail }))
vi.mock('@/lib/codigo-de-entrada', async (original) => ({
  ...(await original<typeof import('@/lib/codigo-de-entrada')>()),
  pedirCodigoDeEntrada: simulados.pedirCodigoDeEntrada,
}))

const { confirmarCodigo, pedirCodigo } = await import('./acoes')

function formulario(email: string) {
  const dados = new FormData()
  dados.set('email', email)
  return dados
}

const SENSIVEL = 'segredo-do-banco fulana@exemplo.com'

let erroNoConsole: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  for (const simulado of Object.values(simulados)) simulado.mockReset()
  simulados.getPayload.mockResolvedValue({})
  simulados.headers.mockResolvedValue(cabecalhos)
  simulados.armazemDoPayload.mockReturnValue({})
  simulados.armazemDaSessao.mockReturnValue({})
  simulados.cookies.mockResolvedValue({ set: simulados.gravarCookie })
  // Como o redirect do Next, interrompe a ação.
  simulados.redirect.mockImplementation((rota: string) => {
    throw new Error(`redirect:${rota}`)
  })
  cabecalhos.set('x-forwarded-for', '1.1.1.1, 198.51.100.7')
  erroNoConsole = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  erroNoConsole.mockRestore()
  vi.unstubAllEnvs()
})

describe('pedirCodigo (issue #62)', () => {
  it('passa o e-mail e o IP do proxy mais próximo', async () => {
    simulados.pedirCodigoDeEntrada.mockResolvedValue({ situacao: 'enviado' })
    await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario(' Fulana@Exemplo.com '))
    expect(simulados.pedirCodigoDeEntrada.mock.calls[0][0]).toEqual({ email: 'Fulana@Exemplo.com', ip: '198.51.100.7' })
  })

  it('pedido aceito: a mesma mensagem para qualquer e-mail, com o e-mail normalizado', async () => {
    simulados.pedirCodigoDeEntrada.mockResolvedValue({ situacao: 'enviado' })
    expect(await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario(' Fulana@Exemplo.com '))).toEqual({
      situacao: 'enviado',
      mensagem: mensagemDeCodigoEnviado('fulana@exemplo.com'),
      email: 'Fulana@Exemplo.com',
    })
  })

  it('e-mail inválido, limite e falha do envio viram mensagem em português', async () => {
    simulados.pedirCodigoDeEntrada.mockResolvedValueOnce({ situacao: 'email-invalido' })
    expect((await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario('x'))).mensagem).toBe(MENSAGEM_EMAIL_INVALIDO)
    simulados.pedirCodigoDeEntrada.mockResolvedValueOnce({ situacao: 'aguarde', esperaMs: 45_000 })
    expect((await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario('a@b.co'))).mensagem).toBe(mensagemDeEspera(45_000))
    simulados.pedirCodigoDeEntrada.mockResolvedValueOnce({ situacao: 'falhou' })
    expect((await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario('a@b.co'))).mensagem).toBe(MENSAGEM_PEDIDO_FALHOU)
  })

  it('falha inesperada: mensagem genérica, e o log só com a categoria e a correlação', async () => {
    const erro = Object.assign(new Error(SENSIVEL), { cause: { query: SENSIVEL } })
    simulados.pedirCodigoDeEntrada.mockRejectedValue(erro)

    const estado = await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario('fulana@exemplo.com'))

    expect(estado).toEqual({ situacao: 'erro', mensagem: MENSAGEM_PEDIDO_FALHOU, email: 'fulana@exemplo.com' })
    expect(erroNoConsole).toHaveBeenCalledTimes(1)
    const [linha] = erroNoConsole.mock.calls[0]
    const registro = JSON.parse(linha as string)
    expect(Object.keys(registro).sort()).toEqual(['categoria', 'correlacao'])
    expect(registro.categoria).toBe(CATEGORIA_FALHA_NO_PEDIDO)
    expect(linha).not.toContain('fulana')
    expect(linha).not.toContain('segredo')
  })
})

describe('pedirCodigo no build de produção (proxy confiável)', () => {
  it('sem ENTRAR_PROXY_CONFIAVEL: não gera código, não envia e-mail e não toca no banco', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ENTRAR_PROXY_CONFIAVEL', '')

    const estado = await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario('fulana@exemplo.com'))

    expect(estado).toEqual({ situacao: 'erro', mensagem: MENSAGEM_ENTRADA_INDISPONIVEL, email: 'fulana@exemplo.com' })
    // Nem o fluxo do código (que gera, grava e envia), nem o banco, nem o
    // envio de e-mail, nem a leitura do IP.
    expect(simulados.pedirCodigoDeEntrada).not.toHaveBeenCalled()
    expect(simulados.getPayload).not.toHaveBeenCalled()
    expect(simulados.armazemDoPayload).not.toHaveBeenCalled()
    expect(simulados.enviarEmail).not.toHaveBeenCalled()
    expect(simulados.headers).not.toHaveBeenCalled()
    // O log leva só a categoria: sem e-mail nem IP.
    expect(erroNoConsole).toHaveBeenCalledTimes(1)
    const [linha] = erroNoConsole.mock.calls[0]
    expect(JSON.parse(linha as string)).toEqual({ categoria: CATEGORIA_ENTRADA_INDISPONIVEL })
    expect(linha).not.toContain('fulana')
    expect(linha).not.toContain('198.51')
  })

  it('com um valor diferente de 1, continua desligada', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ENTRAR_PROXY_CONFIAVEL', 'true')
    const estado = await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario('fulana@exemplo.com'))
    expect(estado.mensagem).toBe(MENSAGEM_ENTRADA_INDISPONIVEL)
    expect(simulados.getPayload).not.toHaveBeenCalled()
  })

  it('com ENTRAR_PROXY_CONFIAVEL=1, segue o fluxo normal', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ENTRAR_PROXY_CONFIAVEL', '1')
    simulados.pedirCodigoDeEntrada.mockResolvedValue({ situacao: 'enviado' })

    const estado = await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario('fulana@exemplo.com'))

    expect(estado.situacao).toBe('enviado')
    expect(simulados.pedirCodigoDeEntrada.mock.calls[0][0]).toEqual({ email: 'fulana@exemplo.com', ip: '198.51.100.7' })
    expect(erroNoConsole).not.toHaveBeenCalled()
  })
})

function codigoDigitado(email: string, codigo: string) {
  const dados = new FormData()
  dados.set('email', email)
  dados.set('codigo', codigo)
  return dados
}

describe('confirmarCodigo (issue #63)', () => {
  it('passa o e-mail e o código digitados ao fluxo da sessão', async () => {
    simulados.confirmarCodigoDeEntrada.mockResolvedValue({ situacao: 'recusado' })
    await confirmarCodigo(ESTADO_INICIAL_DA_CONFIRMACAO, codigoDigitado('fulana@exemplo.com', '123456'))
    expect(simulados.confirmarCodigoDeEntrada.mock.calls[0][0]).toEqual({ email: 'fulana@exemplo.com', codigo: '123456' })
  })

  it('código certo: grava o cookie da sessão por 30 dias e leva para /minha-conta', async () => {
    const expiraEm = new Date('2027-01-23T12:00:00.000Z')
    simulados.confirmarCodigoDeEntrada.mockResolvedValue({ situacao: 'entrou', token: 'token-da-sessao', expiraEm })

    await expect(confirmarCodigo(ESTADO_INICIAL_DA_CONFIRMACAO, codigoDigitado('fulana@exemplo.com', '123456'))).rejects.toThrow(
      `redirect:${ROTA_MINHA_CONTA}`,
    )

    expect(simulados.gravarCookie).toHaveBeenCalledTimes(1)
    const [nome, valor, opcoes] = simulados.gravarCookie.mock.calls[0]
    expect(nome).toBe(NOME_DO_COOKIE_DO_COMPRADOR)
    expect(valor).toBe('token-da-sessao')
    expect(opcoes).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/', expires: expiraEm })
  })

  it('recusado e incompleto: a mensagem certa, a tentativa contada, e nenhum cookie', async () => {
    simulados.confirmarCodigoDeEntrada.mockResolvedValueOnce({ situacao: 'recusado' })
    const primeira = await confirmarCodigo(ESTADO_INICIAL_DA_CONFIRMACAO, codigoDigitado('a@b.co', '000000'))
    expect(primeira).toEqual({ mensagem: MENSAGEM_CODIGO_RECUSADO, tentativa: 1 })

    simulados.confirmarCodigoDeEntrada.mockResolvedValueOnce({ situacao: 'incompleto' })
    expect(await confirmarCodigo(primeira, codigoDigitado('a@b.co', '12'))).toEqual({
      mensagem: MENSAGEM_CODIGO_INCOMPLETO,
      tentativa: 2,
    })
    expect(simulados.gravarCookie).not.toHaveBeenCalled()
    expect(simulados.redirect).not.toHaveBeenCalled()
  })

  it('falha inesperada: mensagem genérica, e o log só com a categoria e a correlação', async () => {
    simulados.confirmarCodigoDeEntrada.mockRejectedValue(new Error(SENSIVEL))

    const estado = await confirmarCodigo(ESTADO_INICIAL_DA_CONFIRMACAO, codigoDigitado('fulana@exemplo.com', '123456'))

    expect(estado).toEqual({ mensagem: MENSAGEM_CONFIRMACAO_FALHOU, tentativa: 1 })
    expect(simulados.gravarCookie).not.toHaveBeenCalled()
    const [linha] = erroNoConsole.mock.calls[0]
    const registro = JSON.parse(linha as string)
    expect(Object.keys(registro).sort()).toEqual(['categoria', 'correlacao'])
    expect(registro.categoria).toBe(CATEGORIA_FALHA_NA_CONFIRMACAO)
    expect(linha).not.toContain('fulana')
    expect(linha).not.toContain('123456')
    expect(linha).not.toContain('segredo')
  })

  it('no build de produção sem ENTRAR_PROXY_CONFIAVEL, não abre o banco', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ENTRAR_PROXY_CONFIAVEL', '')
    const estado = await confirmarCodigo(ESTADO_INICIAL_DA_CONFIRMACAO, codigoDigitado('fulana@exemplo.com', '123456'))
    expect(estado).toEqual({ mensagem: MENSAGEM_ENTRADA_INDISPONIVEL, tentativa: 1 })
    expect(simulados.getPayload).not.toHaveBeenCalled()
    expect(simulados.confirmarCodigoDeEntrada).not.toHaveBeenCalled()
  })
})
