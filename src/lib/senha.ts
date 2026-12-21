import { APIError, type CollectionBeforeOperationHook } from 'payload'

export const SENHA_MINIMA = 12

export const MENSAGEM_SENHA_CURTA = `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`

export const MENSAGEM_SENHA_NAO_TEXTO = `A senha precisa ser um texto com pelo menos ${SENHA_MINIMA} caracteres.`

/** Operações que gravam uma senha nova quando recebem `password`. */
const OPERACOES_QUE_GRAVAM_SENHA = new Set(['create', 'update', 'resetPassword'])

/**
 * Conta pontos de código Unicode. Sem senha (undefined, null ou vazia), a
 * decisão fica com o Payload: exige na criação e mantém a atual na edição.
 * Senha que não é texto (número, booleano, objeto) é recusada: sem isso a
 * criação quebrava dentro do Payload com 500, e a edição a ignorava calada.
 */
export function validarSenha(senha: unknown): true | string {
  if (senha === undefined || senha === null || senha === '') return true
  if (typeof senha !== 'string') return MENSAGEM_SENHA_NAO_TEXTO
  return Array.from(senha).length >= SENHA_MINIMA ? true : MENSAGEM_SENHA_CURTA
}

/** Hook `beforeOperation` da coleção `users`: recusa senha curta ou que não é texto com 400. */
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
