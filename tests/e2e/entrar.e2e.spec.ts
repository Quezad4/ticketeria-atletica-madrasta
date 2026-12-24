import { expect, type Page, test } from '@playwright/test'
import { randomBytes, randomInt } from 'crypto'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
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
  MENSAGEM_PEDIDO_FALHOU,
  MENSAGEM_PEDIDO_SEM_CONEXAO,
  PEDIDOS_POR_JANELA,
  ROTA_ENTRAR,
  TEXTOS_ENTRAR,
  VALIDADE_DO_CODIGO_MS,
} from '../../src/lib/codigo-de-entrada'
import { resolverPastaLocal } from '../../src/lib/email'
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

/**
 * Pede o código e espera a resposta na tela. Se a tela já estiver no campo do
 * código, de um pedido aceito antes (issue #63), volta para o e-mail.
 */
async function pedir(page: Page, email: string) {
  const outroEmail = page.getByRole('button', { name: TEXTOS_ENTRAR.botaoOutroEmail, exact: true })
  if (await outroEmail.isVisible()) {
    await outroEmail.click()
    await expect(mensagem(page)).toHaveCount(0)
  }
  const anterior = (await mensagem(page).count()) ? await mensagem(page).textContent() : null
  await page.getByLabel(TEXTOS_ENTRAR.rotuloEmail).fill(email)
  await botao(page).click()
  // A resposta troca a mensagem (ou a mostra pela primeira vez).
  await expect(mensagem(page)).toBeVisible()
  if (anterior !== null) await expect(mensagem(page)).not.toHaveText(anterior)
  // Terminado o envio: o botão volta a ficar ativo, ou a tela passa para o
  // campo do código, se o pedido foi aceito.
  const pronto = botao(page).or(page.getByLabel(TEXTOS_ENTRAR.rotuloCodigo))
  await expect(pronto).toBeVisible()
  await expect(pronto).toBeEnabled()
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

test('ação chamada direto com a<fulana@example.com>: e-mail inválido, nada gravado e nada enviado (issue #76)', async ({
  page,
}) => {
  // O campo type=email do navegador barra esse endereço, mas qualquer um
  // chama a Server Action direto. Aqui o navegador envia um e-mail válido, e
  // a requisição da ação sai com o endereço trocado antes de chegar ao
  // servidor, como num fetch montado à mão.
  const ip = novoIp()
  const digitado = novoEmail('troca')
  const alvo = novoEmail('alvo')
  const enviado = `a<${alvo}>`
  let trocou = false
  await page.route('**/entrar', async (route) => {
    const requisicao = route.request()
    const corpo = requisicao.postData()
    if (requisicao.method() !== 'POST' || !requisicao.headers()['next-action'] || !corpo?.includes(digitado)) {
      return route.continue()
    }
    trocou = true
    await route.continue({ postData: corpo.replaceAll(digitado, enviado) })
  })
  await abrirEntrar(page, ip)

  expect(await pedir(page, digitado)).toBe(MENSAGEM_EMAIL_INVALIDO)
  expect(trocou, 'a requisição da ação saiu com a<…>').toBe(true)
  await expect(mensagem(page)).toHaveAttribute('role', 'alert')

  // Nenhum pedido, nenhum código e nenhum e-mail, para nenhuma das formas.
  expect(await pedidosNoBanco(alvo, ip)).toEqual({ email: 0, ip: 0 })
  expect(await pedidosNoBanco(digitado, ip)).toEqual({ email: 0, ip: 0 })
  expect(await codigosNoBanco(alvo)).toEqual([])
  expect(await codigosNoBanco(enviado)).toEqual([])
  for (const para of [alvo, enviado, digitado]) expect(await emailsPara(para), para).toEqual([])
})

test('com "+": o código vai para o endereço digitado, e o intervalo de 60 s vale para a caixa sem o "+" (issue #76)', async ({
  page,
}) => {
  const caixa = `e2e-entrar-mais-${suffix}`
  const [mais1, mais2] = [`${caixa}+1@example.com`, `${caixa}+2@example.com`]
  emails.push(mais1, mais2)

  await abrirEntrar(page, novoIp())
  expect(await pedir(page, mais1)).toBe(mensagemDeCodigoEnviado(mais1))
  const { codigo } = await codigoRecebido(mais1)
  const [registro] = await codigosNoBanco(mais1)
  expect(codigoConfere({ ...registro, expiraEm: new Date(registro.expiraEm) }, mais1, codigo, new Date(), chave)).toBe(true)

  // De outro IP, o mesmo endereço com outro "+" espera o intervalo.
  await abrirEntrar(page, novoIp())
  expect(await pedir(page, mais2)).toMatch(/^Você pediu códigos demais em pouco tempo\. Aguarde (\d{1,2} segundos?|1 minuto) para pedir um novo código\.$/)
  expect(await emailsPara(mais2)).toEqual([])
  expect(await codigosNoBanco(mais2)).toEqual([])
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

  // E-mail comprido na resposta: a mensagem quebra a linha. A parte antes do
  // @ tem 64 caracteres, o máximo aceito (issue #76).
  const email = novoEmail(`celular-${'x'.repeat(36)}`)
  expect(email.indexOf('@')).toBe(64)
  expect(await pedir(page, email)).toBe(mensagemDeCodigoEnviado(email))
  await semRolagemHorizontal(page)
  expect(await pedir(page, email)).toContain('Aguarde')
  await semRolagemHorizontal(page)
})

/** Quantos pedidos estão guardados para o e-mail e para o IP. */
async function pedidosNoBanco(email: string, ip: string) {
  const contar = async (chaveDoPedido: string) =>
    (await payload.count({ collection: COLECAO_PEDIDOS_DE_CODIGO, where: { chave: { equals: chaveDoPedido } }, overrideAccess: true }))
      .totalDocs
  return { email: await contar(chaveDoLimiteDoEmail(email, chave)), ip: await contar(chaveDoLimiteDoIp(ip, chave)) }
}

test('com o envio falhando: aviso em português, nada fica no banco, e o pedido seguinte segue na hora', async ({ page }) => {
  // Troca a pasta local por um arquivo com o mesmo nome, como no
  // email.e2e.spec.ts: a gravação do e-mail falha no servidor. Os e-mails que
  // já estavam na pasta voltam logo depois do pedido.
  const email = novoEmail('envio-falhou')
  const ip = novoIp()
  await abrirEntrar(page, ip)
  const pasta = resolverPastaLocal()
  const guardada = `${pasta}.guardada-entrar-${suffix}`
  await mkdir(pasta, { recursive: true, mode: 0o700 })
  await rename(pasta, guardada)
  await writeFile(pasta, 'não é uma pasta')
  try {
    expect(await pedir(page, email)).toBe(MENSAGEM_PEDIDO_FALHOU)
  } finally {
    await rm(pasta, { force: true })
    await rename(guardada, pasta)
  }
  await expect(mensagem(page)).toHaveAttribute('role', 'alert')
  await expect(page.getByLabel(TEXTOS_ENTRAR.rotuloEmail)).toHaveValue(email)

  // O código e os pedidos deste envio foram desfeitos.
  expect(await codigosNoBanco(email)).toEqual([])
  expect(await pedidosNoBanco(email, ip)).toEqual({ email: 0, ip: 0 })
  expect(await emailsPara(email)).toEqual([])

  // Sem esperar os 60 s, o novo pedido segue e o código chega.
  expect(await pedir(page, email)).toBe(mensagemDeCodigoEnviado(email))
  const { codigo } = await codigoRecebido(email)
  const [registro] = await codigosNoBanco(email)
  expect(codigoConfere({ ...registro, expiraEm: new Date(registro.expiraEm) }, email, codigo, new Date(), chave)).toBe(true)
})

test('sem conexão: aviso em português, o e-mail fica no campo, e nada é enviado', async ({ page, context }) => {
  const email = novoEmail('sem-conexao')
  const ip = novoIp()
  await abrirEntrar(page, ip)
  await expect(botao(page)).toBeEnabled()
  await page.getByLabel(TEXTOS_ENTRAR.rotuloEmail).fill(email)

  await context.setOffline(true)
  try {
    await botao(page).click()
    await expect(mensagem(page)).toHaveText(MENSAGEM_PEDIDO_SEM_CONEXAO)
    await expect(mensagem(page)).toHaveAttribute('role', 'alert')
    await expect(page.getByLabel(TEXTOS_ENTRAR.rotuloEmail)).toHaveValue(email)
    await expect(botao(page)).toBeEnabled()
  } finally {
    await context.setOffline(false)
  }
  expect(await emailsPara(email)).toEqual([])
  expect(await pedidosNoBanco(email, ip)).toEqual({ email: 0, ip: 0 })

  // Com a conexão de volta, o mesmo formulário envia.
  expect(await pedir(page, email)).toBe(mensagemDeCodigoEnviado(email))
  await codigoRecebido(email)
})

test('recarregar depois do pedido: a tela volta limpa, e o intervalo de 60 s continua valendo', async ({ page }) => {
  const email = novoEmail('recarregar')
  await abrirEntrar(page, novoIp())
  expect(await pedir(page, email)).toBe(mensagemDeCodigoEnviado(email))
  await codigoRecebido(email)

  await page.reload()
  await expect(mensagem(page)).toHaveCount(0)
  await expect(page.getByLabel(TEXTOS_ENTRAR.rotuloEmail)).toHaveValue('')
  await expect(botao(page)).toBeEnabled()

  expect(await pedir(page, email)).toMatch(/Aguarde (\d{1,2} segundos?|1 minuto) para pedir um novo código\.$/)
  expect(await emailsPara(email)).toHaveLength(1)
})

test('pedidos ao mesmo tempo para o mesmo e-mail: no máximo um código sai, e é o do banco', async ({ context }) => {
  const email = novoEmail('ao-mesmo-tempo')
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': novoIp() })
  const paginas = await Promise.all([1, 2, 3].map(() => context.newPage()))
  for (const pagina of paginas) {
    await pagina.goto(ROTA_ENTRAR)
    await expect(botao(pagina)).toBeEnabled()
    await pagina.getByLabel(TEXTOS_ENTRAR.rotuloEmail).fill(email)
  }

  await Promise.all(paginas.map((pagina) => botao(pagina).click()))
  const respostas = await Promise.all(
    paginas.map(async (pagina) => {
      await expect(mensagem(pagina)).toBeVisible()
      return (await mensagem(pagina).textContent()) ?? ''
    }),
  )
  const enviados = respostas.filter((texto) => texto === mensagemDeCodigoEnviado(email))
  for (const texto of respostas) {
    if (texto !== mensagemDeCodigoEnviado(email)) expect(texto).toMatch(/^Você pediu códigos demais em pouco tempo\. Aguarde /)
  }
  expect(enviados.length).toBeLessThanOrEqual(1)

  // Cada resposta só chega depois do envio: os e-mails já estão na pasta.
  const recebidos = await emailsPara(email)
  expect(recebidos).toHaveLength(enviados.length)
  const registros = await codigosNoBanco(email)
  expect(registros).toHaveLength(enviados.length)
  if (enviados.length) {
    const { codigo } = await codigoRecebido(email)
    const registro = { ...registros[0], expiraEm: new Date(registros[0].expiraEm) }
    expect(codigoConfere(registro, email, codigo, new Date(), chave)).toBe(true)
  }
})

test('compradores: a portaria e quem não entrou não leem; o admin não edita, mas apaga', async ({ playwright, baseURL }) => {
  const email = novoEmail('comprador-acesso')
  const id = (await payload.create({ collection: COLECAO_COMPRADORES, data: { email } })).id
  compradores.push(id)
  const portaria = { email: `e2e-entrar-portaria-${suffix}@example.com`, password: senhaForte() }
  const admin = { email: `e2e-entrar-admin2-${suffix}@example.com`, password: senhaForte() }
  usuarios.push((await payload.create({ collection: 'users', data: { ...portaria, papel: 'portaria' } })).id)
  usuarios.push((await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })).id)

  const anonimo = await playwright.request.newContext({ baseURL })
  const comPortaria = await playwright.request.newContext({ baseURL })
  const comAdmin = await playwright.request.newContext({ baseURL })
  try {
    expect((await comPortaria.post('/api/users/login', { data: portaria })).status()).toBe(200)
    expect((await comAdmin.post('/api/users/login', { data: admin })).status()).toBe(200)

    for (const [quem, contexto] of [
      ['anônimo', anonimo],
      ['portaria', comPortaria],
    ] as const) {
      expect((await contexto.get(`/api/${COLECAO_COMPRADORES}`)).status(), quem).toBe(403)
      expect((await contexto.get(`/api/${COLECAO_COMPRADORES}/${id}`)).status(), quem).toBe(403)
      expect((await contexto.patch(`/api/${COLECAO_COMPRADORES}/${id}`, { data: { email: novoEmail('trocado') } })).status(), quem).toBe(403)
      expect((await contexto.delete(`/api/${COLECAO_COMPRADORES}/${id}`)).status(), quem).toBe(403)
      // Pelo GraphQL, os compradores também não saem, e as coleções internas nem existem.
      const grafo = await contexto.post('/api/graphql', { data: { query: '{ Compradores { docs { email } } }' } })
      expect(JSON.stringify(await grafo.json()), quem).not.toContain(email)
    }
    for (const consulta of ['{ CodigosDeEntrada { docs { codigoHash } } }', '{ PedidosDeCodigo { docs { chave } } }']) {
      const grafo = await comAdmin.post('/api/graphql', { data: { query: consulta } })
      const corpo = await grafo.json()
      expect(corpo.errors?.length, consulta).toBeGreaterThan(0)
      expect(corpo.data ?? null, consulta).toBeNull()
    }

    // O admin não troca o e-mail de um comprador, mas pode apagá-lo (pedido de exclusão de dados).
    expect((await comAdmin.patch(`/api/${COLECAO_COMPRADORES}/${id}`, { data: { email: novoEmail('trocado-admin') } })).status()).toBe(403)
    expect((await payload.findByID({ collection: COLECAO_COMPRADORES, id, overrideAccess: true })).email).toBe(email)
    expect((await comAdmin.delete(`/api/${COLECAO_COMPRADORES}/${id}`)).status()).toBe(200)
    expect((await payload.count({ collection: COLECAO_COMPRADORES, where: { id: { equals: id } } })).totalDocs).toBe(0)
  } finally {
    await Promise.all([anonimo.dispose(), comPortaria.dispose(), comAdmin.dispose()])
  }
})

test('ação chamada direto com cada formato da issue #76: e-mail inválido, e os recusados não gastam o limite do IP', async ({ page }) => {
  // Como no teste do a<…>: o navegador envia um e-mail válido, e a requisição
  // da Server Action sai com o endereço trocado. Seis recusas seguidas do
  // mesmo IP, mais que os 5 pedidos por hora: se contassem, o pedido válido do
  // fim esperaria.
  const ip = novoIp()
  const alvo = novoEmail('formatos-alvo')
  const [local, dominio] = alvo.split('@')
  const formatos = [
    `a<${alvo}>`,
    `${local}>@${dominio}`,
    `${local},beltrana@${dominio}`,
    `"${local}"@${dominio}`,
    `${alvo}.`,
    `${local}-ção@${dominio}`,
  ]
  let troca: { de: string; para: string } | null = null
  let trocas = 0
  await page.route('**/entrar', async (route) => {
    const requisicao = route.request()
    const corpo = requisicao.postData()
    if (!troca || requisicao.method() !== 'POST' || !requisicao.headers()['next-action'] || !corpo?.includes(troca.de)) {
      return route.continue()
    }
    trocas++
    await route.continue({ postData: corpo.replaceAll(troca.de, troca.para) })
  })

  for (const [i, formato] of formatos.entries()) {
    const digitado = novoEmail(`formatos-${i}`)
    troca = { de: digitado, para: formato }
    await abrirEntrar(page, ip)
    expect(await pedir(page, digitado), formato).toBe(MENSAGEM_EMAIL_INVALIDO)
    expect(trocas, formato).toBe(i + 1)
    expect(await emailsPara(formato), formato).toEqual([])
    expect(await emailsPara(digitado), formato).toEqual([])
  }
  expect(await pedidosNoBanco(alvo, ip)).toEqual({ email: 0, ip: 0 })
  expect(await codigosNoBanco(alvo)).toEqual([])

  // O endereço comum, do mesmo IP, recebe o código na hora.
  troca = null
  await abrirEntrar(page, ip)
  expect(await pedir(page, alvo)).toBe(mensagemDeCodigoEnviado(alvo))
  await codigoRecebido(alvo)
})

test('pela tela: formatos que o navegador deixa passar e o servidor recusa mostram o aviso (issue #76)', async ({ page }) => {
  // O type=email do navegador aceita estes endereços; quem barra é o servidor.
  const casos = [
    `e2e-entrar..pontos-${suffix}@example.com`,
    `.e2e-entrar-ponto-${suffix}@example.com`,
    `e2e-entrar-ip-${suffix}@192.168.0.1`,
    `e2e-entrar-sem-ponto-${suffix}@localhost`,
    `e2e-entrar-apostrofo'${suffix}@example.com`,
  ]
  const ip = novoIp()
  for (const email of casos) {
    await abrirEntrar(page, ip)
    expect(await pedir(page, email), email).toBe(MENSAGEM_EMAIL_INVALIDO)
    await expect(mensagem(page)).toHaveAttribute('role', 'alert')
    await expect(page.getByLabel(TEXTOS_ENTRAR.rotuloEmail)).toHaveValue(email)
    expect(await emailsPara(email), email).toEqual([])
  }
  expect((await pedidosNoBanco(casos[0], ip)).ip).toBe(0)
})
