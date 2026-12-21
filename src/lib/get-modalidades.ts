import config from '@payload-config'
import { getPayload } from 'payload'

import { MODALIDADES_SLUG } from '@/collections/Modalidades'

import { type Modalidade, type ModalidadeDoc, toModalidades } from './modalidades'

// Limite de segurança: a Atlética tem algumas dezenas de modalidades.
const MAX_MODALIDADES = 200

/**
 * Lê as modalidades no banco, com a imagem, a cada acesso.
 * overrideAccess: false aplica as mesmas regras de acesso de um visitante.
 */
export async function getModalidades(): Promise<Modalidade[]> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: MODALIDADES_SLUG,
    sort: 'ordem',
    limit: MAX_MODALIDADES,
    depth: 1,
    overrideAccess: false,
  })
  return toModalidades(docs as ModalidadeDoc[])
}
