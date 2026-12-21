import config from '@payload-config'
import { getPayload } from 'payload'
import { cache } from 'react'

import {
  COMPETICOES_SLUG,
  type Competicao,
  type CompeticaoCard,
  type CompeticaoDoc,
  isValidSlug,
  toCompeticao,
  toCompeticoesCards,
} from './competicoes'

// Leitura das Competições no banco a cada acesso (as páginas são
// `force-dynamic`), com overrideAccess: false para aplicar as mesmas regras
// de acesso de um visitante. depth 1 carrega as imagens da galeria.

/**
 * Todas as competições cadastradas. A /competicoes precisa listar todas
 * (issue #13), então a consulta não tem limite: `pagination: false` traz
 * todos os registros numa só consulta, já na ordem.
 */
export async function getCompeticoes(): Promise<CompeticaoCard[]> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: COMPETICOES_SLUG,
    sort: 'ordem',
    pagination: false,
    depth: 1,
    overrideAccess: false,
  })
  return toCompeticoesCards(docs as CompeticaoDoc[])
}

/**
 * Uma competição pelo slug, ou null se não existir. Em `cache` para a página e
 * o título (generateMetadata) usarem a mesma consulta.
 */
export const getCompeticao = cache(async (slug: string): Promise<Competicao | null> => {
  // Slug fora do formato nem chega ao banco.
  if (!isValidSlug(slug)) return null

  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: COMPETICOES_SLUG,
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 1,
    overrideAccess: false,
  })
  return docs[0] ? toCompeticao(docs[0] as CompeticaoDoc) : null
})
