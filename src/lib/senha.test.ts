import { APIError } from 'payload'
import { describe, expect, it } from 'vitest'

import { LOGIN_TEMPO_DE_BLOQUEIO_MS, LOGIN_TENTATIVAS_MAXIMAS, Users } from '../collections/Users'

import {
  exigirSenhaMinima,
  MENSAGEM_SENHA_CURTA,
  MENSAGEM_SENHA_NAO_TEXTO,
  MENSAGEM_SENHA_SO_ESPACOS,
  SENHA_MINIMA,
  validarSenha,
} from './senha'

type HookArgs = Parameters<typeof exigirSenhaMinima>[0]

function rodar(operation: string, data: unknown, corpoDoPedido?: unknown) {
  const args = {
    args: { data, req: { data: corpoDoPedido } },
    collection: { slug: 'users' },
    context: {},
    operation,
  } as unknown as HookArgs
  return () => exigirSenhaMinima(args)
}

describe('validarSenha', () => {
  it('a regra é de 12 caracteres, com mensagem em português', () => {
    expect(SENHA_MINIMA).toBe(12)
    expect(MENSAGEM_SENHA_CURTA).toBe('A senha precisa ter pelo menos 12 caracteres.')
  })

  it('recusa senha com menos de 12 caracteres', () => {
    for (const senha of ['abc', '12345678901', ' '.repeat(11)]) expect(validarSenha(senha), senha).toBe(MENSAGEM_SENHA_CURTA)
  })

  it('aceita 12 caracteres ou mais', () => {
    expect(validarSenha('123456789012')).toBe(true)
    expect(validarSenha('uma frase longa como senha')).toBe(true)
  })

  it('conta caracteres, não unidades de UTF-16', () => {
    // 6 emojis ocupam 12 unidades de UTF-16, mas são 6 caracteres.
    expect(validarSenha('🔒'.repeat(6))).toBe(MENSAGEM_SENHA_CURTA)
    expect(validarSenha('🔒'.repeat(12))).toBe(true)
  })

  it('sem senha fica com o Payload (exigida na criação, mantida na edição)', () => {
    for (const senha of [undefined, null, '']) expect(validarSenha(senha)).toBe(true)
  })

  it('recusa senha só de espaços ou outros caracteres em branco, como o login do Payload', () => {
    expect(MENSAGEM_SENHA_SO_ESPACOS).toBe('A senha precisa ter pelo menos um caractere que não seja espaço.')
    for (const branco of [' ', '\t', '\n', '\u00a0', '\u3000', '\u2003', '\ufeff']) {
      const senha = branco.repeat(12)
      // A regra acompanha o login, que recusa senha vazia depois de trim().
      expect(senha.trim(), JSON.stringify(senha)).toBe('')
      expect(validarSenha(senha), JSON.stringify(senha)).toBe(MENSAGEM_SENHA_SO_ESPACOS)
    }
    expect(validarSenha(' \t\n\u00a0'.repeat(4))).toBe(MENSAGEM_SENHA_SO_ESPACOS)
    expect(validarSenha(' '.repeat(40))).toBe(MENSAGEM_SENHA_SO_ESPACOS)
  })

  it('aceita espaços no meio e nas pontas quando há outro caractere', () => {
    for (const senha of [' '.repeat(11) + 'a', 'a' + ' '.repeat(11), ' '.repeat(5) + 'a' + ' '.repeat(6), 'uma frase com espaços']) {
      expect(validarSenha(senha), JSON.stringify(senha)).toBe(true)
    }
  })

  it('recusa senha que não é texto, com mensagem própria', () => {
    expect(MENSAGEM_SENHA_NAO_TEXTO).toBe('A senha precisa ser um texto com pelo menos 12 caracteres.')
    for (const senha of [123456789012, 123, 1.5, 0, true, false, {}, ['123456789012'], { senha: '123456789012' }]) {
      expect(validarSenha(senha), JSON.stringify(senha)).toBe(MENSAGEM_SENHA_NAO_TEXTO)
    }
  })
})

describe('exigirSenhaMinima', () => {
  it('recusa senha curta na criação, na edição e na redefinição, no campo da senha', () => {
    for (const operation of ['create', 'update', 'resetPassword']) {
      const rodarOperacao = rodar(operation, { password: 'curta' })
      expect(rodarOperacao, operation).toThrow(APIError)
      expect(rodarOperacao).toThrow(expect.objectContaining({
        message: MENSAGEM_SENHA_CURTA,
        status: 400,
        data: { collection: 'users', errors: [{ message: MENSAGEM_SENHA_CURTA, path: 'password' }] },
      }))
    }
  })

  it('recusa senha que não é texto na criação, na edição e na redefinição, com 400', () => {
    for (const operation of ['create', 'update', 'resetPassword']) {
      for (const password of [123456789012, true, { a: 1 }]) {
        expect(rodar(operation, { password }), `${operation} ${JSON.stringify(password)}`).toThrow(
          expect.objectContaining({
            message: MENSAGEM_SENHA_NAO_TEXTO,
            status: 400,
            data: { collection: 'users', errors: [{ message: MENSAGEM_SENHA_NAO_TEXTO, path: 'password' }] },
          }),
        )
      }
    }
  })

  it('recusa senha só de espaços na criação, na edição e na redefinição, no campo da senha', () => {
    for (const operation of ['create', 'update', 'resetPassword']) {
      expect(rodar(operation, { password: ' '.repeat(12) }), operation).toThrow(
        expect.objectContaining({
          message: MENSAGEM_SENHA_SO_ESPACOS,
          status: 400,
          data: { collection: 'users', errors: [{ message: MENSAGEM_SENHA_SO_ESPACOS, path: 'password' }] },
        }),
      )
    }
  })

  it('na redefinição pela REST, usa a senha original quando o Payload a trocou por vazio', () => {
    // O endpoint de reset-password troca a senha que não é texto por '' antes do hook.
    for (const password of [123456789012, true, { a: 1 }, ['senha-de-12!']]) {
      expect(rodar('resetPassword', { password: '', token: 't' }, { password, token: 't' }), JSON.stringify(password)).toThrow(
        expect.objectContaining({ message: MENSAGEM_SENHA_NAO_TEXTO, status: 400 }),
      )
    }
  })

  it('na redefinição, senha ausente, nula ou vazia continua com o Payload', () => {
    for (const corpo of [{ token: 't' }, { password: null, token: 't' }, { password: '', token: 't' }, undefined, 'texto']) {
      expect(rodar('resetPassword', { password: '', token: 't' }, corpo)(), JSON.stringify(corpo)).toBeUndefined()
    }
  })

  it('o corpo do pedido só conta na redefinição e quando a senha chegou vazia', () => {
    // Na criação e na edição, o valor recebido já é o original.
    expect(rodar('update', { password: '' }, { password: 123 })()).toBeUndefined()
    // Senha válida na operação não é trocada pelo corpo de outro pedido (ex.: Local API dentro de uma rota).
    expect(rodar('resetPassword', { password: 'senha-de-12!' }, { password: 123 })()).toBeUndefined()
  })

  it('deixa passar senha de 12+ e edição sem troca de senha', () => {
    expect(rodar('create', { email: 'a@example.com', password: 'senha-de-12!' })()).toBeUndefined()
    expect(rodar('update', { email: 'novo@example.com' })()).toBeUndefined()
    expect(rodar('update', undefined)()).toBeUndefined()
  })

  it('não mexe no login nem em leitura: quem já tem senha curta continua entrando', () => {
    for (const operation of ['login', 'read', 'delete', 'forgotPassword', 'unlock']) {
      expect(rodar(operation, { email: 'a@example.com', password: 'curta' })(), operation).toBeUndefined()
    }
  })
})

describe('coleção users', () => {
  it('confere a senha mínima antes de qualquer operação', () => {
    expect(Users.hooks?.beforeOperation).toContain(exigirSenhaMinima)
  })

  it('bloqueia o login por 10 minutos depois de 5 senhas erradas', () => {
    expect(LOGIN_TENTATIVAS_MAXIMAS).toBe(5)
    expect(LOGIN_TEMPO_DE_BLOQUEIO_MS).toBe(600_000)
    expect(Users.auth).toMatchObject({ maxLoginAttempts: 5, lockTime: 600_000 })
  })
})
