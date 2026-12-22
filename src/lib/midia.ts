import type { UploadFieldValidation } from 'payload'
import { upload } from 'payload/shared'

// Campos de imagem (upload da Mídia) com id que não existe (issue #26).
//
// Sem esta checagem, a API aceita o id, o banco recusa a referência e a
// resposta é um erro interno (500). Com ela, a validação do Payload responde
// 400 com uma mensagem clara, antes de gravar qualquer coisa.

export const MIDIA_SLUG = 'media'

type MidiaId = number | string

/** Mensagem do erro de validação, com os ids que não existem na Mídia. */
export function mensagemMidiaInexistente(ids: readonly MidiaId[]): string {
  if (ids.length === 1) {
    return `A imagem ${ids[0]} não existe na Mídia. Escolha uma imagem cadastrada ou envie uma nova.`
  }
  return `As imagens ${ids.join(', ')} não existem na Mídia. Escolha imagens cadastradas ou envie novas.`
}

/** Maior id que a coluna inteira do Postgres guarda (int4). */
export const MAIOR_ID_DE_MIDIA = 2_147_483_647

/**
 * Se o id pode existir na Mídia: inteiro entre 1 e o maior int4, em número
 * ou em texto só com dígitos. Outro valor (1.5, 2147483648, 1e20) não existe
 * e nem vai para a consulta, porque o Postgres recusa e a resposta vira 500.
 */
export function idPodeExistir(id: MidiaId): boolean {
  const numero = typeof id === 'number' ? id : /^\d+$/.test(id) ? Number(id) : NaN
  return Number.isInteger(numero) && numero >= 1 && numero <= MAIOR_ID_DE_MIDIA
}

/** Ids distintos do valor do campo (um id, uma lista de ids, vazio ou null). */
export function idsDoCampo(value: unknown): MidiaId[] {
  if (value === null || value === undefined) return []
  const valores = Array.isArray(value) ? value : [value]
  const ids = valores.filter((v): v is MidiaId => typeof v === 'number' || (typeof v === 'string' && v !== ''))
  return [...new Set(ids)]
}

/**
 * `validate` dos campos de imagem: roda a validação padrão do Payload
 * (obrigatório, quantidade, formato do id) e depois confere se cada id existe
 * na Mídia. Enquanto a pessoa edita no painel (onChange), só a padrão roda;
 * a busca no banco fica para quando o documento é salvo.
 */
export const validateMidiaExistente: UploadFieldValidation = async (value, options) => {
  const padrao = await upload(value, options)
  if (padrao !== true) return padrao
  if (options.event === 'onChange') return true

  const ids = idsDoCampo(value)
  if (ids.length === 0) return true

  // Só consulta os ids que o banco consegue guardar; os outros já faltam.
  const consultar = ids.filter(idPodeExistir)
  if (consultar.length === 0) return mensagemMidiaInexistente(ids)

  const { docs } = await options.req.payload.find({
    collection: MIDIA_SLUG,
    where: { id: { in: consultar } },
    depth: 0,
    pagination: false,
    // Só confere se existe; quem chega aqui já passou pelo acesso da coleção.
    overrideAccess: true,
    req: options.req,
    select: { filename: true },
  })
  const existentes = new Set(docs.map((doc) => String(doc.id)))
  const faltando = ids.filter((id) => !existentes.has(String(id)))
  return faltando.length === 0 ? true : mensagemMidiaInexistente(faltando)
}
