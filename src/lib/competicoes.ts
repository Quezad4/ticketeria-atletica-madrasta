// Regras das Competições (issue #13): as 5 competições de fábrica, o formato
// do slug, e a conversão do que vem do Payload para o que as páginas mostram.
// Funções puras, testadas em competicoes.test.ts.

export const COMPETICOES_SLUG = 'competicoes'

/**
 * As 5 competições que o site precisa ter (os links do submenu Competições
 * apontam para elas). O seed cria as que faltarem; o texto, as imagens e as
 * datas são preenchidos depois pelo /admin.
 */
export const COMPETICOES_PADRAO = [
  { nome: 'Jim', slug: 'jim', ordem: 1 },
  { nome: 'Maior Inter', slug: 'maior-inter', ordem: 2 },
  { nome: 'Interbixos', slug: 'interbixos', ordem: 3 },
  { nome: 'Intermed', slug: 'intermed', ordem: 4 },
  { nome: 'Copinha', slug: 'copinha', ordem: 5 },
] as const

export const SLUG_MAX_LENGTH = 60

/** Letras minúsculas sem acento, números e hífens entre eles: "maior-inter". */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isValidSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= SLUG_MAX_LENGTH && SLUG_PATTERN.test(value)
}

/** `validate` do campo slug (o `validate` próprio substitui o do `required`). */
export function validateSlug(value: unknown): true | string {
  if (value === null || value === undefined || value === '') return 'Informe o slug.'
  if (!isValidSlug(value)) {
    return `Use só letras minúsculas sem acento, números e hífens (até ${SLUG_MAX_LENGTH}), por exemplo maior-inter.`
  }
  return true
}

// ------------------------------------------------- competições do menu (#32)
// Os links do submenu Competições apontam para os slugs das 5 de fábrica. Se
// um deles mudar ou a competição for excluída, o link do menu dá 404. Por
// isso esses slugs não mudam e essas competições não são excluídas; o resto
// (nome, texto, datas, imagens, ordem) continua editável.

/** Slugs usados no submenu Competições: jim, maior-inter etc. */
export const SLUGS_DO_MENU: readonly string[] = COMPETICOES_PADRAO.map((c) => c.slug)

export function isSlugDoMenu(slug: unknown): boolean {
  return typeof slug === 'string' && SLUGS_DO_MENU.includes(slug)
}

export function mensagemSlugDoMenu(slug: string): string {
  return `Este endereço (/competicoes/${slug}) é usado no menu do site e não pode ser alterado.`
}

export function mensagemExclusaoDoMenu(nome: string | null | undefined): string {
  const qual = nome?.trim() ? `A competição "${nome.trim()}"` : 'Esta competição'
  return `${qual} está no menu do site e não pode ser excluída. Nome, texto, datas, imagens e ordem continuam editáveis.`
}

type SlugValidateOptions = { operation?: string; previousValue?: unknown }

/**
 * `validate` do campo slug: o formato de sempre e, ao editar uma das 5 do
 * menu, recusa trocar o slug. `previousValue` é o slug salvo no banco (o
 * Payload o passa ao salvar); na criação ele não existe.
 */
export function validateSlugCompeticao(value: unknown, options?: SlugValidateOptions): true | string {
  const anterior = options?.previousValue
  if (options?.operation === 'update' && isSlugDoMenu(anterior) && value !== anterior) {
    return mensagemSlugDoMenu(anterior as string)
  }
  return validateSlug(value)
}

/** Fuso usado para mostrar as datas: o da Atlética (Goiânia). */
export const FUSO_COMPETICOES = 'America/Sao_Paulo'

const DATA_POR_EXTENSO = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: FUSO_COMPETICOES,
})

const DATA_ISO = new Intl.DateTimeFormat('en-CA', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: FUSO_COMPETICOES,
})

// ---------------------------------------------------------------- tipos

export type Imagem = {
  url: string
  alt: string
  width: number | null
  height: number | null
}

export type DataCompeticao = {
  /** AAAA-MM-DD, para o atributo dateTime do <time>. */
  iso: string
  /** Por extenso, ex.: "10 de março de 2026". */
  texto: string
  descricao: string
}

/** Nó do texto rico (Lexical) só com o que a checagem de vazio precisa. */
type TextoNode = { text?: unknown; children?: unknown }
export type TextoRico = { root: TextoNode }

export type CompeticaoCard = {
  id: number | string
  nome: string
  slug: string
  resumo: string | null
  capa: Imagem | null
}

export type Competicao = {
  nome: string
  slug: string
  texto: TextoRico | null
  datas: DataCompeticao[]
  galeria: Imagem[]
}

type MediaDoc = { url?: string | null; alt?: string | null; width?: number | null; height?: number | null }

export type CompeticaoDoc = {
  id: number | string
  nome?: string | null
  slug?: string | null
  resumo?: string | null
  texto?: unknown
  imagens?: (number | string | MediaDoc | null)[] | null
  datas?: { data?: string | null; descricao?: string | null }[] | null
  ordem?: number | null
}

// ------------------------------------------------------------ conversões

function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

/** Só imagens já carregadas (depth 1) e com endereço; id solto fica de fora. */
export function toImagens(imagens: CompeticaoDoc['imagens'], nome: string): Imagem[] {
  return (imagens ?? []).flatMap((item) => {
    if (!item || typeof item !== 'object' || !item.url) return []
    return [
      {
        url: item.url,
        alt: blankToNull(item.alt) ?? `Imagem de ${nome}`,
        width: item.width ?? null,
        height: item.height ?? null,
      },
    ]
  })
}

/** Data do /admin (ISO) por extenso e em AAAA-MM-DD, no fuso da Atlética. */
export function formatarData(value: string): { iso: string; texto: string } | null {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return { iso: DATA_ISO.format(date), texto: DATA_POR_EXTENSO.format(date) }
}

/** Datas na ordem do /admin; item sem data válida ou sem descrição fica de fora. */
export function toDatas(datas: CompeticaoDoc['datas']): DataCompeticao[] {
  return (datas ?? []).flatMap((item) => {
    const data = item.data ? formatarData(item.data) : null
    const descricao = blankToNull(item.descricao)
    return data && descricao ? [{ ...data, descricao }] : []
  })
}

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

/** Ordem do campo ordem; sem ordem vai para o fim; empate pelo nome. */
function compararOrdem(a: CompeticaoDoc, b: CompeticaoDoc): number {
  const ordemA = a.ordem ?? Number.POSITIVE_INFINITY
  const ordemB = b.ordem ?? Number.POSITIVE_INFINITY
  if (ordemA !== ordemB) return ordemA < ordemB ? -1 : 1
  return (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')
}

/** Cards da /competicoes: só competições com nome e slug válidos, na ordem. */
export function toCompeticoesCards(docs: CompeticaoDoc[]): CompeticaoCard[] {
  return [...docs].sort(compararOrdem).flatMap((doc) => {
    const nome = blankToNull(doc.nome)
    if (!nome || !isValidSlug(doc.slug)) return []
    return [
      {
        id: doc.id,
        nome,
        slug: doc.slug,
        resumo: blankToNull(doc.resumo),
        capa: toImagens(doc.imagens, nome)[0] ?? null,
      },
    ]
  })
}

/** Página /competicoes/[slug]: campos vazios viram null ou lista vazia. */
export function toCompeticao(doc: CompeticaoDoc): Competicao | null {
  const nome = blankToNull(doc.nome)
  if (!nome || !isValidSlug(doc.slug)) return null
  return {
    nome,
    slug: doc.slug,
    texto: toTexto(doc.texto),
    datas: toDatas(doc.datas),
    galeria: toImagens(doc.imagens, nome),
  }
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
