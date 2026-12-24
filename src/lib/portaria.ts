import { COLECAO_USUARIOS, type Papel } from '@/access'
import { LOGIN_TEMPO_DE_BLOQUEIO_MS, LOGIN_TENTATIVAS_MAXIMAS } from '@/collections/Users'

export * from './portaria-textos'

// Login e página da portaria (issue #60).
//
// A portaria entra por /portaria/entrar com e-mail e senha da coleção users,
// a mesma do painel: valem o bloqueio depois de 5 senhas erradas e a senha
// mínima de 12 caracteres (src/collections/Users.ts e src/lib/senha.ts).
// O site não tem link para essas páginas, e elas não são indexadas.

/** Papéis que entram na página da portaria. O admin também entra. */
export const PAPEIS_DA_PORTARIA: readonly Papel[] = ['portaria', 'admin']

const MINUTOS_DE_BLOQUEIO = Math.round(LOGIN_TEMPO_DE_BLOQUEIO_MS / 60_000)

/**
 * Mensagem de qualquer recusa do login: e-mail que não existe, senha errada
 * ou usuário bloqueado. É sempre a mesma, para não revelar se o e-mail está
 * cadastrado (só um e-mail cadastrado pode ficar bloqueado).
 */
export const MENSAGEM_LOGIN_RECUSADO =
  `E-mail ou senha incorretos. Depois de ${LOGIN_TENTATIVAS_MAXIMAS} tentativas erradas seguidas, ` +
  `o acesso fica bloqueado por ${MINUTOS_DE_BLOQUEIO} minutos.`

export const MENSAGEM_LOGIN_INCOMPLETO = 'Preencha o e-mail e a senha.'

export const MENSAGEM_LOGIN_FALHOU = 'Não foi possível entrar agora. Tente de novo em instantes.'

/** Erros do Payload que são recusa do login, e não falha do servidor. */
const ERROS_DE_LOGIN_RECUSADO = new Set(['AuthenticationError', 'LockedAuth', 'ValidationError', 'UnverifiedEmail'])

/**
 * Usuário logado que pode ver a página da portaria: da coleção users e com
 * papel portaria ou admin. Visitante, comprador (outra coleção, #61 à #63) e
 * papel ausente ou desconhecido não entram.
 */
export function podeEntrarNaPortaria(user: unknown): boolean {
  if (!user || typeof user !== 'object') return false
  const { collection, papel } = user as { collection?: unknown; papel?: unknown }
  return collection === COLECAO_USUARIOS && (PAPEIS_DA_PORTARIA as readonly unknown[]).includes(papel)
}

/** E-mail e senha do formulário. Campos ausentes ou que não são texto viram vazio. */
export function lerCredenciais(dados: FormData): { email: string; password: string } {
  const email = dados.get('email')
  const password = dados.get('password')
  return {
    email: typeof email === 'string' ? email.trim() : '',
    password: typeof password === 'string' ? password : '',
  }
}

/**
 * Mensagem em português para um erro do login. Recusa (e-mail ou senha
 * errados, bloqueio) dá sempre a mesma mensagem; outro erro é falha do
 * servidor.
 */
export function mensagemDoErroDeLogin(erro: unknown): string {
  const nome = erro && typeof erro === 'object' ? (erro as { name?: unknown }).name : undefined
  return typeof nome === 'string' && ERROS_DE_LOGIN_RECUSADO.has(nome) ? MENSAGEM_LOGIN_RECUSADO : MENSAGEM_LOGIN_FALHOU
}

/** Categoria fixa do registro de uma falha inesperada no login da portaria. */
export const CATEGORIA_FALHA_NO_LOGIN = 'portaria.login.falha-inesperada'

/**
 * Registra no log uma falha inesperada do login, só com a categoria fixa e um
 * identificador de correlação novo, que separa uma ocorrência da outra. O
 * erro não entra: o formato dele depende de onde a falha veio e pode trazer
 * dados da requisição ou parâmetros do banco. Devolve o identificador.
 */
export function registrarFalhaNoLogin(
  registrar: (linha: string) => void = console.error,
  novoIdentificador: () => string = () => crypto.randomUUID(),
): string {
  const correlacao = novoIdentificador()
  registrar(JSON.stringify({ categoria: CATEGORIA_FALHA_NO_LOGIN, correlacao }))
  return correlacao
}
