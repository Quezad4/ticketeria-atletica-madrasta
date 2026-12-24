// Regras das Páginas (issue #15): formato e slugs reservados, e a conversão
// do que vem do Payload para o que a página mostra. Funções puras, testadas
// em paginas.test.ts.

import { toTexto, type TextoRico } from './rich-text'
import { isValidSlug, SLUG_MAX_LENGTH } from './slug'

export const PAGINAS_SLUG = 'paginas'

/** A Página com este slug é o texto que aparece no topo da /contato. */
export const CONTATO_SLUG = 'contato'

/**
 * Slugs que são rotas próprias do site (ou do Payload). Uma Página com um
 * deles nunca abriria em /<slug>, porque a rota própria tem prioridade.
 * Quem criar uma rota nova no site acrescenta o nome aqui.
 *
 * `media` e `patrocinadores` também ficam reservados, por decisão do PM na
 * issue #15: são coleções do Payload e não devem virar Páginas com o mesmo
 * nome.
 *
 * `contato` fica de fora de propósito: a /contato tem rota própria, mas
 * mostra o texto da Página com esse slug.
 */
export const SLUGS_RESERVADOS = [
  'admin',
  'api',
  'competicoes',
  'diretoria',
  'entrar',
  'media',
  'minha-conta',
  'modalidades',
  'patrocinadores',
  'portaria',
] as const

export function isSlugReservado(value: string): boolean {
  return (SLUGS_RESERVADOS as readonly string[]).includes(value)
}

/** `validate` do campo slug (o `validate` próprio substitui o do `required`). */
export function validateSlugPagina(value: unknown): true | string {
  if (value === null || value === undefined || value === '') return 'Informe o slug.'
  if (!isValidSlug(value)) {
    return `Use só letras minúsculas sem acento, números e hífens (até ${SLUG_MAX_LENGTH}), por exemplo associacao.`
  }
  if (isSlugReservado(value)) {
    return `O endereço /${value} já é usado pelo site. Escolha outro slug.`
  }
  return true
}

// ---------------------------------------------------------------- tipos

export type ImagemDestaque = {
  url: string
  alt: string
  width: number | null
  height: number | null
}

export type Pagina = {
  titulo: string
  slug: string
  conteudo: TextoRico | null
  imagem: ImagemDestaque | null
}

type MediaDoc = { url?: string | null; alt?: string | null; width?: number | null; height?: number | null }

export type PaginaDoc = {
  titulo?: string | null
  slug?: string | null
  conteudo?: unknown
  imagem?: number | string | MediaDoc | null
}

// ------------------------------------------------------------ conversões

function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

/** Só imagem já carregada (depth 1) e com endereço; id solto fica de fora. */
export function toImagemDestaque(imagem: PaginaDoc['imagem'], titulo: string): ImagemDestaque | null {
  if (!imagem || typeof imagem !== 'object' || !imagem.url) return null
  return {
    url: imagem.url,
    alt: blankToNull(imagem.alt) ?? titulo,
    width: imagem.width ?? null,
    height: imagem.height ?? null,
  }
}

/** Página pronta para a tela: campos vazios viram null; sem título ou slug válido, null. */
export function toPagina(doc: PaginaDoc): Pagina | null {
  const titulo = blankToNull(doc.titulo)
  if (!titulo || !isValidSlug(doc.slug)) return null
  return {
    titulo,
    slug: doc.slug,
    conteudo: toTexto(doc.conteudo),
    imagem: toImagemDestaque(doc.imagem, titulo),
  }
}
