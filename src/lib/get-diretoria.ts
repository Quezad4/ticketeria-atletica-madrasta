import config from '@payload-config'
import { getPayload } from 'payload'

import { DIRETORIA_SLUG } from '@/collections/Diretoria'

import { type DiretoriaDoc, type DiretoriaView, toDiretoriaView } from './diretoria'

// Limite de segurança: uma gestão tem algumas dezenas de pessoas.
const MAX_MEMBROS = 500

/**
 * Lê no banco os membros da gestão mais recente, com a foto, a cada acesso.
 * overrideAccess: false aplica as mesmas regras de acesso de um visitante.
 */
export async function getDiretoria(): Promise<DiretoriaView | null> {
  const payload = await getPayload({ config })

  const latest = await payload.find({
    collection: DIRETORIA_SLUG,
    sort: '-gestao',
    limit: 1,
    depth: 0,
    overrideAccess: false,
  })
  const ano = latest.docs[0]?.gestao
  if (typeof ano !== 'number') return null

  const { docs } = await payload.find({
    collection: DIRETORIA_SLUG,
    where: { gestao: { equals: ano } },
    limit: MAX_MEMBROS,
    depth: 1,
    overrideAccess: false,
  })
  return toDiretoriaView(docs as DiretoriaDoc[])
}
