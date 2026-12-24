import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ESTADO_INICIAL_DO_PEDIDO,
  MENSAGEM_EMAIL_INVALIDO,
  MENSAGEM_ENTRADA_INDISPONIVEL,
  MENSAGEM_PEDIDO_FALHOU,
  mensagemDeCodigoEnviado,
  mensagemDeEspera,
} from '@/lib/entrar-textos'
import { CATEGORIA_ENTRADA_INDISPONIVEL, CATEGORIA_FALHA_NO_PEDIDO } from '@/lib/registro-da-entrada'

const cabecalhos = new Headers()
const simulados = vi.hoisted(() => ({
  pedirCodigoDeEntrada: vi.fn(),
  getPayload: vi.fn(),
  headers: vi.fn(),
  armazemDoPayload: vi.fn(),
  enviarEmail: vi.fn(),
}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: simulados.getPayload }))
vi.mock('next/headers', () => ({ headers: simulados.headers }))
vi.mock('@/lib/armazem-de-codigos', () => ({ armazemDoPayload: simulados.armazemDoPayload }))
vi.mock('@/lib/email', () => ({ enviarEmail: simulados.enviarEmail }))
vi.mock('@/lib/codigo-de-entrada', async (original) => ({
  ...(await original<typeof import('@/lib/codigo-de-entrada')>()),
  pedirCodigoDeEntrada: simulados.pedirCodigoDeEntrada,
}))

const { pedirCodigo } = await import('./acoes')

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
