import { createHmac, randomBytes } from 'node:crypto'

import {
  chaveDaEntrada,
  codigoConfere,
  emailValido,
  hashDoEmail,
  normalizarEmail,
  type RegistroDeCodigo,
} from './codigo-de-entrada'
import { DURACAO_DA_SESSAO_MS, TENTATIVAS_POR_CODIGO } from './entrar-textos'
import { cookieDeSessaoSeguro } from './env'

// Confirmação do código e sessão do comprador (issue #63).
//
// - Cada tentativa soma 1 no código num único UPDATE do banco, que só vale
//   para um código do e-mail, dentro da validade, ainda não usado e com menos
//   de 5 tentativas. Só depois o código é conferido (codigoConfere, da #62).
//   Assim, com envios ao mesmo tempo, nunca passam mais de 5 tentativas, e a
//   6ª é recusada mesmo com o código certo.
// - O código certo é marcado como usado noutro UPDATE que só vale se ainda
//   não estiver usado: só um envio abre sessão.
// - A resposta para código errado, vencido, usado, de outro e-mail ou
//   invalidado é a mesma (MENSAGEM_CODIGO_RECUSADO).
// - O registro do comprador nasce aqui, na confirmação, e o último acesso é
//   atualizado a cada entrada.
// - A sessão é um token aleatório de 32 bytes no cookie, httpOnly, Secure em
//   produção, SameSite=Lax, por 30 dias. O banco guarda só o HMAC do token.
//   Não é a sessão do Payload: o comprador nunca vira req.user, então não
//   entra no /admin, na /portaria nem na API do painel.

type Env = Record<string, string | undefined>

/** Nome do cookie da sessão do comprador. Outro nome que o do Payload (payload-token). */
export const NOME_DO_COOKIE_DO_COMPRADOR = 'madrasta-comprador'

const BYTES_DO_TOKEN = 32
// 32 bytes em base64url: 43 caracteres, sem "=".
const FORMATO_DO_TOKEN = /^[A-Za-z0-9_-]{43}$/

/** Token novo da sessão, de um gerador aleatório seguro. */
export function gerarTokenDeSessao(): string {
  return randomBytes(BYTES_DO_TOKEN).toString('base64url')
}

/** O valor do cookie tem a forma de um token gerado aqui? Outro valor nem vai ao banco. */
export function tokenTemFormato(token: unknown): token is string {
  return typeof token === 'string' && FORMATO_DO_TOKEN.test(token)
}

/** Como o token fica no banco: HMAC com a chave da entrada, nunca o token em si. */
export function hashDoToken(token: string, chave: Buffer): string {
  return createHmac('sha256', chave).update(`sessao:${token}`).digest('hex')
}

/** Atributos do cookie da sessão. O navegador apaga o cookie quando a sessão vence. */
export function opcoesDoCookieDoComprador(expiraEm: Date, env: Env = process.env) {
  return {
    httpOnly: true,
    secure: cookieDeSessaoSeguro(env),
    sameSite: 'lax' as const,
    path: '/',
    expires: expiraEm,
  }
}

/** Atributos que apagam o cookie da sessão no navegador (mesmo nome e caminho). */
export function opcoesParaApagarOCookie(env: Env = process.env) {
  return { ...opcoesDoCookieDoComprador(new Date(0), env), maxAge: 0 }
}

/** Código de entrada como volta do banco depois de somar uma tentativa. */
export type CodigoEmTentativa = RegistroDeCodigo & { id: number | string; tentativas: number }

/** Comprador de uma sessão válida. */
export type CompradorLogado = { id: number | string; email: string }

/**
 * Onde a confirmação e as sessões ficam guardadas. A implementação real usa
 * as coleções do Payload (src/lib/armazem-da-sessao.ts); os testes unitários
 * usam uma em memória.
 */
export interface ArmazemDaSessao {
  /**
   * Soma 1 nas tentativas do código do e-mail e devolve o registro já somado,
   * num único passo no banco. Só vale para um código dentro da validade, não
   * usado e com menos de `maximo` tentativas; senão devolve null.
   */
  tentarCodigo(emailHash: string, agora: Date, maximo: number): Promise<CodigoEmTentativa | null>
  /** Marca o código como usado, se ainda não estava, num único passo. true só para quem marcou. */
  usarCodigo(id: number | string, agora: Date): Promise<boolean>
  apagarCodigo(id: number | string): Promise<void>
  /** Cria o comprador do e-mail, se ainda não existe, e grava o último acesso. Devolve o id. */
  salvarComprador(email: string, agora: Date): Promise<number | string>
  criarSessao(sessao: { tokenHash: string; comprador: number | string; expiraEm: Date }): Promise<void>
  /** Apaga as sessões vencidas de todos os compradores. */
  limparSessoesVencidas(agora: Date): Promise<void>
  /** Comprador da sessão com o hash, se ela existe e não venceu. */
  buscarSessao(tokenHash: string, agora: Date): Promise<CompradorLogado | null>
  apagarSessao(tokenHash: string): Promise<void>
}

export type ResultadoDaConfirmacao =
  | { situacao: 'entrou'; token: string; expiraEm: Date }
  | { situacao: 'incompleto' }
  | { situacao: 'recusado' }

export type DependenciasDaSessao = {
  armazem: ArmazemDaSessao
  chave?: Buffer
  agora?: () => Date
  gerarToken?: () => string
}

/** Código digitado sem espaços (o leitor de código do celular às vezes cola "123 456"). */
export function limparCodigoDigitado(valor: unknown): string {
  return typeof valor === 'string' ? valor.replace(/\s+/g, '') : ''
}

/**
 * Confirma o código de entrada do e-mail. Com o código certo, salva o
 * comprador e abre uma sessão de 30 dias; devolve o token para o cookie.
 */
export async function confirmarCodigoDeEntrada(
  entrada: { email: unknown; codigo: unknown },
  dependencias: DependenciasDaSessao,
): Promise<ResultadoDaConfirmacao> {
  const codigo = limparCodigoDigitado(entrada.codigo)
  if (!/^\d{6}$/.test(codigo)) return { situacao: 'incompleto' }

  // O e-mail vem de um campo escondido da própria tela. Um e-mail inválido
  // não tem código para conferir.
  const email = normalizarEmail(entrada.email)
  if (!emailValido(email)) return { situacao: 'recusado' }

  const { armazem } = dependencias
  const chave = dependencias.chave ?? chaveDaEntrada()
  const agora = (dependencias.agora ?? (() => new Date()))()

  const registro = await armazem.tentarCodigo(hashDoEmail(email, chave), agora, TENTATIVAS_POR_CODIGO)
  if (!registro) return { situacao: 'recusado' }

  if (!codigoConfere(registro, email, codigo, agora, chave)) {
    // Na última tentativa errada, o código já não serve: sai do banco.
    if (registro.tentativas >= TENTATIVAS_POR_CODIGO) await armazem.apagarCodigo(registro.id)
    return { situacao: 'recusado' }
  }

  if (!(await armazem.usarCodigo(registro.id, agora))) return { situacao: 'recusado' }
  await armazem.apagarCodigo(registro.id)

  const comprador = await armazem.salvarComprador(email, agora)
  await armazem.limparSessoesVencidas(agora)
  const token = (dependencias.gerarToken ?? gerarTokenDeSessao)()
  const expiraEm = new Date(agora.getTime() + DURACAO_DA_SESSAO_MS)
  await armazem.criarSessao({ tokenHash: hashDoToken(token, chave), comprador, expiraEm })
  return { situacao: 'entrou', token, expiraEm }
}

/** Comprador logado com o token do cookie, ou null (sem cookie, token estranho, sessão vencida ou apagada). */
export async function compradorDaSessao(
  token: unknown,
  dependencias: Omit<DependenciasDaSessao, 'gerarToken'>,
): Promise<CompradorLogado | null> {
  if (!tokenTemFormato(token)) return null
  const chave = dependencias.chave ?? chaveDaEntrada()
  const agora = (dependencias.agora ?? (() => new Date()))()
  return dependencias.armazem.buscarSessao(hashDoToken(token, chave), agora)
}

/** Apaga no banco a sessão do token (Sair). Token estranho não faz nada. */
export async function encerrarSessao(token: unknown, dependencias: Pick<DependenciasDaSessao, 'armazem' | 'chave'>) {
  if (!tokenTemFormato(token)) return
  const chave = dependencias.chave ?? chaveDaEntrada()
  await dependencias.armazem.apagarSessao(hashDoToken(token, chave))
}
