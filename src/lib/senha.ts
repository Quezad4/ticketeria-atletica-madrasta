import { APIError, type CollectionBeforeOperationHook } from 'payload'

export const SENHA_MINIMA = 12

export const MENSAGEM_SENHA_CURTA = `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`

/** Operações que gravam uma senha nova quando recebem `password`. */
const OPERACOES_QUE_GRAVAM_SENHA = new Set(['create', 'update', 'resetPassword'])

/**
 * Conta pontos de código Unicode. O Payload exige senha na criação e
 * mantém a senha atual quando a edição não inclui uma nova.
 */
export function validarSenha(senha: unknown): true | string {
  if (typeof senha !== 'string' || senha === '') return true
  return Array.from(senha).length >= SENHA_MINIMA ? true : MENSAGEM_SENHA_CURTA
}

/** Hook `beforeOperation` da coleção `users`: recusa senha curta com 400. */
export const exigirSenhaMinima: CollectionBeforeOperationHook = ({ args, collection, operation }) => {
  if (!OPERACOES_QUE_GRAVAM_SENHA.has(operation)) return
  const { data } = args as { data?: { password?: unknown } }
  const resultado = validarSenha(data?.password)
  if (resultado === true) return
  // O painel de edição mostra a mensagem principal mesmo quando não exibe o erro no campo.
  throw new APIError(resultado, 400, {
    collection: collection.slug,
    errors: [{ message: resultado, path: 'password' }],
  })
}
