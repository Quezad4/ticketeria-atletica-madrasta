import config from '@payload-config'
import { getPayload } from 'payload'
import { cache } from 'react'

import { type Pagina, type PaginaDoc, PAGINAS_SLUG, toPagina } from './paginas'
import { isValidSlug } from './slug'

/**
 * Uma Página pelo slug, ou null se não existir. Lê o banco a cada acesso (as
 * páginas são `force-dynamic`), com overrideAccess: false para aplicar as
 * mesmas regras de acesso de um visitante; depth 1 carrega a imagem. Em
 * `cache` para a página e o título (generateMetadata) usarem a mesma consulta.
 */
export const getPagina = cache(async (slug: string): Promise<Pagina | null> => {
  // Slug fora do formato (ex.: "favicon.ico") nem chega ao banco.
  if (!isValidSlug(slug)) return null

  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: PAGINAS_SLUG,
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 1,
    overrideAccess: false,
  })
  return docs[0] ? toPagina(docs[0] as PaginaDoc) : null
})
