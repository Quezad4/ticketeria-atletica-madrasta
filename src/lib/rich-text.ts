// Regras do texto rico (Lexical) usadas por Competições e Páginas: checagem
// de texto vazio e filtro de links. Funções puras, testadas em
// competicoes.test.ts e paginas.test.ts.

/** Nó do texto rico (Lexical) só com o que a checagem de vazio precisa. */
type TextoNode = { text?: unknown; children?: unknown }
export type TextoRico = { root: TextoNode }

function hasText(node: unknown): boolean {
  if (!node || typeof node !== 'object') return false
  const { text, children } = node as TextoNode
  if (typeof text === 'string' && text.trim() !== '') return true
  return Array.isArray(children) && children.some(hasText)
}

/** O texto rico tem alguma letra? O editor vazio guarda um parágrafo vazio. */
export function toTexto(value: unknown): TextoRico | null {
  if (!value || typeof value !== 'object' || !('root' in value)) return null
  const texto = value as TextoRico
  return hasText(texto.root) ? texto : null
}

/**
 * Link do texto rico só com protocolo seguro (https, http, mailto, tel) ou
 * caminho do próprio site ("/contato", "#datas"). O resto, como
 * `javascript:`, vira texto sem link.
 */
export function safeHref(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const url = value.trim()
  if (url.startsWith('#')) return url
  if (url.startsWith('/')) return /^\/[/\\]/.test(url) ? null : url
  if (/^(?:mailto|tel):\S+$/i.test(url)) return url
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? url : null
  } catch {
    return null
  }
}
