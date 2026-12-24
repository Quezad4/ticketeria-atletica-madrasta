import type { CollectionSlug, TextFieldSingleValidation, Where } from 'payload'

import { mensagemSlugEmUso } from '../lib/slug'

type ValidarFormato = (value: unknown, options?: { operation?: string; previousValue?: unknown }) => true | string

/**
 * `validate` do campo slug com a checagem de slug repetido (issue #53), para
 * Competições e Páginas. Primeiro vêm as regras de sempre (formato, travas
 * do menu, slugs reservados); se passarem, confere no banco se outro
 * documento da coleção já usa o slug. O próprio documento não conta, então
 * editar sem trocar o slug continua funcionando. Duplicar é uma criação
 * (sem id), então o slug enviado no corpo também passa por aqui.
 *
 * O índice único do banco continua lá: se duas gravações simultâneas
 * passarem por aqui ao mesmo tempo, o banco recusa a segunda (400, nada é
 * salvo).
 *
 * A contagem usa overrideAccess só para saber se o slug existe (a leitura
 * dessas coleções já é pública); ela não devolve nenhum documento.
 */
export function comSlugLivre(validarFormato: ValidarFormato): TextFieldSingleValidation {
  return async (value, options) => {
    const resultado = validarFormato(value, options)
    if (resultado !== true || typeof value !== 'string') return resultado

    const { collectionSlug, id, req } = options
    if (!collectionSlug || !req?.payload) return true

    const where: Where =
      id === undefined || id === null
        ? { slug: { equals: value } }
        : { and: [{ slug: { equals: value } }, { id: { not_equals: id } }] }
    const { totalDocs } = await req.payload.count({
      collection: collectionSlug as CollectionSlug,
      where,
      overrideAccess: true,
      req,
    })
    return totalDocs > 0 ? mensagemSlugEmUso(value) : true
  }
}
