import { describe, expect, it } from 'vitest'

import {
  cookieDeSessaoSeguro,
  DEFAULT_PORT,
  DEV_HOSTNAME,
  E2E_HOSTNAME,
  requireEnv,
  resolveBaseUrl,
  resolvePort,
} from './env'

describe('requireEnv', () => {
  it('devolve o valor sem espaços nas pontas', () => {
    expect(requireEnv('PAYLOAD_SECRET', { PAYLOAD_SECRET: '  abc  ' })).toBe('abc')
  })

  it('falha quando a variável não existe', () => {
    expect(() => requireEnv('DATABASE_URI', {})).toThrow(/DATABASE_URI/)
  })

  it('falha quando a variável está vazia ou só com espaços', () => {
    expect(() => requireEnv('PAYLOAD_SECRET', { PAYLOAD_SECRET: '' })).toThrow(/PAYLOAD_SECRET/)
    expect(() => requireEnv('PAYLOAD_SECRET', { PAYLOAD_SECRET: '   ' })).toThrow(/PAYLOAD_SECRET/)
  })
})

describe('resolvePort', () => {
  it('usa a porta padrão quando PORT não está definida', () => {
    expect(resolvePort(undefined)).toBe(DEFAULT_PORT)
    expect(resolvePort('')).toBe(DEFAULT_PORT)
  })

  it('aceita a porta de cada papel', () => {
    expect(resolvePort('3000')).toBe(3000)
    expect(resolvePort('3001')).toBe(3001)
    expect(resolvePort(' 3003 ')).toBe(3003)
  })

  it.each(['abc', '30.5', '-1', '0', '65536', '3000abc'])('recusa PORT inválida "%s"', (value) => {
    expect(() => resolvePort(value)).toThrow(/PORT inválida/)
  })
})

describe('resolveBaseUrl', () => {
  it('monta a URL a partir da PORT quando E2E_BASE_URL não existe', () => {
    expect(resolveBaseUrl({ PORT: '3001' })).toBe('http://localhost:3001')
  })

  it('usa localhost:3000 quando nada está definido', () => {
    expect(resolveBaseUrl({})).toBe('http://localhost:3000')
  })

  it('o servidor escuta só na própria máquina, e os testes o acessam por localhost', () => {
    expect(DEV_HOSTNAME).toBe('127.0.0.1')
    expect(E2E_HOSTNAME).toBe('localhost')
    expect(new URL(resolveBaseUrl({ PORT: '3002' })).hostname).toBe(E2E_HOSTNAME)
  })

  it('prioriza E2E_BASE_URL e remove a barra final', () => {
    expect(resolveBaseUrl({ PORT: '3000', E2E_BASE_URL: 'http://127.0.0.1:3002/' })).toBe(
      'http://127.0.0.1:3002',
    )
  })

  it('recusa E2E_BASE_URL que não é URL http(s)', () => {
    expect(() => resolveBaseUrl({ E2E_BASE_URL: 'localhost:3000' })).toThrow(/E2E_BASE_URL/)
    expect(() => resolveBaseUrl({ E2E_BASE_URL: 'ftp://localhost' })).toThrow(/http ou https/)
  })
})

describe('cookieDeSessaoSeguro', () => {
  it('liga o Secure no build de produção', () => {
    expect(cookieDeSessaoSeguro({ NODE_ENV: 'production' })).toBe(true)
  })

  it('fica desligado só no next dev e no Vitest, que rodam por http na máquina', () => {
    expect(cookieDeSessaoSeguro({ NODE_ENV: 'development' })).toBe(false)
    expect(cookieDeSessaoSeguro({ NODE_ENV: 'test' })).toBe(false)
    expect(cookieDeSessaoSeguro({})).toBe(false)
  })
})
