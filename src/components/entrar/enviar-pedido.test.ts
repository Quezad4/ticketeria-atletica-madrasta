import { describe, expect, it, vi } from 'vitest'

import {
  ESTADO_INICIAL_DA_CONFIRMACAO,
  ESTADO_INICIAL_DO_PEDIDO,
  MENSAGEM_CONFIRMACAO_FALHOU,
  MENSAGEM_PEDIDO_FALHOU,
  MENSAGEM_PEDIDO_SEM_CONEXAO,
} from '@/lib/entrar-textos'

import { comFalhaDaConfirmacaoNaTela, comFalhaDoPedidoNaTela, mensagemDaFalhaNoPedido } from './enviar-pedido'

function formulario(email: string) {
  const dados = new FormData()
  dados.set('email', email)
  return dados
}

describe('envio do pedido de código (issue #62)', () => {
  it('devolve o que a Server Action devolveu', async () => {
    const estado = { situacao: 'enviado' as const, mensagem: 'ok', email: 'a@b.com' }
    const pedir = comFalhaDoPedidoNaTela(vi.fn().mockResolvedValue(estado), () => true)
    expect(await pedir(ESTADO_INICIAL_DO_PEDIDO, formulario('a@b.com'))).toBe(estado)
  })

  it('sem internet, mostra "sem conexão" e mantém o e-mail', async () => {
    const pedir = comFalhaDoPedidoNaTela(vi.fn().mockRejectedValue(new Error('Connection closed.')), () => false)
    expect(await pedir(ESTADO_INICIAL_DO_PEDIDO, formulario('  fulana@exemplo.com '))).toEqual({
      situacao: 'erro',
      mensagem: MENSAGEM_PEDIDO_SEM_CONEXAO,
      email: 'fulana@exemplo.com',
    })
  })

  it('fetch que falha (TypeError) é falta de conexão; outra falha com internet é do servidor', () => {
    expect(mensagemDaFalhaNoPedido(new TypeError('Failed to fetch'), true)).toBe(MENSAGEM_PEDIDO_SEM_CONEXAO)
    expect(mensagemDaFalhaNoPedido(new Error('500'), true)).toBe(MENSAGEM_PEDIDO_FALHOU)
    expect(mensagemDaFalhaNoPedido(new Error('500'), false)).toBe(MENSAGEM_PEDIDO_SEM_CONEXAO)
  })
})

describe('envio do código de 6 dígitos (issue #63)', () => {
  it('devolve o que a Server Action devolveu', async () => {
    const estado = { mensagem: 'recusado', tentativa: 1 }
    const confirmar = comFalhaDaConfirmacaoNaTela(vi.fn().mockResolvedValue(estado), () => true)
    expect(await confirmar(ESTADO_INICIAL_DA_CONFIRMACAO, new FormData())).toBe(estado)
  })

  it('sem internet, mostra "sem conexão"; outra falha, a do servidor; e conta a tentativa', async () => {
    const semRede = comFalhaDaConfirmacaoNaTela(vi.fn().mockRejectedValue(new Error('Connection closed.')), () => false)
    expect(await semRede({ mensagem: null, tentativa: 2 }, new FormData())).toEqual({ mensagem: MENSAGEM_PEDIDO_SEM_CONEXAO, tentativa: 3 })
    const servidor = comFalhaDaConfirmacaoNaTela(vi.fn().mockRejectedValue(new Error('500')), () => true)
    expect(await servidor(ESTADO_INICIAL_DA_CONFIRMACAO, new FormData())).toEqual({ mensagem: MENSAGEM_CONFIRMACAO_FALHOU, tentativa: 1 })
  })

  it('o redirecionamento do Next para /minha-conta segue adiante', async () => {
    const redirecionar = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/minha-conta;307;' })
    const confirmar = comFalhaDaConfirmacaoNaTela(vi.fn().mockRejectedValue(redirecionar), () => true)
    await expect(confirmar(ESTADO_INICIAL_DA_CONFIRMACAO, new FormData())).rejects.toBe(redirecionar)
  })
})
