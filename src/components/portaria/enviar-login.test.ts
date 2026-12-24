import { redirect } from 'next/navigation'
import { describe, expect, it, vi } from 'vitest'

import { ESTADO_INICIAL_DO_LOGIN, MENSAGEM_LOGIN_FALHOU, MENSAGEM_SEM_CONEXAO } from '@/lib/portaria-textos'

import { comFalhaNoEnvioNaTela, mensagemDaFalhaNoEnvio } from './enviar-login'

function formulario(email: string, password: string) {
  const dados = new FormData()
  dados.set('email', email)
  dados.set('password', password)
  return dados
}

const online = () => true
const offline = () => false

describe('envio do login da portaria (PR #70)', () => {
  it('devolve o que a Server Action devolveu', async () => {
    const estado = { erro: 'recusado', email: 'a@b.com' }
    const entrar = comFalhaNoEnvioNaTela(vi.fn().mockResolvedValue(estado), online)
    expect(await entrar(ESTADO_INICIAL_DO_LOGIN, formulario('a@b.com', 'x'))).toBe(estado)
  })

  it('sem internet, mostra "sem conexão" e mantém o e-mail, sem a senha', async () => {
    const entrar = comFalhaNoEnvioNaTela(vi.fn().mockRejectedValue(new Error('Connection closed.')), offline)
    expect(await entrar(ESTADO_INICIAL_DO_LOGIN, formulario('  portaria@example.com ', 'senha-digitada'))).toEqual({
      erro: MENSAGEM_SEM_CONEXAO,
      email: 'portaria@example.com',
    })
  })

  it('fetch que falha no navegador (TypeError) também é falta de conexão', async () => {
    const entrar = comFalhaNoEnvioNaTela(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')), online)
    expect(await entrar(ESTADO_INICIAL_DO_LOGIN, formulario('a@b.com', 'x'))).toEqual({
      erro: MENSAGEM_SEM_CONEXAO,
      email: 'a@b.com',
    })
  })

  it('outra falha no envio, com internet, é falha do servidor', () => {
    expect(mensagemDaFalhaNoEnvio(new Error('500'), true)).toBe(MENSAGEM_LOGIN_FALHOU)
    expect(mensagemDaFalhaNoEnvio(new Error('500'), false)).toBe(MENSAGEM_SEM_CONEXAO)
    expect(mensagemDaFalhaNoEnvio(new TypeError('Failed to fetch'), true)).toBe(MENSAGEM_SEM_CONEXAO)
  })

  it('o redirecionamento depois do login segue para o Next', async () => {
    let erroDoRedirect: unknown
    try {
      redirect('/portaria')
    } catch (erro) {
      erroDoRedirect = erro
    }
    const entrar = comFalhaNoEnvioNaTela(vi.fn().mockRejectedValue(erroDoRedirect), offline)
    await expect(entrar(ESTADO_INICIAL_DO_LOGIN, formulario('a@b.com', 'x'))).rejects.toBe(erroDoRedirect)
  })
})
