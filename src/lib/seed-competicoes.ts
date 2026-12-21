import type { Payload } from 'payload'

import { COMPETICOES_PADRAO, COMPETICOES_SLUG } from './competicoes'

export type SeedResultado = {
  /** Slugs criados agora. */
  criadas: string[]
  /** Slugs que já existiam e ficaram como estavam. */
  existentes: string[]
}

/**
 * Cria as 5 competições do menu que ainda não existem (busca pelo slug).
 * Pode rodar quantas vezes quiser: não duplica e não mexe no que a diretoria
 * já editou no /admin. O slug único no banco segura duas execuções ao mesmo
 * tempo.
 */
export async function seedCompeticoes(payload: Pick<Payload, 'find' | 'create'>): Promise<SeedResultado> {
  const resultado: SeedResultado = { criadas: [], existentes: [] }

  for (const { nome, slug, ordem } of COMPETICOES_PADRAO) {
    const existente = await payload.find({
      collection: COMPETICOES_SLUG,
      where: { slug: { equals: slug } },
      limit: 1,
      depth: 0,
      pagination: false,
    })

    if (existente.docs.length > 0) {
      resultado.existentes.push(slug)
      continue
    }

    await payload.create({ collection: COMPETICOES_SLUG, data: { nome, slug, ordem } })
    resultado.criadas.push(slug)
  }

  return resultado
}
