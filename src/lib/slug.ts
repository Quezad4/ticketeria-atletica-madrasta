// Formato de slug (a parte final do endereço), igual para Competições e
// Páginas. Funções puras, testadas em competicoes.test.ts e paginas.test.ts.

export const SLUG_MAX_LENGTH = 60

/** Letras minúsculas sem acento, números e hífens entre eles: "maior-inter". */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isValidSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= SLUG_MAX_LENGTH && SLUG_PATTERN.test(value)
}
