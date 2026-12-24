import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ESTADO_INICIAL_DO_PEDIDO,
  MENSAGEM_EMAIL_INVALIDO,
  MENSAGEM_PEDIDO_FALHOU,
  mensagemDeCodigoEnviado,
  mensagemDeEspera,
} from '@/lib/entrar-textos'
import { CATEGORIA_FALHA_NO_PEDIDO } from '@/lib/registro-da-entrada'

const pedirCodigoDeEntrada = vi.fn()
const cabecalhos = new Headers()
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn(async () => ({})) }))
vi.mock('next/headers', () => ({ headers: vi.fn(async () => cabecalhos) }))
vi.mock('@/lib/armazem-de-codigos', () => ({ armazemDoPayload: vi.fn(() => ({})) }))
vi.mock('@/lib/codigo-de-entrada', async (original) => ({
  ...(await original<typeof import('@/lib/codigo-de-entrada')>()),
  pedirCodigoDeEntrada: (...args: unknown[]) => pedirCodigoDeEntrada(...args),
}))

const { pedirCodigo } = await import('./acoes')

function formulario(email: string) {
  const dados = new FormData()
  dados.set('email', email)
  return dados
}

const SENSIVEL = 'segredo-do-banco fulana@exemplo.com'

describe('pedirCodigo (issue #62)', () => {
  let erroNoConsole: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    pedirCodigoDeEntrada.mockReset()
    cabecalhos.set('x-forwarded-for', '1.1.1.1, 198.51.100.7')
    erroNoConsole = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    erroNoConsole.mockRestore()
  })

  it('passa o e-mail e o IP do proxy mais próximo', async () => {
    pedirCodigoDeEntrada.mockResolvedValue({ situacao: 'enviado' })
    await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario(' Fulana@Exemplo.com '))
    expect(pedirCodigoDeEntrada.mock.calls[0][0]).toEqual({ email: 'Fulana@Exemplo.com', ip: '198.51.100.7' })
  })

  it('pedido aceito: a mesma mensagem para qualquer e-mail, com o e-mail normalizado', async () => {
    pedirCodigoDeEntrada.mockResolvedValue({ situacao: 'enviado' })
    expect(await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario(' Fulana@Exemplo.com '))).toEqual({
      situacao: 'enviado',
      mensagem: mensagemDeCodigoEnviado('fulana@exemplo.com'),
      email: 'Fulana@Exemplo.com',
    })
  })

  it('e-mail inválido, limite e falha do envio viram mensagem em português', async () => {
    pedirCodigoDeEntrada.mockResolvedValueOnce({ situacao: 'email-invalido' })
    expect((await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario('x'))).mensagem).toBe(MENSAGEM_EMAIL_INVALIDO)
    pedirCodigoDeEntrada.mockResolvedValueOnce({ situacao: 'aguarde', esperaMs: 45_000 })
    expect((await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario('a@b.co'))).mensagem).toBe(mensagemDeEspera(45_000))
    pedirCodigoDeEntrada.mockResolvedValueOnce({ situacao: 'falhou' })
    expect((await pedirCodigo(ESTADO_INICIAL_DO_PEDIDO, formulario('a@b.co'))).mensagem).toBe(MENSAGEM_PEDIDO_FALHOU)
  })

  it('falha inesperada: mensagem genérica, e o log só com a categoria e a correlação', async () => {
    const erro = Object.assign(new Error(SENSIVEL), { cause: { query: SENSIVEL } })
    pedirCodigoDeEntrada.mockRejectedValue(erro)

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
