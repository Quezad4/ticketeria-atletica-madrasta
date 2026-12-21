import config from '@payload-config'
import { getPayload } from 'payload'

import { PATROCINADORES_SLUG } from '@/collections/Patrocinadores'

import { type Patrocinador, type PatrocinadorDoc, toPatrocinadores } from './patrocinadores'

/**
 * Lê no banco os patrocinadores ativos, com o logo, a cada acesso.
 * overrideAccess: false aplica as mesmas regras de acesso de um visitante.
 * pagination: false traz todos os ativos: um teto fixo cortaria logos da
 * faixa sem aviso (sugestão do Reviewer no PR #30, como no #29).
 */
export async function getPatrocinadores(): Promise<Patrocinador[]> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: PATROCINADORES_SLUG,
    where: { ativo: { equals: true } },
    sort: 'ordem',
    pagination: false,
    depth: 1,
    overrideAccess: false,
  })
  return toPatrocinadores(docs as PatrocinadorDoc[])
}
