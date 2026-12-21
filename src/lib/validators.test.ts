import { describe, expect, it } from 'vitest'

import {
  isSafeHttpUrl,
  isValidPhone,
  phoneHref,
  validateOptionalHttpUrl,
  validateOptionalPhone,
  validateRequiredHttpUrl,
} from './validators'

describe('isSafeHttpUrl', () => {
  it('aceita links http e https completos', () => {
    expect(isSafeHttpUrl('https://instagram.com/atleticamadrasta')).toBe(true)
    expect(isSafeHttpUrl('http://example.com')).toBe(true)
    expect(isSafeHttpUrl('  https://example.com  ')).toBe(true)
  })

  it('recusa javascript:, data:, mailto:, caminhos e textos soltos', () => {
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeHttpUrl('JaVaScRiPt:alert(1)')).toBe(false)
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(isSafeHttpUrl('mailto:a@b.com')).toBe(false)
    expect(isSafeHttpUrl('/pagina')).toBe(false)
    expect(isSafeHttpUrl('instagram.com/madrasta')).toBe(false)
    expect(isSafeHttpUrl('')).toBe(false)
    expect(isSafeHttpUrl(null)).toBe(false)
  })
})

describe('validate de links', () => {
  it('campo opcional aceita vazio e recusa link inseguro', () => {
    expect(validateOptionalHttpUrl('')).toBe(true)
    expect(validateOptionalHttpUrl(null)).toBe(true)
    expect(validateOptionalHttpUrl(undefined)).toBe(true)
    expect(validateOptionalHttpUrl('https://youtube.com/@madrasta')).toBe(true)
    expect(validateOptionalHttpUrl('javascript:alert(1)')).toMatch(/https:\/\//)
  })

  it('campo obrigatório recusa vazio', () => {
    expect(validateRequiredHttpUrl('')).toBe('Informe o link.')
    expect(validateRequiredHttpUrl(undefined)).toBe('Informe o link.')
    expect(validateRequiredHttpUrl('https://tiktok.com/@madrasta')).toBe(true)
    expect(validateRequiredHttpUrl('ftp://example.com')).toMatch(/https:\/\//)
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
