import config from '@payload-config'
import { getPayload } from 'payload'

import { PATROCINADORES_SLUG } from '@/collections/Patrocinadores'

import { type Patrocinador, type PatrocinadorDoc, toPatrocinadores } from './patrocinadores'

// Limite de segurança: a faixa tem algumas dezenas de logos, no máximo.
const MAX_PATROCINADORES = 100

/**
 * Lê no banco os patrocinadores ativos, com o logo, a cada acesso.
 * overrideAccess: false aplica as mesmas regras de acesso de um visitante.
 */
export async function getPatrocinadores(): Promise<Patrocinador[]> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: PATROCINADORES_SLUG,
    where: { ativo: { equals: true } },
    sort: 'ordem',
    limit: MAX_PATROCINADORES,
    depth: 1,
    overrideAccess: false,
  })
  return toPatrocinadores(docs as PatrocinadorDoc[])
}
