import { expect, type Page, test } from '@playwright/test'
import { randomBytes, randomInt } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { COLECAO_COMPRADORES } from '../../src/collections/Compradores'
import { COLECAO_CODIGOS_DE_ENTRADA, COLECAO_PEDIDOS_DE_CODIGO } from '../../src/collections/EntradaDoComprador'
import {
  chaveDaEntrada,
  chaveDoLimiteDoEmail,
  chaveDoLimiteDoIp,
  codigoConfere,
  hashDoEmail,
  JANELA_DO_LIMITE_MS,
  mensagemDeCodigoEnviado,
  MENSAGEM_EMAIL_INVALIDO,
  PEDIDOS_POR_JANELA,
  ROTA_ENTRAR,
  TEXTOS_ENTRAR,
  VALIDADE_DO_CODIGO_MS,
} from '../../src/lib/codigo-de-entrada'
import config from '../../src/payload.config'
import { apagarEmailsPara, emailsPara } from './emails'

// Pedido do código de entrada do comprador em /entrar (issue #62).
//
// O código chega pelo envio da #61 e o teste o lê na pasta local de e-mails.
// Cada teste usa e-mails e um IP só dele (o cabeçalho x-forwarded-for, que o
// site lê como IP de quem pediu), para os limites de um não atrapalharem os
// outros. Os pedidos, códigos, compradores, usuários e e-mails criados saem
// no fim.
//
// Roda no projeto chromium-entrar, depois do projeto chromium: o teste de
// falha de gravação do email.e2e.spec.ts troca a pasta de e-mails por um
// arquivo por alguns instantes, e os envios daqui não podem cair nesse
// intervalo.

const suffix = randomBytes(4).toString('hex')
const senhaForte = () => randomBytes(18).toString('base64url')
const chave = chaveDaEntrada(process.env)

let payload: Payload
const emails: string[] = []
const ips: string[] = []
const usuarios: (number | string)[] = []
const compradores: (number | string)[] = []

test.beforeAll(async ({ request }) => {
  // Faz o servidor subir o Payload antes da Local API deste processo.
  expect((await request.get('/api/users')).status()).toBe(403)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config, key: 'e2e-entrar' })
})

test.afterAll(async () => {
  if (!payload) return
  for (const email of emails) await apagarEmailsPara(email)
  const chaves = [...emails.map((e) => chaveDoLimiteDoEmail(e, chave)), ...ips.map((ip) => chaveDoLimiteDoIp(ip, chave))]
  if (chaves.length) {
    await payload.db.deleteMany({ collection: COLECAO_PEDIDOS_DE_CODIGO, where: { chave: { in: chaves } } })
  }
  if (emails.length) {
    await payload.db.deleteMany({
      collection: COLECAO_CODIGOS_DE_ENTRADA,
      where: { emailHash: { in: emails.map((e) => hashDoEmail(e, chave)) } },
    })
  }
  if (compradores.length) {
    await payload.delete({ collection: COLECAO_COMPRADORES, where: { id: { in: compradores } }, overrideAccess: true })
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
  const email = `e2e-entrar-${nome}-${suffix}@example.com`
  emails.push(email)
  return email
}

/** IP de teste (faixa reservada para testes, 198.18.0.0/15), só deste teste. */
function novoIp() {
  const ip = `198.18.${randomInt(0, 256)}.${randomInt(1, 255)}`
  if (ips.includes(ip)) return novoIp()
  ips.push(ip)
  return ip
}

async function abrirEntrar(page: Page, ip: string) {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': ip })
  await page.goto(ROTA_ENTRAR)
}

const mensagem = (page: Page) => page.locator('#mensagem-do-pedido')
const botao = (page: Page) => page.getByRole('button', { name: TEXTOS_ENTRAR.botaoPedir, exact: true })

/** Pede o código e espera a resposta na tela. */
async function pedir(page: Page, email: string) {
  const anterior = (await mensagem(page).count()) ? await mensagem(page).textContent() : null
  await page.getByLabel(TEXTOS_ENTRAR.rotuloEmail).fill(email)
  await botao(page).click()
  await expect(botao(page)).toBeEnabled()
  // A resposta troca a mensagem (ou a mostra pela primeira vez).
  await expect(mensagem(page)).toBeVisible()
  if (anterior !== null) await expect(mensagem(page)).not.toHaveText(anterior)
  return (await mensagem(page).textContent()) ?? ''
}

/** Código de 6 dígitos do e-mail mais recente para o endereço. */
async function codigoRecebido(email: string, quantos = 1) {
  await expect.poll(async () => (await emailsPara(email)).length, { timeout: 10_000 }).toBe(quantos)
  const recebido = (await emailsPara(email)).at(-1)!
  const codigo = /^(\d{6})$/m.exec(recebido.texto ?? '')?.[1]
  expect(codigo, 'o e-mail traz um código de 6 dígitos').toBeTruthy()
  return { codigo: codigo!, recebido }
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

/** Leva os pedidos já feitos para o e-mail `ms` para trás, como se o tempo tivesse passado. */
async function envelhecerPedidos(email: string, ms: number) {
  const { docs } = await payload.find({
    collection: COLECAO_PEDIDOS_DE_CODIGO,
    where: { chave: { equals: chaveDoLimiteDoEmail(email, chave) } },
    overrideAccess: true,
    pagination: false,
  })
  for (const doc of docs) {
    await payload.update({
      collection: COLECAO_PEDIDOS_DE_CODIGO,
      id: doc.id,
      data: { pedidoEm: new Date(new Date(doc.pedidoEm).getTime() - ms).toISOString() },
      overrideAccess: true,
    })
  }
}

/** A página não rola para os lados (cabe na largura da tela). */
async function semRolagemHorizontal(page: Page) {
  const { rolagem, largura } = await page.evaluate(() => ({
    rolagem: document.documentElement.scrollWidth,
    largura: document.documentElement.clientWidth,
  }))
  expect(rolagem).toBeLessThanOrEqual(largura)
}

test('/entrar: campo de e-mail em português, no layout do site', async ({ page }) => {
  const resposta = await page.goto(ROTA_ENTRAR)
  expect(resposta?.status()).toBe(200)
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect(page).toHaveTitle('Entrar | Atlética Madrasta')
  await expect(page.getByRole('heading', { level: 1, name: TEXTOS_ENTRAR.titulo, exact: true })).toBeVisible()
  await expect(page.getByLabel(TEXTOS_ENTRAR.rotuloEmail)).toHaveAttribute('type', 'email')
  await expect(botao(page)).toBeEnabled()
  await expect(page.locator('header')).toBeVisible()
  await expect(page.locator('footer')).toBeVisible()
})

test('pedido de código: o e-mail chega com 6 dígitos, e o banco guarda só o hash, válido por 10 minutos', async ({
  page,
}) => {
  const email = novoEmail('pedido')
  await abrirEntrar(page, novoIp())
  const antes = Date.now()

  expect(await pedir(page, email)).toBe(mensagemDeCodigoEnviado(email))
  await expect(mensagem(page)).toHaveAttribute('role', 'status')

  const { codigo, recebido } = await codigoRecebido(email)
  expect(recebido.para).toBe(email)
  expect(recebido.assunto).not.toContain(codigo)

  const [registro, ...outros] = await codigosNoBanco(email)
  expect(outros).toEqual([])
  expect(JSON.stringify(registro)).not.toContain(codigo)
  expect(JSON.stringify(registro)).not.toContain(email)
  const expiraEm = new Date(registro.expiraEm)
  expect(expiraEm.getTime()).toBeGreaterThanOrEqual(antes + VALIDADE_DO_CODIGO_MS - 1_000)
  expect(expiraEm.getTime()).toBeLessThanOrEqual(Date.now() + VALIDADE_DO_CODIGO_MS)
  expect(codigoConfere({ ...registro, expiraEm }, email, codigo, new Date(), chave)).toBe(true)

  // Pedir um código não cria comprador: o registro nasce na confirmação (#63).
  expect((await payload.count({ collection: COLECAO_COMPRADORES, where: { email: { equals: email } } })).totalDocs).toBe(0)
})

test('a resposta é a mesma para um comprador já cadastrado e para um e-mail novo', async ({ page }) => {
  const cadastrado = novoEmail('cadastrado')
  const novo = novoEmail('novo')
  compradores.push((await payload.create({ collection: COLECAO_COMPRADORES, data: { email: cadastrado } })).id)
  await abrirEntrar(page, novoIp())

  const paraCadastrado = await pedir(page, cadastrado)
  const paraNovo = await pedir(page, novo)
  expect(paraCadastrado.replace(cadastrado, '<email>')).toBe(paraNovo.replace(novo, '<email>'))
  expect(paraNovo).toBe(mensagemDeCodigoEnviado(novo))

  // Os dois recebem o código.
  await codigoRecebido(cadastrado)
  await codigoRecebido(novo)
})

test('novo pedido antes de 60 s: aviso com a espera; depois dele, só o último código vale', async ({ page }) => {
  const email = novoEmail('intervalo')
  await abrirEntrar(page, novoIp())
  await pedir(page, email)
  const primeiro = await codigoRecebido(email)

  const aviso = await pedir(page, email)
  expect(aviso).toMatch(/^Você pediu códigos demais em pouco tempo\. Aguarde (\d{1,2} segundos?|1 minuto) para pedir um novo código\.$/)
  await expect(mensagem(page)).toHaveAttribute('role', 'alert')
  await expect(page.getByLabel(TEXTOS_ENTRAR.rotuloEmail)).toHaveValue(email)
  // Nenhum e-mail novo.
  expect(await emailsPara(email)).toHaveLength(1)

  // Passados os 60 s, o novo pedido segue e troca o código.
  await envelhecerPedidos(email, 61_000)
  expect(await pedir(page, email)).toBe(mensagemDeCodigoEnviado(email))
  const segundo = await codigoRecebido(email, 2)

  const registros = await codigosNoBanco(email)
  expect(registros).toHaveLength(1)
  const registro = { ...registros[0], expiraEm: new Date(registros[0].expiraEm) }
  expect(codigoConfere(registro, email, segundo.codigo, new Date(), chave)).toBe(true)
  if (primeiro.codigo !== segundo.codigo) {
    expect(codigoConfere(registro, email, primeiro.codigo, new Date(), chave)).toBe(false)
  }
})

test('no máximo 5 pedidos por hora para o mesmo e-mail', async ({ page }) => {
  const email = novoEmail('limite-email')
  // Cinco pedidos de outros IPs, há 10 minutos.
  const dezMinutosAtras = new Date(Date.now() - 10 * 60_000).toISOString()
  for (let i = 0; i < PEDIDOS_POR_JANELA; i++) {
    await payload.create({
      collection: COLECAO_PEDIDOS_DE_CODIGO,
      data: { chave: chaveDoLimiteDoEmail(email, chave), pedidoEm: dezMinutosAtras },
      overrideAccess: true,
    })
  }
  await abrirEntrar(page, novoIp())

  expect(await pedir(page, email)).toBe(
    'Você pediu códigos demais em pouco tempo. Aguarde 50 minutos para pedir um novo código.',
  )
  expect(await emailsPara(email)).toEqual([])
})

test('no máximo 5 pedidos por hora para o mesmo IP, com e-mails diferentes', async ({ page }) => {
  const ip = novoIp()
  await abrirEntrar(page, ip)
  for (let i = 0; i < PEDIDOS_POR_JANELA; i++) {
    const email = novoEmail(`limite-ip-${i}`)
    expect(await pedir(page, email)).toBe(mensagemDeCodigoEnviado(email))
  }

  const sexto = novoEmail('limite-ip-sexto')
  const minutos = Math.round(JANELA_DO_LIMITE_MS / 60_000)
  expect(await pedir(page, sexto)).toMatch(new RegExp(`Aguarde (${minutos}|${minutos - 1}) minutos para pedir um novo código\\.$`))
  expect(await emailsPara(sexto)).toEqual([])

  // De outro IP, o mesmo e-mail passa.
  await abrirEntrar(page, novoIp())
  expect(await pedir(page, sexto)).toBe(mensagemDeCodigoEnviado(sexto))
  await codigoRecebido(sexto)
})

test('e-mail inválido mostra o aviso em português e não envia nada', async ({ page }) => {
  await abrirEntrar(page, novoIp())
  // O campo type=email do navegador barra "sem arroba"; "nome@dominio" sem
  // ponto passa por ele e é recusado pelo servidor.
  const email = `e2e-entrar-invalido-${suffix}@example`
  expect(await pedir(page, email)).toBe(MENSAGEM_EMAIL_INVALIDO)
  await expect(mensagem(page)).toHaveAttribute('role', 'alert')
  expect(await emailsPara(email)).toEqual([])
})

test('o admin não vê nem edita os códigos e os pedidos, e não cria compradores', async ({ page, request }) => {
  const admin = { email: `e2e-entrar-admin-${suffix}@example.com`, password: senhaForte() }
  usuarios.push((await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })).id)
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  for (const colecao of [COLECAO_CODIGOS_DE_ENTRADA, COLECAO_PEDIDOS_DE_CODIGO]) {
    expect((await request.get(`/api/${colecao}`)).status(), colecao).toBe(403)
    expect((await request.post(`/api/${colecao}`, { data: { chave: 'x', emailHash: 'x' } })).status(), colecao).toBe(403)
    expect((await request.delete(`/api/${colecao}?where[id][exists]=true`)).status(), colecao).toBe(403)
  }
  // Os compradores: o admin lê, mas não cria.
  expect((await request.get(`/api/${COLECAO_COMPRADORES}`)).status()).toBe(200)
  expect((await request.post(`/api/${COLECAO_COMPRADORES}`, { data: { email: novoEmail('pela-api') } })).status()).toBe(403)

  // No painel, as coleções internas não aparecem no menu nem abrem.
  const estado = await request.storageState()
  await page.context().addCookies(estado.cookies)
  await page.goto('/admin')
  await expect(page.locator('nav').getByRole('link', { name: 'Compradores' })).toBeVisible({ timeout: 30_000 })
  await expect(page.locator(`a[href*="/admin/collections/${COLECAO_CODIGOS_DE_ENTRADA}"]`)).toHaveCount(0)
  await expect(page.locator(`a[href*="/admin/collections/${COLECAO_PEDIDOS_DE_CODIGO}"]`)).toHaveCount(0)
  for (const colecao of [COLECAO_CODIGOS_DE_ENTRADA, COLECAO_PEDIDOS_DE_CODIGO]) {
    await page.goto(`/admin/collections/${colecao}`)
    await expect(page.locator('table')).toHaveCount(0)
    await expect(page.getByText(/não encontrad|not found/i).first()).toBeVisible({ timeout: 30_000 })
  }
})

test('no celular (360 px), /entrar e as respostas cabem sem rolar para os lados', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await abrirEntrar(page, novoIp())
  await expect(botao(page)).toBeVisible()
  await semRolagemHorizontal(page)

  // E-mail comprido na resposta: a mensagem quebra a linha.
  const email = novoEmail(`celular-${'x'.repeat(40)}`)
  expect(await pedir(page, email)).toBe(mensagemDeCodigoEnviado(email))
  await semRolagemHorizontal(page)
  expect(await pedir(page, email)).toContain('Aguarde')
  await semRolagemHorizontal(page)
})
