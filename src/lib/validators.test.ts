import { describe, expect, it } from 'vitest'

import {
  isSafeHttpsUrl,
  isValidPhone,
  phoneHref,
  validateOptionalHttpsUrl,
  validateOptionalPhone,
  validateRequiredHttpsUrl,
} from './validators'

describe('isSafeHttpsUrl', () => {
  it('aceita links https completos', () => {
    expect(isSafeHttpsUrl('https://instagram.com/atleticamadrasta')).toBe(true)
    expect(isSafeHttpsUrl('HTTPS://example.com')).toBe(true)
    expect(isSafeHttpsUrl('  https://example.com  ')).toBe(true)
  })

  it('recusa http sem criptografia, como diz a mensagem do painel', () => {
    expect(isSafeHttpsUrl('http://example.com')).toBe(false)
    expect(validateOptionalHttpsUrl('http://example.com')).toBe('Informe um link completo começando com https://')
    expect(validateRequiredHttpsUrl('http://example.com')).toBe('Informe um link completo começando com https://')
  })

  it('recusa javascript:, data:, mailto:, caminhos e textos soltos', () => {
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeHttpsUrl('JaVaScRiPt:alert(1)')).toBe(false)
    expect(isSafeHttpsUrl('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(isSafeHttpsUrl('mailto:a@b.com')).toBe(false)
    expect(isSafeHttpsUrl('/pagina')).toBe(false)
    expect(isSafeHttpsUrl('instagram.com/madrasta')).toBe(false)
    expect(isSafeHttpsUrl('')).toBe(false)
    expect(isSafeHttpsUrl(null)).toBe(false)
  })
})

describe('validate de links', () => {
  it('campo opcional aceita vazio e recusa link inseguro', () => {
    expect(validateOptionalHttpsUrl('')).toBe(true)
    expect(validateOptionalHttpsUrl(null)).toBe(true)
    expect(validateOptionalHttpsUrl(undefined)).toBe(true)
    expect(validateOptionalHttpsUrl('https://youtube.com/@madrasta')).toBe(true)
    expect(validateOptionalHttpsUrl('javascript:alert(1)')).toMatch(/https:\/\//)
  })

  it('campo obrigatório recusa vazio', () => {
    expect(validateRequiredHttpsUrl('')).toBe('Informe o link.')
    expect(validateRequiredHttpsUrl(undefined)).toBe('Informe o link.')
    expect(validateRequiredHttpsUrl('https://tiktok.com/@madrasta')).toBe(true)
    expect(validateRequiredHttpsUrl('ftp://example.com')).toMatch(/https:\/\//)
  })
})

describe('telefone', () => {
  it('aceita formatos comuns de telefone e WhatsApp', () => {
    expect(isValidPhone('+55 62 99999-9999')).toBe(true)
    expect(isValidPhone('(62) 3333-4444')).toBe(true)
    expect(isValidPhone('62999999999')).toBe(true)
  })

  it('recusa texto, poucos ou muitos dígitos e + no meio', () => {
    expect(isValidPhone('ligue já')).toBe(false)
    expect(isValidPhone('1234')).toBe(false)
    expect(isValidPhone('+55 62 99999-9999 9999')).toBe(false)
    expect(isValidPhone('62+999999999')).toBe(false)
    expect(isValidPhone('javascript:alert(1)')).toBe(false)
  })

  it('validate aceita vazio e explica o formato quando inválido', () => {
    expect(validateOptionalPhone('')).toBe(true)
    expect(validateOptionalPhone(null)).toBe(true)
    expect(validateOptionalPhone('abc')).toMatch(/\+55/)
  })

  it('monta o link tel: só com dígitos', () => {
    expect(phoneHref('+55 62 99999-9999')).toBe('tel:+5562999999999')
    expect(phoneHref('(62) 3333-4444')).toBe('tel:6233334444')
  })
})
