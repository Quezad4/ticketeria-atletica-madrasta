import { type PostgresAdapter, sql } from '@payloadcms/db-postgres'
import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { randomBytes, randomInt } from 'crypto'
import { getPayload, type Payload, type Where } from 'payload'

import { COLECAO_COMPRADORES } from '../../src/collections/Compradores'
import {
  COLECAO_CODIGOS_DE_ENTRADA,
  COLECAO_PEDIDOS_DE_CODIGO,
  COLECAO_SESSOES_DE_COMPRADOR,
} from '../../src/collections/EntradaDoComprador'
import {
  chaveDaEntrada,
  chaveDoLimiteDoEmail,
  chaveDoLimiteDoIp,
  DURACAO_DA_SESSAO_MS,
  hashDoEmail,
  LINK_DA_CONTA,
  mensagemDeCodigoEnviado,
  MENSAGEM_CODIGO_RECUSADO,
  MENSAGEM_CONFIRMACAO_FALHOU,
  MENSAGEM_PEDIDO_SEM_CONEXAO,
  MENSAGEM_SAIR_FALHOU,
  ROTA_ENTRAR,
  ROTA_MINHA_CONTA,
  ROTA_MINHA_CONTA_SAIR_FALHOU,
  TENTATIVAS_POR_CODIGO,
  TEXTOS_ENTRAR,
  TEXTOS_MINHA_CONTA,
} from '../../src/lib/codigo-de-entrada'
import { hashDoToken, NOME_DO_COOKIE_DO_COMPRADOR } from '../../src/lib/sessao-do-comprador'
import config from '../../src/payload.config'
import { apagarEmailsPara, emailsPara } from './emails'

// Confirmação do código e sessão do comprador em /entrar e /minha-conta
// (issue #63).
//
// O código chega pelo envio da #61 e o teste o lê na pasta local de e-mails.
// Cada teste usa e-mails e um IP só dele, para os limites de pedido de um não
// atrapalharem os outros. Os compradores (com as sessões deles), códigos,
// pedidos, usuários e e-mails criados saem no fim.
//
// Roda no projeto chromium-minha-conta, depois do chromium-entrar: os envios
// daqui também não podem cair no intervalo em que o email.e2e.spec.ts troca
// a pasta de e-mails por um arquivo.

const suffix = randomBytes(4).toString('hex')
const senhaForte = () => randomBytes(18).toString('base64url')
const chave = chaveDaEntrada(process.env)

let payload: Payload
const emails: string[] = []
const ips: string[] = []
const usuarios: (number | string)[] = []

test.beforeAll(async ({ request }) => {
  // Faz o servidor subir o Payload antes da Local API deste processo.
  expect((await request.get('/api/users')).status()).toBe(403)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config, key: 'e2e-minha-conta' })
})

test.afterAll(async () => {
  if (!payload) return
  for (const email of emails) await apagarEmailsPara(email)
  if (emails.length) {
    // Apagar o comprador apaga as sessões dele (hook da coleção).
    await payload.delete({ collection: COLECAO_COMPRADORES, where: { email: { in: emails } }, overrideAccess: true })
    await payload.db.deleteMany({
      collection: COLECAO_CODIGOS_DE_ENTRADA,
      where: { emailHash: { in: emails.map((e) => hashDoEmail(e, chave)) } },
    })
  }
  const chaves = [...emails.map((e) => chaveDoLimiteDoEmail(e, chave)), ...ips.map((ip) => chaveDoLimiteDoIp(ip, chave))]
  if (chaves.length) {
    await payload.db.deleteMany({ collection: COLECAO_PEDIDOS_DE_CODIGO, where: { chave: { in: chaves } } })
  }
  if (usuarios.length) {
    await payload.delete({
      collection: 'payload-locked-documents',
      where: { 'user.value': { in: usuarios } },
      overrideAccess: true,
    })
    await payload.delete({ collection: 'users', where: { id: { in: usuarios } } })
  }
})

function novoEmail(nome: string) {
  const email = `e2e-conta-${nome}-${suffix}@example.com`
  emails.push(email)
  return email
}

/** IP de teste (faixa reservada para testes, 198.18.0.0/15), só deste teste. */
function novoIp() {
  const ip = `198.19.${randomInt(0, 256)}.${randomInt(1, 255)}`
  if (ips.includes(ip)) return novoIp()
  ips.push(ip)
  return ip
}

const mensagemDoPedido = (page: Page) => page.locator('#mensagem-do-pedido')
// O Next também tem um role="alert" (o aviso de troca de página); o do código tem id.
const avisoDoCodigo = (page: Page) => page.locator('#mensagem-do-codigo[role="alert"]')
const campoDoCodigo = (page: Page) => page.getByLabel(TEXTOS_ENTRAR.rotuloCodigo)
const botaoEntrar = (page: Page) => page.getByRole('button', { name: TEXTOS_ENTRAR.botaoConfirmar, exact: true })
const linkDaConta = (page: Page) => page.getByRole('navigation', { name: 'Conta' }).getByRole('link')
const avisoDosIngressos = (page: Page) => page.getByText(TEXTOS_MINHA_CONTA.ingressosEmBreve)

/** Abre /entrar, pede o código para o e-mail e espera a tela do código. */
async function pedirCodigo(page: Page, email: string) {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': novoIp() })
  await page.goto(ROTA_ENTRAR)
  const botao = page.getByRole('button', { name: TEXTOS_ENTRAR.botaoPedir, exact: true })
  await expect(botao).toBeEnabled()
  await page.getByLabel(TEXTOS_ENTRAR.rotuloEmail).fill(email)
  await botao.click()
  await expect(mensagemDoPedido(page)).toHaveText(mensagemDeCodigoEnviado(email))
  await expect(botaoEntrar(page)).toBeEnabled()
  return codigoRecebido(email)
}

/** Código de 6 dígitos do e-mail mais recente para o endereço. */
async function codigoRecebido(email: string) {
  await expect.poll(async () => (await emailsPara(email)).length, { timeout: 10_000 }).toBeGreaterThan(0)
  const codigo = /^(\d{6})$/m.exec((await emailsPara(email)).at(-1)?.texto ?? '')?.[1]
  expect(codigo, 'o e-mail traz um código de 6 dígitos').toBeTruthy()
  return codigo!
}

/** Digita um código que deve ser recusado e confere o aviso único. */
async function codigoRecusado(page: Page, codigo: string) {
  // O aviso é recriado a cada resposta; o campo volta vazio quando ela chega.
  await campoDoCodigo(page).fill(codigo)
  await botaoEntrar(page).click()
  await expect(campoDoCodigo(page)).toHaveValue('')
  await expect(botaoEntrar(page)).toBeEnabled()
  await expect(avisoDoCodigo(page)).toHaveText(MENSAGEM_CODIGO_RECUSADO)
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
}

/** Um código de 6 dígitos diferente do certo. */
function codigoErrado(certo: string, n = 1) {
  return String((Number(certo) + n) % 1_000_000).padStart(6, '0')
}

async function cookieDoComprador(context: BrowserContext) {
  return (await context.cookies()).find((c) => c.name === NOME_DO_COOKIE_DO_COMPRADOR)
}

async function compradorNoBanco(email: string) {
  const { docs } = await payload.find({
    collection: COLECAO_COMPRADORES,
    where: { email: { equals: email } },
    overrideAccess: true,
  })
  return docs[0]
}

async function sessoesNoBanco(where: Where) {
  const { docs } = await payload.find({
    collection: COLECAO_SESSOES_DE_COMPRADOR,
    where,
    overrideAccess: true,
    pagination: false,
    depth: 0,
  })
  return docs
}

async function codigosNoBanco(email: string) {
  const { docs } = await payload.find({
    collection: COLECAO_CODIGOS_DE_ENTRADA,
    where: { emailHash: { equals: hashDoEmail(email, chave) } },
    overrideAccess: true,
    pagination: false,
  })
  return docs
}

/** Entra pela tela e devolve o token do cookie. */
async function entrar(page: Page, email: string) {
  const codigo = await pedirCodigo(page, email)
  await campoDoCodigo(page).fill(codigo)
  await botaoEntrar(page).click()
  await expect(page).toHaveURL(new RegExp(`${ROTA_MINHA_CONTA}$`))
  await expect(avisoDosIngressos(page)).toBeVisible()
  const cookie = await cookieDoComprador(page.context())
  expect(cookie, 'cookie da sessão do comprador').toBeDefined()
  return { codigo, token: cookie!.value }
}

/** A página não rola para os lados (cabe na largura da tela). */
async function semRolagemHorizontal(page: Page) {
  const { rolagem, largura } = await page.evaluate(() => ({
    rolagem: document.documentElement.scrollWidth,
    largura: document.documentElement.clientWidth,
  }))
  expect(rolagem).toBeLessThanOrEqual(largura)
}

test('fluxo completo: código certo entra em /minha-conta, a sessão vale 30 dias, e Sair encerra no servidor e no navegador', async ({
  page,
  context,
}) => {
  const email = novoEmail('fluxo')

  // Sem sessão, o topo mostra Entrar.
  await page.goto('/')
  await expect(linkDaConta(page)).toHaveText(LINK_DA_CONTA.visitante.label)
  await expect(linkDaConta(page)).toHaveAttribute('href', ROTA_ENTRAR)

  const codigo = await pedirCodigo(page, email)
  // No celular, o campo abre o teclado numérico e aceita o código sugerido.
  await expect(campoDoCodigo(page)).toHaveAttribute('inputmode', 'numeric')
  await expect(campoDoCodigo(page)).toHaveAttribute('autocomplete', 'one-time-code')
  await expect(campoDoCodigo(page)).toBeFocused()

  const antes = Date.now()
  await campoDoCodigo(page).fill(codigo)
  await botaoEntrar(page).click()

  await expect(page).toHaveURL(new RegExp(`${ROTA_MINHA_CONTA}$`))
  await expect(page).toHaveTitle('Minha conta | Atlética Madrasta')
  await expect(page.getByRole('heading', { level: 1, name: TEXTOS_MINHA_CONTA.titulo, exact: true })).toBeVisible()
  await expect(page.getByRole('main')).toContainText(`${TEXTOS_MINHA_CONTA.logadoComo} ${email}`)
  await expect(avisoDosIngressos(page)).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
  await expect(linkDaConta(page)).toHaveText(LINK_DA_CONTA.comprador.label)
  await expect(linkDaConta(page)).toHaveAttribute('href', ROTA_MINHA_CONTA)

  // Cookie httpOnly e SameSite=Lax, por 30 dias. No CI, contra o build de
  // produção, sai com Secure; fora dele, no next dev por http, sem.
  const cookie = await cookieDoComprador(context)
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', secure: Boolean(process.env.CI), path: '/' })
  const expira = cookie!.expires * 1000
  expect(expira).toBeGreaterThanOrEqual(antes + DURACAO_DA_SESSAO_MS - 60_000)
  expect(expira).toBeLessThanOrEqual(Date.now() + DURACAO_DA_SESSAO_MS + 60_000)
  const token = cookie!.value

  // No banco: o comprador nasceu com o último acesso, a sessão guarda só o
  // hash do token, e o código foi gasto.
  const comprador = await compradorNoBanco(email)
  expect(comprador).toBeDefined()
  expect(new Date(comprador.ultimoAcesso!).getTime()).toBeGreaterThanOrEqual(antes - 1_000)
  const [sessao, ...outras] = await sessoesNoBanco({ comprador: { equals: comprador.id } })
  expect(outras).toEqual([])
  expect(sessao.tokenHash).toBe(hashDoToken(token, chave))
  expect(JSON.stringify(sessao)).not.toContain(token)
  expect(new Date(sessao.expiraEm).getTime()).toBeGreaterThanOrEqual(antes + DURACAO_DA_SESSAO_MS - 60_000)
  expect(await codigosNoBanco(email)).toEqual([])

  // Já logado, /entrar manda direto para a conta.
  await page.goto(ROTA_ENTRAR)
  await expect(page).toHaveURL(new RegExp(`${ROTA_MINHA_CONTA}$`))
  await expect(avisoDosIngressos(page)).toBeVisible()

  // Sair: volta para /entrar, sem cookie e sem sessão no banco.
  await page.getByRole('button', { name: TEXTOS_MINHA_CONTA.botaoSair, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
  await expect(page.getByLabel(TEXTOS_ENTRAR.rotuloEmail)).toBeVisible()
  expect(await cookieDoComprador(context)).toBeUndefined()
  expect(await sessoesNoBanco({ comprador: { equals: comprador.id } })).toEqual([])
  await expect(linkDaConta(page)).toHaveText(LINK_DA_CONTA.visitante.label)

  // O botão voltar do navegador não mostra a conta.
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
  await expect(avisoDosIngressos(page)).toHaveCount(0)

  // O token antigo não vale mais, nem posto de volta no navegador.
  await context.addCookies([{ ...cookie!, value: token }])
  await page.goto(ROTA_MINHA_CONTA)
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
  await context.clearCookies()

  // O mesmo código não serve uma segunda vez. Para chegar ao campo do código
  // sem pedir outro (que trocaria o código), a tela vem de um pedido para
  // outro e-mail, e o campo escondido do e-mail é trocado, como faria quem
  // chama a ação direto.
  await pedirCodigo(page, novoEmail('fluxo-apoio'))
  await page.locator('input[type="hidden"][name="email"]').evaluate((el, valor) => {
    ;(el as HTMLInputElement).value = valor
  }, email)
  await codigoRecusado(page, codigo)
  expect(await cookieDoComprador(context)).toBeUndefined()
})

test(`${TENTATIVAS_POR_CODIGO} códigos errados invalidam o código: o certo, depois, é recusado com o mesmo aviso`, async ({
  page,
  context,
}) => {
  const email = novoEmail('cinco-erros')
  const codigo = await pedirCodigo(page, email)

  for (let i = 1; i <= TENTATIVAS_POR_CODIGO; i++) await codigoRecusado(page, codigoErrado(codigo, i))
  // A 6ª tentativa, com o código certo, também é recusada.
  await codigoRecusado(page, codigo)
  expect(await cookieDoComprador(context)).toBeUndefined()
  expect(await codigosNoBanco(email)).toEqual([])
  expect(await compradorNoBanco(email)).toBeUndefined()
})

test('4 códigos errados ainda deixam o certo entrar', async ({ page }) => {
  const email = novoEmail('quatro-erros')
  const codigo = await pedirCodigo(page, email)

  for (let i = 1; i < TENTATIVAS_POR_CODIGO; i++) await codigoRecusado(page, codigoErrado(codigo, i))
  await campoDoCodigo(page).fill(codigo)
  await botaoEntrar(page).click()
  await expect(page).toHaveURL(new RegExp(`${ROTA_MINHA_CONTA}$`))
  await expect(avisoDosIngressos(page)).toBeVisible()
})

test('código vencido: o certo é recusado com o mesmo aviso', async ({ page, context }) => {
  const email = novoEmail('vencido')
  const codigo = await pedirCodigo(page, email)
  const [registro] = await codigosNoBanco(email)
  await payload.update({
    collection: COLECAO_CODIGOS_DE_ENTRADA,
    id: registro.id,
    data: { expiraEm: new Date(Date.now() - 1_000).toISOString() },
    overrideAccess: true,
  })

  await codigoRecusado(page, codigo)
  expect(await cookieDoComprador(context)).toBeUndefined()
  expect(await compradorNoBanco(email)).toBeUndefined()
})

test('código com espaços (colado do e-mail) entra; código incompleto pede os 6 dígitos sem gastar tentativa', async ({ page }) => {
  const email = novoEmail('espacos')
  const codigo = await pedirCodigo(page, email)

  // O navegador barra o incompleto pelo pattern do campo: nada é enviado.
  await campoDoCodigo(page).fill('123')
  await botaoEntrar(page).click()
  expect(await campoDoCodigo(page).evaluate((el) => (el as HTMLInputElement).validity.patternMismatch)).toBe(true)
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
  expect((await codigosNoBanco(email))[0].tentativas).toBe(0)

  await campoDoCodigo(page).fill(` ${codigo.slice(0, 3)} ${codigo.slice(3)} `)
  await botaoEntrar(page).click()
  await expect(page).toHaveURL(new RegExp(`${ROTA_MINHA_CONTA}$`))
})

test('usar outro e-mail volta para o pedido com o e-mail no campo', async ({ page }) => {
  const email = novoEmail('outro-email')
  await pedirCodigo(page, email)
  await page.getByRole('button', { name: TEXTOS_ENTRAR.botaoOutroEmail, exact: true }).click()

  await expect(campoDoCodigo(page)).toHaveCount(0)
  await expect(mensagemDoPedido(page)).toHaveCount(0)
  await expect(page.getByLabel(TEXTOS_ENTRAR.rotuloEmail)).toHaveValue(email)
  await expect(page.getByLabel(TEXTOS_ENTRAR.rotuloEmail)).toBeFocused()
})

test('tela de Sair que falhou: aviso em português, a sessão continua, e o Sair de novo encerra tudo', async ({ page, context }) => {
  const email = novoEmail('sair-falhou')
  const { token } = await entrar(page, email)
  const comprador = await compradorNoBanco(email)

  // É para onde o Sair volta quando não consegue apagar a sessão no banco
  // (a falha do banco em si fica no teste unitário da rota).
  await page.goto(ROTA_MINHA_CONTA_SAIR_FALHOU)
  const aviso = page.getByRole('alert').filter({ hasText: MENSAGEM_SAIR_FALHOU })
  await expect(aviso).toHaveText(MENSAGEM_SAIR_FALHOU)
  await expect(page.getByRole('main')).toContainText(`${TEXTOS_MINHA_CONTA.logadoComo} ${email}`)
  expect((await cookieDoComprador(context))?.value).toBe(token)
  expect(await sessoesNoBanco({ comprador: { equals: comprador.id } })).toHaveLength(1)

  // O botão continua lá; desta vez a sessão sai do banco e do navegador.
  await page.getByRole('button', { name: TEXTOS_MINHA_CONTA.botaoSair, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
  expect(await cookieDoComprador(context)).toBeUndefined()
  expect(await sessoesNoBanco({ comprador: { equals: comprador.id } })).toEqual([])

  // Sem sessão, o endereço com o aviso também vai para /entrar.
  await page.goto(ROTA_MINHA_CONTA_SAIR_FALHOU)
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
})

test('sem sessão, ou com cookie inventado, /minha-conta vai para /entrar', async ({ page, context, baseURL }) => {
  await page.goto(ROTA_MINHA_CONTA)
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
  await expect(page.getByLabel(TEXTOS_ENTRAR.rotuloEmail)).toBeVisible()

  for (const valor of [randomBytes(32).toString('base64url'), 'x', 'a'.repeat(43)]) {
    await context.addCookies([{ name: NOME_DO_COOKIE_DO_COMPRADOR, value: valor, url: baseURL! }])
    await page.goto(ROTA_MINHA_CONTA)
    await expect(page, valor).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
    await expect(linkDaConta(page)).toHaveText(LINK_DA_CONTA.visitante.label)
  }
})

test('a sessão do comprador não abre o /admin, a /portaria nem a API do painel', async ({ page, context }) => {
  const email = novoEmail('sem-painel')
  await entrar(page, email)
  const { request } = context

  // A API vê um visitante: sem usuário, e as coleções fechadas seguem fechadas.
  expect((await (await request.get('/api/users/me')).json()).user).toBeNull()
  for (const colecao of ['users', COLECAO_COMPRADORES, COLECAO_SESSOES_DE_COMPRADOR, COLECAO_CODIGOS_DE_ENTRADA]) {
    expect((await request.get(`/api/${colecao}`)).status(), colecao).toBe(403)
  }

  await page.goto('/portaria')
  await expect(page).toHaveURL(/\/portaria\/entrar$/)

  await page.goto('/admin')
  await expect(page).toHaveURL(/\/admin\/login/)
  await expect(page.locator('input[name="password"]')).toBeVisible({ timeout: 30_000 })
})

test('o admin apaga o comprador: a sessão dele acaba junto', async ({ page, playwright, baseURL }) => {
  const email = novoEmail('apagado')
  await entrar(page, email)
  const comprador = await compradorNoBanco(email)
  expect(await sessoesNoBanco({ comprador: { equals: comprador.id } })).toHaveLength(1)

  const admin = { email: `e2e-conta-admin-${suffix}@example.com`, password: senhaForte() }
  usuarios.push((await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })).id)
  const comAdmin = await playwright.request.newContext({ baseURL })
  try {
    expect((await comAdmin.post('/api/users/login', { data: admin })).status()).toBe(200)
    expect((await comAdmin.delete(`/api/${COLECAO_COMPRADORES}/${comprador.id}`)).status()).toBe(200)
  } finally {
    await comAdmin.dispose()
  }

  expect(await sessoesNoBanco({ comprador: { equals: comprador.id } })).toEqual([])
  await page.goto(ROTA_MINHA_CONTA)
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
})

test('no celular (360 px), o campo do código e /minha-conta cabem sem rolar para os lados', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  // E-mail comprido: a parte antes do @ tem 64 caracteres, o máximo aceito.
  const email = novoEmail(`celular-${'x'.repeat(37)}`)
  expect(email.indexOf('@')).toBe(64)

  const codigo = await pedirCodigo(page, email)
  await semRolagemHorizontal(page)
  await codigoRecusado(page, codigoErrado(codigo))
  await semRolagemHorizontal(page)

  await campoDoCodigo(page).fill(codigo)
  await botaoEntrar(page).click()
  await expect(page).toHaveURL(new RegExp(`${ROTA_MINHA_CONTA}$`))
  await expect(avisoDosIngressos(page)).toBeVisible()
  await semRolagemHorizontal(page)
})

// Campo do código no corpo multipart da Server Action de confirmação.
const CODIGO_NO_CORPO = /(name="[^"]*codigo"\r\n\r\n)\d{6}/

/**
 * Captura a chamada da Server Action de confirmação sem deixá-la chegar ao
 * servidor (nenhuma tentativa gasta) e devolve uma função que a repete com
 * outro código, como faria quem chama a ação direto, várias vezes ao mesmo
 * tempo. Sem seguir o redirecionamento: a resposta traz o Set-Cookie.
 */
async function capturarConfirmacao(page: Page, codigoDigitado: string) {
  let capturada: { headers: Record<string, string>; corpo: string } | undefined
  const rota = new RegExp(`${ROTA_ENTRAR}$`)
  await page.route(rota, async (route) => {
    const req = route.request()
    if (req.method() !== 'POST' || !req.headers()['next-action']) return route.continue()
    const h = req.headers()
    capturada = {
      headers: {
        'next-action': h['next-action'],
        'content-type': h['content-type'],
        accept: h['accept'] ?? 'text/x-component',
        'next-router-state-tree': h['next-router-state-tree'] ?? '',
      },
      corpo: req.postData() ?? '',
    }
    await route.abort()
  })
  await campoDoCodigo(page).fill(codigoDigitado)
  await botaoEntrar(page).click()
  await expect.poll(() => capturada).toBeDefined()
  await page.unroute(rota)
  await expect(avisoDoCodigo(page)).toHaveText(MENSAGEM_PEDIDO_SEM_CONEXAO)
  const { headers, corpo } = capturada!
  expect(corpo).toMatch(CODIGO_NO_CORPO)
  return async (codigo: string) => {
    const resposta = await page.request.post(ROTA_ENTRAR, {
      headers,
      data: Buffer.from(corpo.replace(CODIGO_NO_CORPO, `$1${codigo}`)),
      maxRedirects: 0,
    })
    expect(resposta.status()).toBeLessThan(500)
    return resposta.headersArray().some((h) => h.name.toLowerCase() === 'set-cookie' && h.value.startsWith(`${NOME_DO_COOKIE_DO_COMPRADOR}=`))
  }
}

async function compradoresComEmail(email: string) {
  const { totalDocs } = await payload.count({ collection: COLECAO_COMPRADORES, where: { email: { equals: email } }, overrideAccess: true })
  return totalDocs
}

test('códigos errados enviados ao mesmo tempo: nunca passam de 5 tentativas, e o certo depois é recusado', async ({ page, context }) => {
  const email = novoEmail('erros-simultaneos')
  const codigo = await pedirCodigo(page, email)
  const confirmar = await capturarConfirmacao(page, codigoErrado(codigo))
  expect((await codigosNoBanco(email))[0].tentativas).toBe(0)

  // 10 palpites errados de uma vez: se a soma das tentativas não fosse um
  // único passo no banco, algumas se perderiam e o código continuaria valendo.
  const entrou = await Promise.all(Array.from({ length: 10 }, (_, i) => confirmar(codigoErrado(codigo, i + 1))))
  expect(entrou.filter(Boolean)).toEqual([])
  expect(await codigosNoBanco(email)).toEqual([])

  await codigoRecusado(page, codigo)
  expect(await cookieDoComprador(context)).toBeUndefined()
  expect(await compradorNoBanco(email)).toBeUndefined()
})

test('o código certo enviado várias vezes ao mesmo tempo abre uma única sessão, também na 5ª tentativa', async ({ page, context }) => {
  for (const tentativasAntes of [0, TENTATIVAS_POR_CODIGO - 1]) {
    await context.clearCookies()
    const email = novoEmail(`certo-simultaneo-${tentativasAntes}`)
    const codigo = await pedirCodigo(page, email)
    const confirmar = await capturarConfirmacao(page, codigoErrado(codigo))
    const [registro] = await codigosNoBanco(email)
    await payload.update({
      collection: COLECAO_CODIGOS_DE_ENTRADA,
      id: registro.id,
      data: { tentativas: tentativasAntes },
      overrideAccess: true,
    })

    const entrou = await Promise.all(Array.from({ length: 10 }, () => confirmar(codigo)))
    expect(entrou.filter(Boolean), `tentativas antes: ${tentativasAntes}`).toHaveLength(1)
    expect(await compradoresComEmail(email)).toBe(1)
    const comprador = await compradorNoBanco(email)
    expect(await sessoesNoBanco({ comprador: { equals: comprador.id } })).toHaveLength(1)
    expect(await codigosNoBanco(email)).toEqual([])

    // A sessão que abriu é a do cookie que ficou no navegador.
    await page.goto(ROTA_MINHA_CONTA)
    await expect(page.getByRole('main')).toContainText(`${TEXTOS_MINHA_CONTA.logadoComo} ${email}`)
  }
})

test('sem conexão ao confirmar: aviso em português, nenhuma tentativa gasta, e o código entra quando a internet volta', async ({
  page,
  context,
}) => {
  const email = novoEmail('sem-conexao')
  const codigo = await pedirCodigo(page, email)

  await context.setOffline(true)
  await campoDoCodigo(page).fill(codigo)
  await botaoEntrar(page).click()
  await expect(avisoDoCodigo(page)).toHaveText(MENSAGEM_PEDIDO_SEM_CONEXAO)
  await expect(botaoEntrar(page)).toBeEnabled()
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
  expect((await codigosNoBanco(email))[0].tentativas).toBe(0)
  expect(await cookieDoComprador(context)).toBeUndefined()

  await context.setOffline(false)
  await campoDoCodigo(page).fill(codigo)
  await botaoEntrar(page).click()
  await expect(page).toHaveURL(new RegExp(`${ROTA_MINHA_CONTA}$`))
  await expect(avisoDosIngressos(page)).toBeVisible()
})

test('erro do servidor ao confirmar: aviso em português, sem sessão, e o mesmo código entra depois', async ({ page, context }) => {
  const email = novoEmail('erro-servidor')
  const codigo = await pedirCodigo(page, email)

  const rota = new RegExp(`${ROTA_ENTRAR}$`)
  await page.route(rota, (route) =>
    route.request().method() === 'POST' ? route.fulfill({ status: 500, body: 'Internal Server Error' }) : route.continue(),
  )
  await campoDoCodigo(page).fill(codigo)
  await botaoEntrar(page).click()
  await expect(avisoDoCodigo(page)).toHaveText(MENSAGEM_CONFIRMACAO_FALHOU)
  await expect(botaoEntrar(page)).toBeEnabled()
  expect(await cookieDoComprador(context)).toBeUndefined()
  await page.unroute(rota)

  await campoDoCodigo(page).fill(codigo)
  await botaoEntrar(page).click()
  await expect(page).toHaveURL(new RegExp(`${ROTA_MINHA_CONTA}$`))
})

test('Sair com o banco recusando apagar a sessão: aviso, a sessão e o cookie continuam, e o Sair seguinte encerra', async ({
  page,
  context,
}) => {
  const email = novoEmail('sair-banco-falha')
  const { token } = await entrar(page, email)
  const comprador = await compradorNoBanco(email)
  const id = Number(comprador.id)
  expect(Number.isInteger(id)).toBe(true)

  // Um gatilho no banco recusa apagar as sessões só deste comprador: o DELETE
  // do Sair falha de verdade, sem mexer nos outros testes.
  const banco = (payload.db as unknown as PostgresAdapter).drizzle
  const nome = `e2e_sair_recusado_${suffix}`
  await banco.execute(
    sql.raw(
      `CREATE FUNCTION ${nome}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.comprador_id = ${id} THEN RAISE EXCEPTION 'e2e: sair recusado'; END IF; RETURN OLD; END $$`,
    ),
  )
  try {
    await banco.execute(sql.raw(`CREATE TRIGGER ${nome} BEFORE DELETE ON sessoes_de_comprador FOR EACH ROW EXECUTE FUNCTION ${nome}()`))

    await page.getByRole('button', { name: TEXTOS_MINHA_CONTA.botaoSair, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`${ROTA_MINHA_CONTA_SAIR_FALHOU.replace('?', '\\?')}$`))
    await expect(page.getByRole('alert').filter({ hasText: MENSAGEM_SAIR_FALHOU })).toHaveText(MENSAGEM_SAIR_FALHOU)
    await expect(page.getByRole('main')).toContainText(`${TEXTOS_MINHA_CONTA.logadoComo} ${email}`)
    expect((await cookieDoComprador(context))?.value).toBe(token)
    expect(await sessoesNoBanco({ comprador: { equals: comprador.id } })).toHaveLength(1)
    await expect(linkDaConta(page)).toHaveText(LINK_DA_CONTA.comprador.label)
  } finally {
    await banco.execute(sql.raw(`DROP TRIGGER IF EXISTS ${nome} ON sessoes_de_comprador`))
    await banco.execute(sql.raw(`DROP FUNCTION IF EXISTS ${nome}()`))
  }

  // Com o banco de volta, o mesmo botão encerra tudo.
  await page.getByRole('button', { name: TEXTOS_MINHA_CONTA.botaoSair, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
  expect(await cookieDoComprador(context)).toBeUndefined()
  expect(await sessoesNoBanco({ comprador: { equals: comprador.id } })).toEqual([])
})

test('Sair só por POST: abrir /minha-conta/sair por um link não encerra a sessão', async ({ page }) => {
  const email = novoEmail('sair-get')
  await entrar(page, email)
  const comprador = await compradorNoBanco(email)

  const resposta = await page.request.get('/minha-conta/sair', { maxRedirects: 0 })
  expect(resposta.status()).toBe(405)
  expect(await sessoesNoBanco({ comprador: { equals: comprador.id } })).toHaveLength(1)
  await page.reload()
  await expect(avisoDosIngressos(page)).toBeVisible()
})

test('dois aparelhos: cada um tem a sua sessão, Sair num não derruba o outro, e o topo de quem não entrou mostra Entrar', async ({
  page,
  browser,
  baseURL,
}) => {
  const email = novoEmail('dois-aparelhos')
  const { token } = await entrar(page, email)
  const primeiroAcesso = (await compradorNoBanco(email)).ultimoAcesso!

  // O segundo aparelho pede outro código sem esperar os 60 s (o limite já foi
  // testado na #62).
  await payload.db.deleteMany({
    collection: COLECAO_PEDIDOS_DE_CODIGO,
    where: { chave: { equals: chaveDoLimiteDoEmail(email, chave) } },
  })
  const outro = await browser.newContext({ baseURL })
  const visitante = await browser.newContext({ baseURL })
  try {
    const pagina = await outro.newPage()
    const { token: outroToken } = await entrar(pagina, email)
    expect(outroToken).not.toBe(token)

    const comprador = await compradorNoBanco(email)
    expect(await compradoresComEmail(email)).toBe(1)
    expect(new Date(comprador.ultimoAcesso!).getTime()).toBeGreaterThan(new Date(primeiroAcesso).getTime())
    expect(await sessoesNoBanco({ comprador: { equals: comprador.id } })).toHaveLength(2)

    // Nas páginas do site, o topo segue quem está em cada navegador.
    for (const rota of ['/', '/contato']) {
      await page.goto(rota)
      await expect(linkDaConta(page)).toHaveText(LINK_DA_CONTA.comprador.label)
      const anonima = await visitante.newPage()
      await anonima.goto(rota)
      await expect(linkDaConta(anonima)).toHaveText(LINK_DA_CONTA.visitante.label)
      await anonima.close()
    }

    await page.goto(ROTA_MINHA_CONTA)
    await page.getByRole('button', { name: TEXTOS_MINHA_CONTA.botaoSair, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
    expect(await sessoesNoBanco({ comprador: { equals: comprador.id } })).toHaveLength(1)

    await pagina.reload()
    await expect(pagina).toHaveURL(new RegExp(`${ROTA_MINHA_CONTA}$`))
    await expect(avisoDosIngressos(pagina)).toBeVisible()
  } finally {
    await outro.close()
    await visitante.close()
  }
})

test('sessão vencida no banco: recarregar /minha-conta leva para /entrar, e o topo volta a mostrar Entrar', async ({ page }) => {
  const email = novoEmail('sessao-vencida')
  await entrar(page, email)
  const comprador = await compradorNoBanco(email)

  // Recarregar com a sessão válida continua na conta.
  await page.reload()
  await expect(avisoDosIngressos(page)).toBeVisible()

  const [sessao] = await sessoesNoBanco({ comprador: { equals: comprador.id } })
  await payload.update({
    collection: COLECAO_SESSOES_DE_COMPRADOR,
    id: sessao.id,
    data: { expiraEm: new Date(Date.now() - 1_000).toISOString() },
    overrideAccess: true,
  })
  await page.reload()
  await expect(page).toHaveURL(new RegExp(`${ROTA_ENTRAR}$`))
  await expect(linkDaConta(page)).toHaveText(LINK_DA_CONTA.visitante.label)
})
