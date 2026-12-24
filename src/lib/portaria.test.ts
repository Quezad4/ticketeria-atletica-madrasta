import { describe, expect, it, vi } from 'vitest'

import { LOGIN_TEMPO_DE_BLOQUEIO_MS, LOGIN_TENTATIVAS_MAXIMAS } from '@/collections/Users'

import {
  CATEGORIA_FALHA_NO_LOGIN,
  lerCredenciais,
  MENSAGEM_LOGIN_FALHOU,
  MENSAGEM_LOGIN_RECUSADO,
  mensagemDoErroDeLogin,
  podeEntrarNaPortaria,
  registrarFalhaNoLogin,
  ROTA_PORTARIA,
  ROTA_PORTARIA_ENTRAR,
  ROTA_PORTARIA_SAIR,
} from './portaria'

describe('quem entra na portaria (issue #60)', () => {
  it('usuário da coleção users com papel portaria ou admin entra', () => {
    expect(podeEntrarNaPortaria({ collection: 'users', papel: 'portaria' })).toBe(true)
    expect(podeEntrarNaPortaria({ collection: 'users', papel: 'admin' })).toBe(true)
  })

  it('visitante, comprador de outra coleção e papel ausente ou desconhecido não entram', () => {
    for (const user of [
      null,
      undefined,
      'portaria',
      {},
      { papel: 'portaria' },
      { collection: 'users' },
      { collection: 'users', papel: 'comprador' },
      { collection: 'users', papel: 'PORTARIA' },
      { collection: 'users', papel: ['portaria'] },
      { collection: 'compradores', papel: 'portaria' },
      { collection: 'compradores', papel: 'admin' },
    ]) {
      expect(podeEntrarNaPortaria(user), JSON.stringify(user)).toBe(false)
    }
  })
})

describe('mensagens do login da portaria', () => {
  it('toda recusa do Payload dá a mesma mensagem, sem dizer se o e-mail existe', () => {
    // AuthenticationError: e-mail que não existe ou senha errada.
    // LockedAuth: usuário bloqueado (só acontece com e-mail cadastrado).
    for (const name of ['AuthenticationError', 'LockedAuth', 'ValidationError', 'UnverifiedEmail']) {
      expect(mensagemDoErroDeLogin(Object.assign(new Error('x'), { name })), name).toBe(MENSAGEM_LOGIN_RECUSADO)
    }
  })

  it('outro erro é falha do servidor, com outra mensagem', () => {
    for (const erro of [new Error('banco fora do ar'), null, undefined, 'erro', { name: 42 }]) {
      expect(mensagemDoErroDeLogin(erro)).toBe(MENSAGEM_LOGIN_FALHOU)
    }
  })

  it('a mensagem de recusa avisa do bloqueio com os números da coleção users', () => {
    expect(MENSAGEM_LOGIN_RECUSADO).toContain(`${LOGIN_TENTATIVAS_MAXIMAS} tentativas`)
    expect(MENSAGEM_LOGIN_RECUSADO).toContain(`${LOGIN_TEMPO_DE_BLOQUEIO_MS / 60_000} minutos`)
    expect(MENSAGEM_LOGIN_RECUSADO).not.toMatch(/incorrect|locked|not found|não existe|não cadastrado/i)
  })
})

describe('lerCredenciais', () => {
  const dados = (campos: Record<string, string | Blob>) => {
    const form = new FormData()
    for (const [nome, valor] of Object.entries(campos)) form.append(nome, valor)
    return form
  }

  it('tira espaços das pontas do e-mail e mantém a senha como veio', () => {
    expect(lerCredenciais(dados({ email: '  a@b.com ', password: ' senha com espaço ' }))).toEqual({
      email: 'a@b.com',
      password: ' senha com espaço ',
    })
  })

  it('campo ausente ou arquivo vira vazio', () => {
    expect(lerCredenciais(dados({}))).toEqual({ email: '', password: '' })
    expect(lerCredenciais(dados({ email: new Blob(['a@b.com']), password: new Blob(['x']) }))).toEqual({
      email: '',
      password: '',
    })
  })
})

describe('rotas da portaria', () => {
  it('ficam sob /portaria', () => {
    expect([ROTA_PORTARIA, ROTA_PORTARIA_ENTRAR, ROTA_PORTARIA_SAIR]).toEqual([
      '/portaria',
      '/portaria/entrar',
      '/portaria/sair',
    ])
  })
})

describe('registrarFalhaNoLogin', () => {
  it('registra só a categoria fixa e o identificador de correlação', () => {
    const registrar = vi.fn()
    expect(registrarFalhaNoLogin(registrar, () => 'id-1')).toBe('id-1')
    expect(registrar).toHaveBeenCalledTimes(1)
    expect(JSON.parse(registrar.mock.calls[0][0])).toEqual({ categoria: CATEGORIA_FALHA_NO_LOGIN, correlacao: 'id-1' })
  })

  it('usa um identificador novo a cada falha', () => {
    const registrar = vi.fn()
    const primeiro = registrarFalhaNoLogin(registrar)
    const segundo = registrarFalhaNoLogin(registrar)
    expect(primeiro).toMatch(/^[0-9a-f-]{36}$/)
    expect(segundo).not.toBe(primeiro)
  })
})
