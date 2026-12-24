// Regras da página inicial (issue #16): o link do botão do destaque e a
// conversão do global "Página inicial" (como vem do Payload) no que a home
// mostra. Seção sem conteúdo vira null e não aparece. Testadas em
// pagina-inicial.test.ts.

import type { Payload, PayloadRequest, TextFieldSingleValidation } from 'payload'
import { text } from 'payload/shared'

import { COMPETICOES_SLUG } from './competicoes'
import { type ImagemDestaque, isSlugReservado, PAGINAS_SLUG, type PaginaDoc, toImagemDestaque } from './paginas'
import { toTexto, type TextoRico } from './rich-text'
import { isValidSlug } from './slug'
import { isSafeHttpsUrl } from './validators'

export const PAGINA_INICIAL_SLUG = 'pagina-inicial'

/** Título da home quando o destaque não tem título. */
export const TITULO_PADRAO = 'Atlética Madrasta'

/** Título da seção "Quem somos" quando o campo fica vazio. */
export const QUEM_SOMOS_TITULO_PADRAO = 'Quem somos'

/** Rotas próprias do site que sempre existem. */
export const ROTAS_FIXAS = ['/', '/competicoes', '/contato', '/diretoria', '/modalidades'] as const

/** Chamadas fixas da home, na ordem da tela (issue #16). */
export const CHAMADAS = [
  { titulo: 'Diretoria', href: '/diretoria', texto: 'Conheça quem faz a Atlética acontecer.' },
  { titulo: 'Modalidades', href: '/modalidades', texto: 'Os esportes em que a Madrasta treina e compete.' },
  { titulo: 'Competições', href: '/competicoes', texto: 'As competições da Madrasta, com datas e fotos.' },
] as const satisfies readonly { titulo: string; href: (typeof ROTAS_FIXAS)[number]; texto: string }[]

// ------------------------------------------------------- link do botão

export type RotaInterna =
  | { tipo: 'fixa' }
  | { tipo: 'competicao'; slug: string }
  | { tipo: 'pagina'; slug: string }

export type LinkDoBotao = { href: string; externo: true } | { href: string; externo: false; rota: RotaInterna }

export const MSG_LINK_FORMATO =
  'Use um endereço do site, como /modalidades, ou um link completo começando com https://.'

export const MSG_LINK_SEM_TEXTO = 'Informe o texto do botão, ou deixe o link vazio.'
export const MSG_TEXTO_SEM_LINK = 'Informe o link do botão, ou deixe o texto vazio.'

export function msgLinkInexistente(href: string): string {
  return `O endereço ${href} não existe no site. Confira o endereço ou crie a página antes.`
}

/**
 * Caminho do próprio site que pode existir: uma rota fixa, uma competição
 * (/competicoes/<slug>) ou uma Página (/<slug>). Sem "#", "?", "//" nem
 * letras maiúsculas; a barra final é aceita e tirada.
 */
export function rotaInterna(value: string): { href: string; rota: RotaInterna } | null {
  if (!/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)?)?\/?$/.test(value)) return null
  const href = value.length > 1 ? value.replace(/\/$/, '') : value

  if ((ROTAS_FIXAS as readonly string[]).includes(href)) return { href, rota: { tipo: 'fixa' } }

  const [, primeiro, segundo] = href.split('/')
  if (segundo !== undefined) {
    return primeiro === 'competicoes' && isValidSlug(segundo)
      ? { href, rota: { tipo: 'competicao', slug: segundo } }
      : null
  }
  // /admin, /api e as outras rotas reservadas nunca abrem uma Página.
  return isValidSlug(primeiro) && !isSlugReservado(primeiro) ? { href, rota: { tipo: 'pagina', slug: primeiro } } : null
}

/** Link aceito no botão: caminho do site ou https:// completo. O resto (ex.: "#", javascript:) é null. */
export function classificarLink(value: unknown): LinkDoBotao | null {
  if (typeof value !== 'string') return null
  const link = value.trim()
  if (link === '') return null
  if (link.startsWith('/')) {
    const interna = rotaInterna(link)
    return interna ? { href: interna.href, externo: false, rota: interna.rota } : null
  }
  return isSafeHttpsUrl(link) ? { href: link, externo: true } : null
}

/**
 * O link leva a uma página que existe? Link externo e rota fixa sempre; a
 * competição ou a Página precisa estar cadastrada. Usa as regras de acesso de
 * quem pede (overrideAccess: false): para o visitante, conta só o que ele vê.
 */
export async function linkExiste(
  payload: Pick<Payload, 'count'>,
  link: LinkDoBotao,
  req?: Partial<PayloadRequest>,
): Promise<boolean> {
  if (link.externo || link.rota.tipo === 'fixa') return true
  const collection = link.rota.tipo === 'competicao' ? COMPETICOES_SLUG : PAGINAS_SLUG
  const { totalDocs } = await payload.count({
    collection,
    where: { slug: { equals: link.rota.slug } },
    overrideAccess: false,
    req,
  })
  return totalDocs > 0
}

function preenchido(value: unknown): boolean {
  return typeof value === 'string' && value.trim() !== ''
}

/** `validate` do texto do botão: a validação padrão e, com link, texto obrigatório. */
export const validateTextoDoBotao: TextFieldSingleValidation = async (value, options) => {
  const padrao = await text(value, options)
  if (padrao !== true) return padrao
  const irmaos = options.siblingData as Record<string, unknown> | undefined
  return !preenchido(value) && preenchido(irmaos?.linkBotao) ? MSG_LINK_SEM_TEXTO : true
}

/**
 * `validate` do link do botão: a validação padrão, o formato aceito e, ao
 * salvar, uma página que existe. Enquanto edita no painel (onChange), não
 * consulta o banco.
 */
export const validateLinkDoBotao: TextFieldSingleValidation = async (value, options) => {
  const padrao = await text(value, options)
  if (padrao !== true) return padrao
  const irmaos = options.siblingData as Record<string, unknown> | undefined
  if (!preenchido(value)) return preenchido(irmaos?.textoBotao) ? MSG_TEXTO_SEM_LINK : true
  const link = classificarLink(value)
  if (!link) return MSG_LINK_FORMATO
  if (options.event === 'onChange') return true
  return (await linkExiste(options.req.payload, link, options.req)) ? true : msgLinkInexistente(link.href)
}

// ------------------------------------------------------------- conversões

export type Botao = { texto: string; href: string; externo: boolean }

export type Destaque = {
  titulo: string | null
  subtitulo: string | null
  imagem: ImagemDestaque | null
  botao: Botao | null
}

export type QuemSomos = {
  titulo: string
  texto: TextoRico | null
  imagem: ImagemDestaque | null
}

export type PaginaInicial = {
  destaque: Destaque | null
  quemSomos: QuemSomos | null
}

type MaybeString = string | null | undefined

/** Formato do global como o Payload devolve com `depth: 1`. */
export type PaginaInicialDoc = {
  destaque?: {
    titulo?: MaybeString
    subtitulo?: MaybeString
    imagem?: PaginaDoc['imagem']
    textoBotao?: MaybeString
    linkBotao?: MaybeString
  } | null
  quemSomos?: { titulo?: MaybeString; texto?: unknown; imagem?: PaginaDoc['imagem'] } | null
}

export const PAGINA_INICIAL_VAZIA: PaginaInicial = { destaque: null, quemSomos: null }

function texto(value: MaybeString): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : ''
  return trimmed === '' ? null : trimmed
}

/**
 * Converte o global no que a home mostra. `linkDisponivel` diz se o link do
 * botão leva a uma página que existe agora (ver `linkExiste`); se não, o
 * botão some, para a home não ter link quebrado.
 */
export function toPaginaInicial(doc: PaginaInicialDoc | null | undefined, linkDisponivel: boolean): PaginaInicial {
  if (!doc) return PAGINA_INICIAL_VAZIA

  const d = doc.destaque ?? {}
  const titulo = texto(d.titulo)
  const subtitulo = texto(d.subtitulo)
  const imagem = toImagemDestaque(d.imagem, titulo ?? TITULO_PADRAO)
  const textoBotao = texto(d.textoBotao)
  const link = classificarLink(d.linkBotao)
  const botao = textoBotao && link && linkDisponivel ? { texto: textoBotao, href: link.href, externo: link.externo } : null
  const destaque = titulo || subtitulo || imagem || botao ? { titulo, subtitulo, imagem, botao } : null

  const q = doc.quemSomos ?? {}
  const tituloQuemSomos = texto(q.titulo) ?? QUEM_SOMOS_TITULO_PADRAO
  const textoQuemSomos = toTexto(q.texto)
  const imagemQuemSomos = toImagemDestaque(q.imagem, tituloQuemSomos)
  const quemSomos =
    textoQuemSomos || imagemQuemSomos ? { titulo: tituloQuemSomos, texto: textoQuemSomos, imagem: imagemQuemSomos } : null

  return { destaque, quemSomos }
}
