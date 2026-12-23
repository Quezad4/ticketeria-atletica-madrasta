import { APIError, type CollectionBeforeOperationHook } from 'payload'

export const SENHA_MINIMA = 12

export const MENSAGEM_SENHA_CURTA = `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`

export const MENSAGEM_SENHA_NAO_TEXTO = `A senha precisa ser um texto com pelo menos ${SENHA_MINIMA} caracteres.`

export const MENSAGEM_SENHA_SO_ESPACOS = 'A senha precisa ter pelo menos um caractere que não seja espaço.'

/** Operações que gravam uma senha nova quando recebem `password`. */
const OPERACOES_QUE_GRAVAM_SENHA = new Set(['create', 'update', 'resetPassword'])

/**
 * Conta pontos de código Unicode. Sem senha (undefined, null ou vazia), a
 * decisão fica com o Payload: exige na criação e mantém a atual na edição.
 * Senha que não é texto (número, booleano, objeto) é recusada: sem isso a
 * criação quebrava dentro do Payload com 500, e a edição a ignorava calada.
 *
 * Senha só de espaços ou outros caracteres em branco é recusada (issue #42):
 * o login do Payload recusa senha que fica vazia depois de `trim()`, então a
 * conta seria criada sem ninguém conseguir entrar. Usa o mesmo `trim()` do
 * login, para as duas regras andarem juntas. Espaços no meio ou nas pontas
 * continuam valendo e contam como caractere.
 */
export function validarSenha(senha: unknown): true | string {
  if (senha === undefined || senha === null || senha === '') return true
  if (typeof senha !== 'string') return MENSAGEM_SENHA_NAO_TEXTO
  if (Array.from(senha).length < SENHA_MINIMA) return MENSAGEM_SENHA_CURTA
  return senha.trim() === '' ? MENSAGEM_SENHA_SO_ESPACOS : true
}

type ArgsDaOperacao = { data?: { password?: unknown }; req?: { data?: unknown } }

/**
 * Senha recebida na operação. Na redefinição pela REST, o Payload troca a
 * senha que não é texto por '' antes deste hook, e ela caía no "This field is
 * required." padrão. Nesse caso vale a senha original do corpo do pedido.
 */
function senhaRecebida(operation: string, args: ArgsDaOperacao): unknown {
  const senha = args.data?.password
  if (operation !== 'resetPassword' || senha !== '') return senha
  const corpo = args.req?.data
  const original = corpo !== null && typeof corpo === 'object' ? (corpo as { password?: unknown }).password : undefined
  return original !== undefined && original !== null && typeof original !== 'string' ? original : senha
}

/** Hook `beforeOperation` da coleção `users`: recusa senha curta, só de espaços ou que não é texto com 400. */
export const exigirSenhaMinima: CollectionBeforeOperationHook = ({ args, collection, operation }) => {
  if (!OPERACOES_QUE_GRAVAM_SENHA.has(operation)) return
  const resultado = validarSenha(senhaRecebida(operation, args as ArgsDaOperacao))
  if (resultado === true) return
  // O painel de edição mostra a mensagem principal mesmo quando não exibe o erro no campo.
  throw new APIError(resultado, 400, {
    collection: collection.slug,
    errors: [{ message: resultado, path: 'password' }],
  })
}
