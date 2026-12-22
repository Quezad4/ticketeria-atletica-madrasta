import config from '@payload-config'
import { getPayload } from 'payload'

import { gestaoAtual } from '@/access/conteudo-publico'
import { DIRETORIA_SLUG } from '@/collections/Diretoria'

import { type DiretoriaDoc, type DiretoriaView, toDiretoriaView } from './diretoria'

// Limite de segurança: uma gestão tem algumas dezenas de pessoas.
const MAX_MEMBROS = 500

/**
 * Lê no banco os membros da gestão atual, com a foto, a cada acesso. A gestão
 * atual vem da mesma função que a regra de leitura pública da coleção usa.
 * overrideAccess: false aplica as mesmas regras de acesso de um visitante.
 */
export async function getDiretoria(): Promise<DiretoriaView | null> {
  const payload = await getPayload({ config })

  const ano = await gestaoAtual(payload)
  if (ano === null) return null

  const { docs } = await payload.find({
    collection: DIRETORIA_SLUG,
    where: { gestao: { equals: ano } },
    limit: MAX_MEMBROS,
    depth: 1,
    overrideAccess: false,
  })
  return toDiretoriaView(docs as DiretoriaDoc[])
}
