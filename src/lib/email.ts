import { createHash, randomUUID } from 'node:crypto'
import { chmod, lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'

// Envio de e-mails (issue #61). Este é o ÚNICO ponto do código que envia
// e-mail: o código do site chama enviarEmail() e os e-mails do próprio
// Payload (ex.: "esqueci minha senha" do painel) passam por aqui pelo
// adaptador de src/lib/email-payload.ts.
//
// Destino local (nenhum e-mail sai do computador): cada e-mail vira um
// arquivo JSON numa pasta privada, fora do projeto (nada servido pelo site
// nem versionado). Os e2e leem os e-mails dessa pasta.
// - Vale em desenvolvimento e nos testes (NODE_ENV diferente de production).
// - Em produção (NODE_ENV=production), só no build do CI: CI ligada e a
//   liberação explícita EMAIL_LOCAL_NO_BUILD_DE_CI=1. Em qualquer outro
//   deploy, o envio precisa do serviço de e-mail de produção, que ainda não
//   foi escolhido: o envio falha com ErroConfiguracaoDeEmail.
// - A pasta guarda no máximo MAXIMO_DE_EMAILS e-mails de até
//   MAXIMO_DE_BYTES_POR_EMAIL, por até RETENCAO_DOS_EMAILS_MS; cada envio
//   apaga os vencidos, os excedentes e os temporários abandonados.
//
// Log: só o fato de que um e-mail foi enviado (categoria, identificador e
// destino). Nunca o destinatário, o assunto, o conteúdo ou códigos.

type Env = Record<string, string | undefined>

/**
 * Pasta, dentro da pasta pessoal do usuário (home), onde ficam os e-mails
 * locais de cada clone do projeto, quando EMAIL_PASTA_LOCAL está vazia.
 */
export const PASTA_BASE_PADRAO = '.madrasta-emails'

/** Por quanto tempo um e-mail fica na pasta local. */
export const RETENCAO_DOS_EMAILS_MS = 24 * 60 * 60 * 1000
/** Quantos e-mails a pasta local guarda, no máximo (os mais antigos saem). */
export const MAXIMO_DE_EMAILS = 200
/** Tamanho máximo de um e-mail gravado na pasta local. */
export const MAXIMO_DE_BYTES_POR_EMAIL = 256 * 1024
/** Idade a partir da qual um arquivo temporário é tratado como abandonado. */
export const VIDA_MAXIMA_DO_TEMPORARIO_MS = 60 * 1000

export type LimitesDaPastaLocal = {
  retencaoMs: number
  maximoDeEmails: number
  maximoDeBytesPorEmail: number
  vidaMaximaDoTemporarioMs: number
}

const LIMITES_PADRAO: LimitesDaPastaLocal = {
  retencaoMs: RETENCAO_DOS_EMAILS_MS,
  maximoDeEmails: MAXIMO_DE_EMAILS,
  maximoDeBytesPorEmail: MAXIMO_DE_BYTES_POR_EMAIL,
  vidaMaximaDoTemporarioMs: VIDA_MAXIMA_DO_TEMPORARIO_MS,
}

// Arquivos que este módulo grava: <data do envio>-<id>.json e o temporário
// .json.tmp. A limpeza só mexe neles, nunca em outros arquivos da pasta.
const ARQUIVO_DE_EMAIL = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z-[A-Za-z0-9-]+\.json(\.tmp)?$/

/** Remetente quando EMAIL_REMETENTE está vazia fora de produção. */
export const REMETENTE_LOCAL_PADRAO = 'Atlética Madrasta <nao-responda@localhost>'

export const CATEGORIA_EMAIL_ENVIADO = 'email.enviado'
export const CATEGORIA_EMAIL_SEM_CONFIGURACAO = 'email.sem-configuracao'
export const CATEGORIA_EMAIL_FALHOU = 'email.falha-no-envio'

export type ConfigDeEmail = {
  destino: 'pasta-local'
  /** Caminho absoluto da pasta onde cada e-mail vira um arquivo. */
  pasta: string
  /** Remetente no formato `Nome <endereco@dominio>` ou só `endereco@dominio`. */
  remetente: string
}

export type MensagemDeEmail = {
  para: string
  assunto: string
  /** Texto simples. É preciso ter texto, html ou os dois. */
  texto?: string
  html?: string
}

/** Um e-mail gravado na pasta local, como os e2e o leem. */
export type EmailLocal = {
  id: string
  enviadoEm: string
  de: string
  para: string
  assunto: string
  texto?: string
  html?: string
}

/**
 * Falta (ou está inválida) a configuração de envio. A mensagem cita só os
 * nomes das variáveis, nunca os valores nem o destinatário.
 */
export class ErroConfiguracaoDeEmail extends Error {
  readonly problemas: readonly string[]

  constructor(problemas: string[]) {
    super(`Envio de e-mail não configurado: ${problemas.join('; ')}. Confira as variáveis de ambiente (veja .env.example).`)
    this.name = 'ErroConfiguracaoDeEmail'
    this.problemas = problemas
  }
}

// `Nome <endereco@dominio>` ou `endereco@dominio`, sem quebras de linha.
const REMETENTE_VALIDO = /^(?:[^<>\r\n]*<[^<>\s@]+@[^<>\s@]+>|[^<>\s@]+@[^<>\s@]+)$/

/** Separa `Nome <endereco>` em nome e endereço (o nome pode ficar vazio). */
export function separarRemetente(remetente: string): { nome: string; endereco: string } {
  const comNome = /^([^<>]*)<([^<>]+)>$/.exec(remetente.trim())
  if (comNome) return { nome: comNome[1].trim().replace(/^"(.*)"$/, '$1'), endereco: comNome[2].trim() }
  return { nome: '', endereco: remetente.trim() }
}

/** Nome do arquivo de um e-mail na pasta local: data do envio e identificador. */
export function nomeDoArquivoDeEmail(email: Pick<EmailLocal, 'enviadoEm' | 'id'>): string {
  return `${email.enviadoEm.replace(/[:.]/g, '-')}-${email.id}.json`
}

/** Hora do envio tirada do nome do arquivo (a limpeza usa o mesmo relógio do envio). */
function horaDoArquivo(nome: string): number | undefined {
  const partes = ARQUIVO_DE_EMAIL.exec(nome)
  if (!partes) return undefined
  const [, dia, hora, minuto, segundo, milissegundo] = partes
  const ms = Date.parse(`${dia}T${hora}:${minuto}:${segundo}.${milissegundo}Z`)
  return Number.isNaN(ms) ? undefined : ms
}

/**
 * Se o destino local vale neste ambiente: em desenvolvimento e nos testes,
 * sempre; em produção, só no build do CI, com CI ligada e a liberação
 * explícita EMAIL_LOCAL_NO_BUILD_DE_CI=1.
 */
export function destinoLocalLiberado(env: Env = process.env): boolean {
  if (env.NODE_ENV !== 'production') return true
  const ci = env.CI?.trim().toLowerCase()
  return (ci === 'true' || ci === '1') && env.EMAIL_LOCAL_NO_BUILD_DE_CI?.trim() === '1'
}

/** Se `pasta` é a raiz do projeto ou fica dentro dela. */
function dentroDoProjeto(pasta: string, raiz: string): boolean {
  const relativo = path.relative(path.resolve(raiz), pasta)
  return relativo === '' || (relativo.split(path.sep)[0] !== '..' && !path.isAbsolute(relativo))
}

/**
 * Pasta local padrão: <home>/.madrasta-emails/<nome do clone>-<hash do
 * caminho>. Fica fora do projeto e é separada por clone, então DEV, QA,
 * Security e Reviewer na mesma máquina não veem os e-mails um do outro.
 */
export function pastaLocalPadrao(raiz: string = process.cwd(), home: string = homedir()): string {
  const absoluta = path.resolve(raiz)
  const nome = path.basename(absoluta).replace(/[^A-Za-z0-9._-]/g, '_') || 'projeto'
  const hash = createHash('sha256').update(absoluta).digest('hex').slice(0, 8)
  return path.join(home, PASTA_BASE_PADRAO, `${nome}-${hash}`)
}

/** Problema com EMAIL_PASTA_LOCAL, se houver (sem mostrar o valor). */
function problemaDaPasta(env: Env, raiz: string): string | undefined {
  const explicita = env.EMAIL_PASTA_LOCAL?.trim()
  if (!explicita) return undefined
  if (!path.isAbsolute(explicita)) return 'EMAIL_PASTA_LOCAL precisa ser um caminho absoluto'
  if (dentroDoProjeto(path.resolve(explicita), raiz)) return 'EMAIL_PASTA_LOCAL precisa ficar fora da pasta do projeto'
  return undefined
}

/**
 * Pasta local dos e-mails: EMAIL_PASTA_LOCAL (absoluta e fora do projeto) ou
 * a pasta padrão. Lança ErroConfiguracaoDeEmail se EMAIL_PASTA_LOCAL for inválida.
 */
export function resolverPastaLocal(
  env: Env = process.env,
  raiz: string = process.cwd(),
  home: string = homedir(),
): string {
  const problema = problemaDaPasta(env, raiz)
  if (problema) throw new ErroConfiguracaoDeEmail([problema])
  const explicita = env.EMAIL_PASTA_LOCAL?.trim()
  return explicita ? path.resolve(explicita) : pastaLocalPadrao(raiz, home)
}

/**
 * Lê a configuração de envio das variáveis de ambiente. É chamada a cada
 * envio, e não ao carregar o módulo, para o build e a subida do site não
 * dependerem dela. Lança ErroConfiguracaoDeEmail se faltar algo.
 */
export function resolverConfigDeEmail(
  env: Env = process.env,
  raiz: string = process.cwd(),
  home: string = homedir(),
): ConfigDeEmail {
  const producao = env.NODE_ENV === 'production'
  const remetente = env.EMAIL_REMETENTE?.trim()
  const problemas: string[] = []

  if (remetente) {
    if (!REMETENTE_VALIDO.test(remetente)) problemas.push('EMAIL_REMETENTE inválida (use Nome <endereco@dominio>)')
  } else if (producao) {
    problemas.push('falta EMAIL_REMETENTE')
  }

  if (!destinoLocalLiberado(env)) {
    problemas.push(
      'falta o serviço de e-mail de produção (ainda não definido; o destino local só vale em desenvolvimento, nos testes e no build do CI)',
    )
  } else {
    const problema = problemaDaPasta(env, raiz)
    if (problema) problemas.push(problema)
  }

  if (problemas.length > 0) throw new ErroConfiguracaoDeEmail(problemas)

  return {
    destino: 'pasta-local',
    pasta: resolverPastaLocal(env, raiz, home),
    remetente: remetente || REMETENTE_LOCAL_PADRAO,
  }
}

/**
 * Cria a pasta local só para o usuário atual e confere que é uma pasta comum
 * (não um link para outro lugar) e, fora do Windows, que é do usuário atual.
 */
async function prepararPasta(pasta: string): Promise<void> {
  await mkdir(pasta, { recursive: true, mode: 0o700 })
  const info = await lstat(pasta)
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('A pasta local de e-mails não é uma pasta comum.')
  if (process.platform !== 'win32') {
    if (typeof process.getuid === 'function' && info.uid !== process.getuid()) {
      throw new Error('A pasta local de e-mails pertence a outro usuário.')
    }
    await chmod(pasta, 0o700)
  }
}

/**
 * Apaga da pasta local os e-mails vencidos, os temporários abandonados e,
 * se ainda passar do limite, os mais antigos, deixando espaço para mais um.
 */
export async function limparPastaLocal(
  pasta: string,
  agora: Date,
  limites: LimitesDaPastaLocal = LIMITES_PADRAO,
): Promise<void> {
  const agoraMs = agora.getTime()
  const arquivos: { nome: string; hora: number; temporario: boolean }[] = []
  for (const nome of await readdir(pasta)) {
    const hora = horaDoArquivo(nome)
    if (hora !== undefined) arquivos.push({ nome, hora, temporario: nome.endsWith('.tmp') })
  }

  const apagar = new Set<string>()
  for (const arquivo of arquivos) {
    const limite = arquivo.temporario ? limites.vidaMaximaDoTemporarioMs : limites.retencaoMs
    if (agoraMs - arquivo.hora > limite) apagar.add(arquivo.nome)
  }

  const restantes = arquivos
    .filter((arquivo) => !arquivo.temporario && !apagar.has(arquivo.nome))
    .sort((a, b) => a.hora - b.hora || a.nome.localeCompare(b.nome))
  const excesso = restantes.length - (limites.maximoDeEmails - 1)
  for (const arquivo of restantes.slice(0, Math.max(0, excesso))) apagar.add(arquivo.nome)

  await Promise.all([...apagar].map((nome) => rm(path.join(pasta, nome), { force: true })))
}

export type OpcoesDeEnvio = {
  env?: Env
  /** Raiz do projeto: a pasta local precisa ficar fora dela. */
  raiz?: string
  /** Pasta pessoal do usuário, base da pasta local padrão. */
  home?: string
  limites?: Partial<LimitesDaPastaLocal>
  /** Saída do log de sucesso. */
  registrar?: (linha: string) => void
  /** Saída do log de falha. */
  registrarErro?: (linha: string) => void
  agora?: () => Date
  novoIdentificador?: () => string
}

function validarMensagem(mensagem: MensagemDeEmail): void {
  if (typeof mensagem.para !== 'string' || !mensagem.para.trim()) throw new Error('E-mail sem destinatário.')
  if (/[\r\n]/.test(mensagem.para)) throw new Error('Destinatário do e-mail inválido.')
  if (typeof mensagem.assunto !== 'string' || !mensagem.assunto.trim()) throw new Error('E-mail sem assunto.')
  if (/[\r\n]/.test(mensagem.assunto)) throw new Error('Assunto do e-mail com quebra de linha.')
  if (!mensagem.texto?.trim() && !mensagem.html?.trim()) throw new Error('E-mail sem conteúdo (texto ou html).')
}

/**
 * Envia um e-mail. Devolve o identificador do envio, o mesmo que vai para o
 * log e para o arquivo na pasta local.
 *
 * Toda falha fica registrada aqui, no log, sem dados do e-mail:
 * - falta de configuração: categoria email.sem-configuracao e a mensagem do
 *   ErroConfiguracaoDeEmail (só nomes de variáveis);
 * - qualquer outra falha: categoria email.falha-no-envio e o identificador.
 * Depois do registro, o erro segue para quem chamou.
 */
export async function enviarEmail(mensagem: MensagemDeEmail, opcoes: OpcoesDeEnvio = {}): Promise<{ id: string }> {
  const {
    env = process.env,
    raiz = process.cwd(),
    home = homedir(),
    registrar = console.info,
    registrarErro = console.error,
    agora = () => new Date(),
    novoIdentificador = () => randomUUID(),
  } = opcoes

  let config: ConfigDeEmail
  try {
    config = resolverConfigDeEmail(env, raiz, home)
  } catch (erro) {
    if (erro instanceof ErroConfiguracaoDeEmail) {
      registrarErro(JSON.stringify({ categoria: CATEGORIA_EMAIL_SEM_CONFIGURACAO, mensagem: erro.message }))
    }
    throw erro
  }

  const limites = { ...LIMITES_PADRAO, ...opcoes.limites }
  const id = novoIdentificador()
  let temporario: string | undefined
  try {
    validarMensagem(mensagem)
    const momento = agora()
    const enviadoEm = momento.toISOString()
    const email: EmailLocal = {
      id,
      enviadoEm,
      de: config.remetente,
      para: mensagem.para.trim(),
      assunto: mensagem.assunto,
      ...(mensagem.texto ? { texto: mensagem.texto } : {}),
      ...(mensagem.html ? { html: mensagem.html } : {}),
    }

    const conteudo = JSON.stringify(email, null, 2)
    if (Buffer.byteLength(conteudo, 'utf8') > limites.maximoDeBytesPorEmail) {
      throw new Error('E-mail maior que o limite da pasta local.')
    }

    await prepararPasta(config.pasta)
    await limparPastaLocal(config.pasta, momento, limites)

    // Grava num arquivo temporário novo (wx: falha se já existir, sem seguir
    // links) e renomeia: quem lê a pasta (os e2e) nunca pega um e-mail pela metade.
    const arquivo = path.join(config.pasta, nomeDoArquivoDeEmail(email))
    temporario = `${arquivo}.tmp`
    await writeFile(temporario, conteudo, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    await rename(temporario, arquivo)
  } catch (erro) {
    // Não deixa o temporário para trás (a limpeza de cada envio também o pegaria).
    if (temporario) await rm(temporario, { force: true }).catch(() => undefined)
    registrarErro(JSON.stringify({ categoria: CATEGORIA_EMAIL_FALHOU, id }))
    throw erro
  }

  registrar(JSON.stringify({ categoria: CATEGORIA_EMAIL_ENVIADO, id, destino: config.destino }))
  return { id }
}

/**
 * Lê os e-mails gravados na pasta local, do mais antigo ao mais novo. Pasta
 * inexistente = nenhum e-mail. Usado pelos e2e para conferir o que foi enviado.
 */
export async function lerEmailsLocais(pasta: string): Promise<EmailLocal[]> {
  let nomes: string[]
  try {
    nomes = await readdir(pasta)
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw erro
  }

  const lidos = await Promise.all(
    nomes
      .filter((nome) => nome.endsWith('.json'))
      .map(async (nome) => {
        try {
          return JSON.parse(await readFile(path.join(pasta, nome), 'utf8')) as EmailLocal
        } catch (erro) {
          // Apagado entre a listagem e a leitura (limpeza de outro teste).
          if ((erro as NodeJS.ErrnoException).code === 'ENOENT') return undefined
          throw erro
        }
      }),
  )
  const emails = lidos.filter((email): email is EmailLocal => email !== undefined)
  return emails.sort((a, b) => a.enviadoEm.localeCompare(b.enviadoEm) || a.id.localeCompare(b.id))
}
