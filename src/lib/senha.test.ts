import { APIError } from 'payload'
import { describe, expect, it } from 'vitest'

import { LOGIN_TEMPO_DE_BLOQUEIO_MS, LOGIN_TENTATIVAS_MAXIMAS, Users } from '../collections/Users'

import { exigirSenhaMinima, MENSAGEM_SENHA_CURTA, MENSAGEM_SENHA_NAO_TEXTO, SENHA_MINIMA, validarSenha } from './senha'

type HookArgs = Parameters<typeof exigirSenhaMinima>[0]

function rodar(operation: string, data: unknown) {
  const args = {
    args: { data },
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
