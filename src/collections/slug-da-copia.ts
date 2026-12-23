import type { FieldHook } from 'payload'

import { candidatosDaCopia } from '../lib/slug'

/** Quantos candidatos são conferidos no banco por consulta. */
const LOTE = 20

/**
 * `beforeDuplicate` do campo slug (issue #41), para Competições e Páginas.
 * Substitui o padrão do Payload ("<slug> - Copy", fora do formato) pelo
 * primeiro slug livre entre "<slug>-copia", "<slug>-copia-2"... Se quem
 * duplica manda um slug no corpo, o slug enviado vale, como antes.
 *
 * A busca usa overrideAccess só para saber quais slugs já existem (a leitura
 * dessas coleções já é pública); ela não devolve nada a quem duplica.
 */
export const slugDaCopiaLivre: FieldHook = async ({ collection, req, value }) => {
  if (typeof value !== 'string' || value === '' || !collection) return value

  for (let inicio = 1; ; inicio += LOTE) {
    const candidatos = candidatosDaCopia(value, inicio, LOTE)
    const { docs } = await req.payload.find({
      collection: collection.slug,
      where: { slug: { in: candidatos } },
      select: { slug: true },
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })
    const ocupados = new Set(docs.map((doc) => (doc as { slug?: unknown }).slug))
    const livre = candidatos.find((candidato) => !ocupados.has(candidato))
    if (livre) return livre
  }
}
