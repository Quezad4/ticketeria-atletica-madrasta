import config from '@payload-config'
import { getPayload } from 'payload'

import { classificarLink, linkExiste, PAGINA_INICIAL_SLUG, type PaginaInicial, type PaginaInicialDoc, toPaginaInicial } from './pagina-inicial'

/**
 * Lê o global "Página inicial" no banco a cada acesso (a home é
 * `force-dynamic`), com as regras de acesso de um visitante; depth 1 carrega
 * as imagens. O link do botão é conferido de novo aqui: se a competição ou a
 * Página foi apagada depois, o botão some em vez de levar a uma 404.
 */
export async function getPaginaInicial(): Promise<PaginaInicial> {
  const payload = await getPayload({ config })
  const doc = (await payload.findGlobal({ slug: PAGINA_INICIAL_SLUG, depth: 1, overrideAccess: false })) as PaginaInicialDoc
  const link = classificarLink(doc?.destaque?.linkBotao)
  const linkDisponivel = link ? await linkExiste(payload, link) : false
  return toPaginaInicial(doc, linkDisponivel)
}
