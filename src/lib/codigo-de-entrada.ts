import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'

import {
  INTERVALO_ENTRE_PEDIDOS_MS,
  JANELA_DO_LIMITE_MS,
  PEDIDOS_POR_JANELA,
  VALIDADE_DO_CODIGO_MS,
} from './entrar-textos'

export * from './entrar-textos'

// Código de entrada do comprador (issue #62). O comprador informa o e-mail em
// /entrar e recebe um código de 6 dígitos pelo envio da #61. A confirmação do
// código e a sessão ficam para a #63.
//
// Regras:
// - o código sai de um gerador aleatório seguro (crypto.randomInt) e é
//   guardado só como HMAC-SHA256, com uma chave derivada do PAYLOAD_SECRET;
//   nem o código nem o e-mail ficam em texto no registro do código;
// - vale por 10 minutos, e só o último código pedido vale: um pedido novo
//   apaga o anterior do mesmo e-mail;
// - um novo código para o mesmo e-mail só depois de 60 s, e no máximo 5
//   pedidos por hora para o mesmo e-mail e para o mesmo IP. E-mail e IP
//   entram nos registros de pedido só como HMAC;
// - a resposta não depende de o e-mail já ser de um comprador: o pedido não
//   consulta a coleção de compradores. O caminho é o mesmo para qualquer
//   e-mail válido (mesmas consultas, mesmo envio), então o tempo de resposta
//   também não revela se a conta existe (#71). O registro do comprador só
//   nasce quando ele confirma o código (#63).

type Env = Record<string, string | undefined>

/** Tamanho máximo de um endereço de e-mail (RFC 5321). */
export const TAMANHO_MAXIMO_DO_EMAIL = 254

const FORMATO_DE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** E-mail como o site o guarda e compara: sem espaços nas pontas e em minúsculas. */
export function normalizarEmail(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim().toLowerCase() : ''
}

/** E-mail já normalizado com formato aceitável (nome@dominio.tld, até 254 caracteres). */
export function emailValido(email: string): boolean {
  return email.length <= TAMANHO_MAXIMO_DO_EMAIL && FORMATO_DE_EMAIL.test(email)
}

/** Código de 6 dígitos de um gerador aleatório seguro, com zeros à esquerda. */
export function gerarCodigo(aleatorio: (maximo: number) => number = (maximo) => randomInt(0, maximo)): string {
  return String(aleatorio(1_000_000)).padStart(6, '0')
}

/**
 * Chave dos HMAC da entrada, derivada do PAYLOAD_SECRET. Sem o segredo, um
 * vazamento do banco não permite testar os 1 milhão de códigos possíveis nem
 * descobrir os e-mails e IPs dos registros de pedido.
 */
export function chaveDaEntrada(env: Env = process.env): Buffer {
  const segredo = env.PAYLOAD_SECRET
  if (!segredo) throw new Error('PAYLOAD_SECRET não está definido.')
  return createHmac('sha256', segredo).update('madrasta:entrar-do-comprador').digest()
}

/** Variável que libera o pedido de código em produção. */
export const VARIAVEL_DO_PROXY_CONFIAVEL = 'ENTRAR_PROXY_CONFIAVEL'

/**
 * Se o pedido de código vale neste ambiente. Em desenvolvimento e nos testes,
 * sempre. Em produção (NODE_ENV=production), só com ENTRAR_PROXY_CONFIAVEL=1,
 * em que quem faz o deploy declara que o site fica atrás de um proxy confiável
 * que acrescenta ou reescreve o x-forwarded-for. Sem ele, quem envia o
 * cabeçalho escolhe o IP, e o limite por IP não protege (veja ipDoPedido).
 * A escolha do proxy fica na issue #75. O CI liga a variável para os e2e no
 * build de produção, em que os próprios testes enviam o x-forwarded-for no
 * lugar do proxy.
 */
export function entradaLiberada(env: Env = process.env): boolean {
  if (env.NODE_ENV !== 'production') return true
  return env[VARIAVEL_DO_PROXY_CONFIAVEL]?.trim() === '1'
}

function hmac(chave: Buffer, texto: string): string {
  return createHmac('sha256', chave).update(texto).digest('hex')
}

/** Identificador do e-mail nos registros de código: HMAC do e-mail normalizado. */
export function hashDoEmail(email: string, chave: Buffer): string {
  return hmac(chave, `email:${normalizarEmail(email)}`)
}

/** Hash do código, preso ao e-mail: o mesmo código para outro e-mail dá outro hash. */
export function hashDoCodigo(codigo: string, emailHash: string, chave: Buffer): string {
  return hmac(chave, `codigo:${emailHash}:${codigo}`)
}

/** Chave do limite de pedidos para um e-mail. */
export function chaveDoLimiteDoEmail(email: string, chave: Buffer): string {
  return hmac(chave, `limite:email:${normalizarEmail(email)}`)
}

/** Chave do limite de pedidos para um IP (já normalizado por ipDoPedido). */
export function chaveDoLimiteDoIp(ip: string, chave: Buffer): string {
  return hmac(chave, `limite:ip:${ip}`)
}

/** Expande um IPv6 válido para os 8 grupos, sem abreviação. */
function gruposDoIpv6(ip: string): string[] {
  const [inicio, fim] = ip.includes('::') ? ip.split('::') : [ip, undefined]
  const esquerda = inicio ? inicio.split(':') : []
  const direita = fim ? fim.split(':') : []
  // Um IPv4 no fim (ex.: ::ffff:1.2.3.4) ocupa dois grupos.
  const ultimo = (direita.length ? direita : esquerda).at(-1)
  if (ultimo && isIP(ultimo) === 4) {
    const partes = ultimo.split('.').map(Number)
    const grupos = [((partes[0] << 8) | partes[1]).toString(16), ((partes[2] << 8) | partes[3]).toString(16)]
    ;(direita.length ? direita : esquerda).splice(-1, 1, ...grupos)
  }
  const faltam = fim === undefined ? 0 : 8 - esquerda.length - direita.length
  return [...esquerda, ...Array(faltam).fill('0'), ...direita].map((grupo) => grupo.toLowerCase().replace(/^0+(?=.)/, ''))
}

/**
 * IP de quem fez o pedido, a partir do cabeçalho x-forwarded-for.
 *
 * Vale o último endereço da lista: é o que o proxy mais próximo do site
 * acrescentou (ou o que o próprio Next.js grava a partir da conexão, quando o
 * cabeçalho não vem). Os anteriores vêm do navegador e podem ser inventados.
 * Em produção, o site precisa ficar atrás de um proxy que acrescente ou
 * reescreva esse cabeçalho (como fazem a Vercel e o nginx); sem proxy, quem
 * envia o cabeçalho escolhe o IP, e só o limite por e-mail continua valendo;
 * por isso, em produção, o pedido só vale com o proxy declarado (entradaLiberada).
 *
 * IPv4 mapeado em IPv6 (::ffff:1.2.3.4) vira o IPv4. Outro IPv6 vira o
 * prefixo /64, que costuma ser de uma mesma conexão: trocar de endereço
 * dentro dele não escapa do limite. Sem endereço válido, todos esses pedidos
 * dividem o mesmo limite.
 */
export function ipDoPedido(xForwardedFor: string | null | undefined): string {
  let ip = (xForwardedFor ?? '').split(',').at(-1)?.trim() ?? ''
  // [ipv6]:porta ou ipv4:porta
  const comPorta = /^\[([^\]]+)\](?::\d+)?$/.exec(ip) ?? /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(ip)
  if (comPorta) ip = comPorta[1]

  const versao = isIP(ip)
  if (versao === 4) return ip
  if (versao !== 6) return 'desconhecido'
  const grupos = gruposDoIpv6(ip.split('%')[0])
  if (grupos.slice(0, 5).every((grupo) => grupo === '0') && grupos[5] === 'ffff') {
    const [alto, baixo] = [parseInt(grupos[6], 16), parseInt(grupos[7], 16)]
    return [alto >> 8, alto & 255, baixo >> 8, baixo & 255].join('.')
  }
  return `${grupos.slice(0, 4).join(':')}::/64`
}

/** Um registro de pedido de código, já gravado. */
export type RegistroDePedido = { id: number | string; chave: string; pedidoEm: Date }

/**
 * Quanto tempo falta para aceitar o pedido `proprios` (os registros que este
 * pedido acabou de gravar, um por chave), dados os registros da última hora
 * das mesmas chaves. 0 quando o pedido pode seguir.
 *
 * - Para o e-mail: outro pedido nos últimos 60 s espera o fim desse
 *   intervalo.
 * - Para o e-mail e para o IP: com 5 outros pedidos na última hora, espera o
 *   quinto mais recente sair da janela.
 */
export function esperaParaNovoPedido(
  recentes: readonly RegistroDePedido[],
  proprios: { email: RegistroDePedido; ip: RegistroDePedido },
  agora: Date,
): number {
  const idsProprios = new Set([String(proprios.email.id), String(proprios.ip.id)])
  const outros = (chave: string) =>
    recentes
      .filter((registro) => registro.chave === chave && !idsProprios.has(String(registro.id)))
      .filter((registro) => registro.pedidoEm.getTime() > agora.getTime() - JANELA_DO_LIMITE_MS)
      .sort((a, b) => b.pedidoEm.getTime() - a.pedidoEm.getTime())

  let espera = 0
  const doEmail = outros(proprios.email.chave)
  if (doEmail[0]) {
    espera = Math.max(espera, doEmail[0].pedidoEm.getTime() + INTERVALO_ENTRE_PEDIDOS_MS - agora.getTime())
  }
  for (const lista of [doEmail, outros(proprios.ip.chave)]) {
    const quinto = lista[PEDIDOS_POR_JANELA - 1]
    if (quinto) espera = Math.max(espera, quinto.pedidoEm.getTime() + JANELA_DO_LIMITE_MS - agora.getTime())
  }
  return Math.max(0, espera)
}

/** Registro do código de entrada guardado no banco. */
export type RegistroDeCodigo = { emailHash: string; codigoHash: string; expiraEm: Date }

/**
 * Confere um código digitado (para a #63): o registro precisa ser do e-mail,
 * estar dentro da validade e ter o mesmo hash. A comparação dos hashes leva o
 * mesmo tempo com qualquer código.
 */
export function codigoConfere(
  registro: RegistroDeCodigo | null | undefined,
  email: string,
  codigo: string,
  agora: Date,
  chave: Buffer,
): boolean {
  if (!registro || !/^\d{6}$/.test(codigo)) return false
  const emailHash = hashDoEmail(email, chave)
  if (registro.emailHash !== emailHash || registro.expiraEm.getTime() <= agora.getTime()) return false
  const esperado = Buffer.from(registro.codigoHash, 'hex')
  const recebido = Buffer.from(hashDoCodigo(codigo, emailHash, chave), 'hex')
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido)
}

/**
 * Onde os pedidos e os códigos ficam guardados. A implementação real usa as
 * coleções internas do Payload (src/lib/armazem-de-codigos.ts); os testes
 * unitários usam uma em memória. Não há operação sobre compradores: o pedido
 * não tem como depender de o e-mail já estar cadastrado.
 */
export interface ArmazemDeCodigos {
  /** Apaga pedidos fora da janela do limite e códigos vencidos. */
  limparVencidos(agora: Date): Promise<void>
  /** Grava um pedido para a chave e devolve o registro. */
  registrarPedido(chave: string, pedidoEm: Date): Promise<RegistroDePedido>
  /** Pedidos das chaves feitos depois de `desde`. */
  pedidosDesde(chaves: readonly string[], desde: Date): Promise<RegistroDePedido[]>
  apagarPedidos(ids: readonly (number | string)[]): Promise<void>
  /** Apaga os códigos do e-mail e grava o novo, que passa a ser o único válido. */
  trocarCodigo(registro: RegistroDeCodigo): Promise<number | string>
  apagarCodigo(id: number | string): Promise<void>
}

export type ResultadoDoPedido =
  | { situacao: 'enviado' }
  | { situacao: 'email-invalido' }
  | { situacao: 'aguarde'; esperaMs: number }
  | { situacao: 'falhou' }

/** Assunto e texto do e-mail com o código. */
export function emailDoCodigo(codigo: string): { assunto: string; texto: string } {
  const minutos = Math.round(VALIDADE_DO_CODIGO_MS / 60_000)
  return {
    assunto: 'Seu código para entrar na Atlética Madrasta',
    texto: [
      'Olá!',
      '',
      'Use este código para entrar no site da Atlética Madrasta:',
      '',
      codigo,
      '',
      `Ele vale por ${minutos} minutos. Se você pediu mais de um código, só o último vale.`,
      '',
      'Se não foi você que pediu, é só ignorar este e-mail.',
    ].join('\n'),
  }
}

export type DependenciasDoPedido = {
  armazem: ArmazemDeCodigos
  enviar: (mensagem: { para: string; assunto: string; texto: string }) => Promise<unknown>
  chave?: Buffer
  agora?: () => Date
  gerar?: () => string
}

/**
 * Pedido de código de entrada: confere o e-mail e os limites, troca o código
 * do e-mail e envia o novo. Os pedidos recusados pelo limite não contam para
 * o limite. Se o envio falhar, o código e os pedidos deste envio são
 * desfeitos, para a pessoa poder tentar de novo sem esperar.
 *
 * Os limites são conferidos depois de gravar os pedidos: com dois pedidos ao
 * mesmo tempo, cada um vê o do outro, e no pior caso os dois esperam. Nunca
 * passam os dois.
 */
export async function pedirCodigoDeEntrada(
  entrada: { email: unknown; ip: string },
  dependencias: DependenciasDoPedido,
): Promise<ResultadoDoPedido> {
  const email = normalizarEmail(entrada.email)
  if (!emailValido(email)) return { situacao: 'email-invalido' }

  const { armazem, enviar } = dependencias
  const chave = dependencias.chave ?? chaveDaEntrada()
  const agora = (dependencias.agora ?? (() => new Date()))()
  const gerar = dependencias.gerar ?? (() => gerarCodigo())

  await armazem.limparVencidos(agora)
  const chaveDoEmail = chaveDoLimiteDoEmail(email, chave)
  const chaveDoIp = chaveDoLimiteDoIp(entrada.ip, chave)
  const proprios = {
    email: await armazem.registrarPedido(chaveDoEmail, agora),
    ip: await armazem.registrarPedido(chaveDoIp, agora),
  }
  const idsProprios = [proprios.email.id, proprios.ip.id]

  const recentes = await armazem.pedidosDesde([chaveDoEmail, chaveDoIp], new Date(agora.getTime() - JANELA_DO_LIMITE_MS))
  const esperaMs = esperaParaNovoPedido(recentes, proprios, agora)
  if (esperaMs > 0) {
    await armazem.apagarPedidos(idsProprios)
    return { situacao: 'aguarde', esperaMs }
  }

  const codigo = gerar()
  const emailHash = hashDoEmail(email, chave)
  const idDoCodigo = await armazem.trocarCodigo({
    emailHash,
    codigoHash: hashDoCodigo(codigo, emailHash, chave),
    expiraEm: new Date(agora.getTime() + VALIDADE_DO_CODIGO_MS),
  })

  try {
    await enviar({ para: email, ...emailDoCodigo(codigo) })
  } catch {
    // O erro do envio já vai para o log pelo src/lib/email.ts, sem dados do e-mail.
    await armazem.apagarCodigo(idDoCodigo)
    await armazem.apagarPedidos(idsProprios)
    return { situacao: 'falhou' }
  }
  return { situacao: 'enviado' }
}
