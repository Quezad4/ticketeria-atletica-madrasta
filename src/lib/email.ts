import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

// Envio de e-mails (issue #61). Este é o ÚNICO ponto do código que envia
// e-mail: o código do site chama enviarEmail() e os e-mails do próprio
// Payload (ex.: "esqueci minha senha" do painel) passam por aqui pelo
// adaptador de src/lib/email-payload.ts.
//
// Destino:
// - Em desenvolvimento e nos testes, nenhum e-mail sai do computador: cada
//   e-mail vira um arquivo JSON na pasta local (EMAIL_PASTA_LOCAL, ou .emails
//   na raiz do projeto quando a variável está vazia fora de produção). Os e2e
//   leem os e-mails dessa pasta.
// - Em produção (NODE_ENV=production), a pasta local só vale se
//   EMAIL_PASTA_LOCAL estiver definida de propósito (é o que o CI faz para
//   rodar os e2e contra o build). Sem ela, o envio precisa do serviço de
//   e-mail de produção, que ainda não foi escolhido: o envio falha com
//   ErroConfiguracaoDeEmail.
//
// Log: só o fato de que um e-mail foi enviado (categoria, identificador e
// destino). Nunca o destinatário, o assunto, o conteúdo ou códigos.

type Env = Record<string, string | undefined>

/** Pasta dos e-mails locais quando EMAIL_PASTA_LOCAL está vazia fora de produção. */
export const PASTA_LOCAL_PADRAO = '.emails'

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

/** Pasta local dos e-mails: EMAIL_PASTA_LOCAL ou .emails, relativa à raiz do projeto. */
export function resolverPastaLocal(env: Env = process.env, raiz: string = process.cwd()): string {
  return path.resolve(raiz, env.EMAIL_PASTA_LOCAL?.trim() || PASTA_LOCAL_PADRAO)
}

/**
 * Lê a configuração de envio das variáveis de ambiente. É chamada a cada
 * envio, e não ao carregar o módulo, para o build e a subida do site não
 * dependerem dela. Lança ErroConfiguracaoDeEmail se faltar algo.
 */
export function resolverConfigDeEmail(env: Env = process.env, raiz: string = process.cwd()): ConfigDeEmail {
  const producao = env.NODE_ENV === 'production'
  const pastaExplicita = env.EMAIL_PASTA_LOCAL?.trim()
  const remetente = env.EMAIL_REMETENTE?.trim()
  const problemas: string[] = []

  if (remetente) {
    if (!REMETENTE_VALIDO.test(remetente)) problemas.push('EMAIL_REMETENTE inválida (use Nome <endereco@dominio>)')
  } else if (producao) {
    problemas.push('falta EMAIL_REMETENTE')
  }

  if (producao && !pastaExplicita) {
    problemas.push('falta o serviço de e-mail de produção (ainda não definido; EMAIL_PASTA_LOCAL só serve para testes)')
  }

  if (problemas.length > 0) throw new ErroConfiguracaoDeEmail(problemas)

  return {
    destino: 'pasta-local',
    pasta: resolverPastaLocal(env, raiz),
    remetente: remetente || REMETENTE_LOCAL_PADRAO,
  }
}

export type OpcoesDeEnvio = {
  env?: Env
  /** Raiz do projeto, base de uma EMAIL_PASTA_LOCAL relativa. */
  raiz?: string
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
    registrar = console.info,
    registrarErro = console.error,
    agora = () => new Date(),
    novoIdentificador = () => randomUUID(),
  } = opcoes

  let config: ConfigDeEmail
  try {
    config = resolverConfigDeEmail(env, raiz)
  } catch (erro) {
    if (erro instanceof ErroConfiguracaoDeEmail) {
      registrarErro(JSON.stringify({ categoria: CATEGORIA_EMAIL_SEM_CONFIGURACAO, mensagem: erro.message }))
    }
    throw erro
  }

  const id = novoIdentificador()
  try {
    validarMensagem(mensagem)
    const enviadoEm = agora().toISOString()
    const email: EmailLocal = {
      id,
      enviadoEm,
      de: config.remetente,
      para: mensagem.para.trim(),
      assunto: mensagem.assunto,
      ...(mensagem.texto ? { texto: mensagem.texto } : {}),
      ...(mensagem.html ? { html: mensagem.html } : {}),
    }

    // Grava num arquivo temporário e renomeia: quem lê a pasta (os e2e)
    // nunca encontra um e-mail pela metade.
    await mkdir(config.pasta, { recursive: true })
    const arquivo = path.join(config.pasta, nomeDoArquivoDeEmail(email))
    await writeFile(`${arquivo}.tmp`, JSON.stringify(email, null, 2), { encoding: 'utf8', mode: 0o600 })
    await rename(`${arquivo}.tmp`, arquivo)
  } catch (erro) {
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
