import {
  APIError,
  ValidationError,
  type Access,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type FieldAccess,
  type PayloadRequest,
  type Where,
} from 'payload'

import { COLECAO_USUARIOS, ehAdmin } from './index'

// Regras da coleção users (issue #59). Valem igual no /admin, na REST, no
// GraphQL e na Local API com overrideAccess: false, porque o Payload aplica
// o mesmo `access` e os mesmos hooks em todos esses caminhos.

export const MENSAGEM_ULTIMO_ADMIN_REBAIXAR =
  'Este é o último admin. Dê o papel admin a outro usuário antes de trocar este para portaria.'

export const MENSAGEM_ULTIMO_ADMIN_APAGAR = 'Este é o último admin e não pode ser apagado. Dê o papel admin a outro usuário antes.'

/**
 * Leitura de usuários: o admin lê todos. A portaria lê só o próprio cadastro,
 * que o Payload usa para a sessão (`/api/users/me` e a resposta do login, que
 * a tela da portaria da #60 vai precisar); nenhum dado de outro usuário.
 * Visitante não lê nada.
 */
export const lerUsuarios: Access = ({ req }) => {
  if (ehAdmin(req.user)) return true
  if (!req.user || req.user.collection !== COLECAO_USUARIOS) return false
  const where: Where = { id: { equals: req.user.id } }
  return where
}

/** Só o admin escolhe o papel de um usuário novo. */
export const escolherPapelNaCriacao: FieldAccess = ({ req }) => ehAdmin(req.user)

/**
 * Só o admin troca o papel, e nunca o próprio: o campo fica só de leitura no
 * painel e o valor enviado pela API é ignorado. Assim ninguém se promove nem
 * se rebaixa sem querer.
 */
export const trocarPapel: FieldAccess = ({ id, doc, req }) => {
  if (!ehAdmin(req.user)) return false
  const alvo = id ?? doc?.id
  return alvo === undefined || String(alvo) !== String(req.user?.id)
}

/** Quantos admins existem fora o usuário `id`, dentro da mesma transação do pedido. */
async function outrosAdmins(req: PayloadRequest, id: number | string): Promise<number> {
  const { totalDocs } = await req.payload.count({
    collection: COLECAO_USUARIOS,
    where: { and: [{ papel: { equals: 'admin' } }, { id: { not_equals: id } }] },
    overrideAccess: true,
    req,
  })
  return totalDocs
}

/**
 * Papel na criação e na edição.
 *
 * - O primeiro usuário (a tela "criar primeiro usuário" do Payload, com a
 *   coleção vazia) vira admin, mesmo que o pedido mande outro papel. Sem isso,
 *   um primeiro usuário portaria trancaria o painel para sempre.
 * - O último admin não pode virar portaria. Com o campo travado para o
 *   próprio usuário, isso só acontece numa edição em lote ou em pedidos ao
 *   mesmo tempo; a trava fica aqui para não depender só do campo.
 *
 * Operações do servidor sem usuário (Local API, como scripts e testes) não
 * passam pela trava do último admin, do mesmo jeito que não passam pelo access.
 */
export const papelAoSalvar: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  if (operation === 'create') {
    const { totalDocs } = await req.payload.count({ collection: COLECAO_USUARIOS, overrideAccess: true, req })
    return totalDocs === 0 ? { ...data, papel: 'admin' } : data
  }

  const rebaixando = originalDoc?.papel === 'admin' && data.papel !== undefined && data.papel !== 'admin'
  if (req.user && rebaixando && (await outrosAdmins(req, originalDoc.id)) === 0) {
    throw new ValidationError({
      collection: COLECAO_USUARIOS,
      id: originalDoc.id,
      errors: [{ path: 'papel', message: MENSAGEM_ULTIMO_ADMIN_REBAIXAR }],
      req,
    })
  }
  return data
}

/** O último admin não pode ser apagado (inclusive numa exclusão em lote). */
export const protegerUltimoAdmin: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (!req.user) return
  const usuario = await req.payload.findByID({
    collection: COLECAO_USUARIOS,
    id,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    req,
  })
  if (usuario?.papel === 'admin' && (await outrosAdmins(req, id)) === 0) {
    throw new APIError(MENSAGEM_ULTIMO_ADMIN_APAGAR, 400, undefined, true)
  }
}
