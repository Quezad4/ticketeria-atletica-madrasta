// Validações de campos do conteúdo do site. Funções puras, usadas tanto no
// `validate` dos campos do Payload quanto na hora de montar as páginas.

/**
 * Aceita só endereços https:// completos: nunca vira `javascript:` num link e
 * não manda o visitante para página sem criptografia. A mensagem do painel
 * (validateOptionalHttpsUrl) diz a mesma regra.
 */
export function isSafeHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim() === '') return false
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && url.hostname !== ''
  } catch {
    return false
  }
}

/** `validate` de campo de link: vazio é permitido (campo opcional). */
export function validateOptionalHttpsUrl(value: unknown): true | string {
  if (value === null || value === undefined || value === '') return true
  return isSafeHttpsUrl(value) ? true : 'Informe um link completo começando com https://'
}

/** `validate` de campo de link obrigatório. */
export function validateRequiredHttpsUrl(value: unknown): true | string {
  if (value === null || value === undefined || value === '') return 'Informe o link.'
  return validateOptionalHttpsUrl(value)
}

/**
 * Aceita só endereços http:// ou https:// completos (ex.: site de patrocinador,
 * que pode não ter https). Qualquer outro esquema, como `javascript:` ou
 * `data:`, é recusado.
 */
export function isSafeHttpUrl(value: unknown): value is string {
  // O prefixo literal, além do parser: o URL do navegador "conserta"
  // http:/exemplo.com para http://exemplo.com, e o painel pede http(s)://.
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value.trim())) return false
  try {
    const url = new URL(value.trim())
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname !== ''
  } catch {
    return false
  }
}

/** `validate` de link opcional que aceita http:// e https://. */
export function validateOptionalHttpUrl(value: unknown): true | string {
  if (value === null || value === undefined || value === '') return true
  return isSafeHttpUrl(value) ? true : 'Informe um link completo começando com http:// ou https://'
}

// Números, espaços, +, parênteses e hífen, com 8 a 15 dígitos (padrão E.164).
const PHONE_CHARS = /^[0-9+()\-\s]+$/

export function isValidPhone(value: unknown): value is string {
  if (typeof value !== 'string' || !PHONE_CHARS.test(value)) return false
  if (value.indexOf('+') > 0 || value.split('+').length > 2) return false
  const digits = value.replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15
}

/** `validate` do campo de WhatsApp/telefone: vazio é permitido. */
export function validateOptionalPhone(value: unknown): true | string {
  if (value === null || value === undefined || value === '') return true
  return isValidPhone(value) ? true : 'Informe um telefone válido, por exemplo +55 62 99999-9999.'
}

/**
 * `validate` de ano obrigatório entre `min` e `max` (ex.: gestão da diretoria).
 * Recusa ano quebrado ou com dígito a mais, como 2026.5 ou 20226.
 */
export function validateRequiredYear(min: number, max: number) {
  return (value: unknown): true | string => {
    if (value === null || value === undefined || value === '') return 'Informe o ano.'
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
      return `Informe um ano entre ${min} e ${max}, por exemplo ${new Date().getFullYear()}.`
    }
    return true
  }
}

/** `validate` de número de ordem: vazio é permitido; se informado, inteiro de 0 a 999. */
export function validateOptionalOrder(value: unknown): true | string {
  if (value === null || value === undefined || value === '') return true
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 999) {
    return 'Informe um número inteiro de 0 a 999.'
  }
  return true
}

/** Link `tel:` só com dígitos e o + inicial. */
export function phoneHref(value: string): string {
  const plus = value.trim().startsWith('+') ? '+' : ''
  return `tel:${plus}${value.replace(/\D/g, '')}`
}
