import {
  APIError,
  ValidationError,
  type Access,
  type CollectionAfterErrorHook,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeOperationHook,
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

/** Título do aviso do painel quando a exclusão é recusada pela trava do último admin. */
export const MENSAGEM_NADA_APAGADO = 'Nenhum usuário foi apagado.'

/** Recusa da trava do último admin: 400, com a mensagem pública em português. */
export class ErroUltimoAdmin extends APIError {
  constructor() {
    super(MENSAGEM_ULTIMO_ADMIN_APAGAR, 400, undefined, true)
    // Nome fixo: o build de produção pode encurtar o nome da classe.
    this.name = 'ErroUltimoAdmin'
  }
}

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

/**
 * O último admin não pode ser apagado (um por vez). A exclusão em lote passa
 * por `protegerUltimoAdminEmLote`, logo abaixo; este hook fica como segunda
 * trava para cada documento.
 */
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
    throw new ErroUltimoAdmin()
  }
}

/**
 * O último admin não pode ser apagado, nem numa exclusão em lote.
 *
 * Roda uma vez por operação, antes de o Payload apagar qualquer documento. O
 * `beforeDelete` sozinho não basta: numa exclusão em lote o Payload roda o
 * hook de cada documento ao mesmo tempo, e cada um ainda vê o outro admin no
 * banco. Assim, "selecionar todos e apagar" (ou
 * `DELETE /api/users?where[id][in]=A,B`) apagava os dois últimos admins.
 *
 * Aqui contamos os admins que o pedido vai apagar e os que sobram fora dele.
 * Se não sobrar nenhum, a operação inteira é recusada e nada é apagado.
 *
 * Só olha pedidos de admin: os outros papéis já são barrados pelo `access` de
 * delete, e não devem saber quem é admin. Operações do servidor sem usuário
 * (Local API) não passam pela trava, como não passam pelo access.
 */
export const protegerUltimoAdminEmLote: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation !== 'delete' || !ehAdmin(req.user)) return
  const { id, where } = args as { id?: number | string; where?: Where }
  const alvo: Where | undefined = id !== undefined ? { id: { equals: id } } : where
  if (!alvo) return

  const { docs } = await req.payload.find({
    collection: COLECAO_USUARIOS,
    where: { and: [alvo, { papel: { equals: 'admin' } }] },
    pagination: false,
    depth: 0,
    select: { papel: true },
    overrideAccess: true,
    req,
  })
  if (docs.length === 0) return

  const { totalDocs: sobram } = await req.payload.count({
    collection: COLECAO_USUARIOS,
    where: { and: [{ papel: { equals: 'admin' } }, { id: { not_in: docs.map((doc) => doc.id) } }] },
    overrideAccess: true,
    req,
  })
  if (sobram === 0) throw new ErroUltimoAdmin()
}

/**
 * Resposta da REST quando a trava do último admin recusa uma exclusão (issue #66).
 *
 * A lista de Usuários do painel apaga em lote pelo `DeleteMany` do Payload,
 * que espera a resposta de uma exclusão em lote (`docs`, `errors` e `message`).
 * Como a trava recusa a operação inteira antes de apagar qualquer documento, a
 * resposta trazia só `errors`; o componente quebrava ao ler `docs` e mostrava
 * "An unknown error has occurred.".
 *
 * Aqui a resposta ganha `docs: []` (nada foi apagado) e um título em
 * português. O status continua 400 e `errors[0].message` continua com a
 * mensagem do último admin, então a API responde como antes. O painel mostra
 * o título com a mensagem logo abaixo. A tela do cadastro (`DeleteDocument`)
 * lê só `errors` e segue igual. O GraphQL não passa por este hook.
 */
export const explicarRecusaDoUltimoAdmin: CollectionAfterErrorHook = ({ error, result }) => {
  if (!result || error.name !== 'ErroUltimoAdmin') return
  return { response: { ...result, docs: [], message: MENSAGEM_NADA_APAGADO } }
}
