import { expect, type Page, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { LOGIN_TENTATIVAS_MAXIMAS } from '../../src/collections/Users'
import {
  MENSAGEM_LOGIN_RECUSADO,
  MENSAGEM_SEM_CONEXAO,
  ROTA_PORTARIA,
  ROTA_PORTARIA_ENTRAR,
  TEXTOS_PORTARIA,
} from '../../src/lib/portaria'
import config from '../../src/payload.config'

// Login e página da portaria (issue #60).
//
// Cria usuários temporários pela Local API do Payload (no banco do seu .env)
// e apaga todos no fim. O bloqueio vale por usuário, então o teste dele usa
// um usuário só dele e não atrapalha os outros specs.

const suffix = randomBytes(4).toString('hex')
const senhaForte = () => randomBytes(18).toString('base64url')
const COOKIE = 'payload-token'

let payload: Payload
const criados: (number | string)[] = []

test.beforeAll(async ({ request }) => {
  // Faz o servidor subir o Payload antes da Local API deste processo.
  expect((await request.get('/api/users')).status()).toBe(403)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config, key: 'e2e-portaria' })
})

test.afterAll(async () => {
  if (!payload || criados.length === 0) return
  await payload.delete({
    collection: 'payload-locked-documents',
    where: { 'user.value': { in: criados } },
    overrideAccess: true,
  })
  await payload.delete({ collection: 'users', where: { id: { in: criados } } })
})

async function novoUsuario(nome: string, papel: 'admin' | 'portaria') {
  const usuario = { email: `e2e-portaria-${nome}-${suffix}@example.com`, password: senhaForte() }
  criados.push((await payload.create({ collection: 'users', data: { ...usuario, papel } })).id)
  return usuario
}

const tituloDaPortaria = (page: Page) => page.getByRole('heading', { level: 1, name: TEXTOS_PORTARIA.titulo, exact: true })
const avisoDaFase5 = (page: Page) => page.getByText(TEXTOS_PORTARIA.checkinEmBreve)
// O Next também tem um role="alert" (o aviso de troca de página); o do login tem id.
const erroDoLogin = (page: Page) => page.locator('#erro-login[role="alert"]').filter({ hasText: MENSAGEM_LOGIN_RECUSADO })

async function tentarEntrar(page: Page, email: string, password: string) {
  await page.getByLabel(TEXTOS_PORTARIA.rotuloEmail).fill(email)
  await page.getByLabel(TEXTOS_PORTARIA.rotuloSenha).fill(password)
  await page.getByRole('button', { name: TEXTOS_PORTARIA.botaoEntrar, exact: true }).click()
}

async function entrar(page: Page, usuario: { email: string; password: string }) {
  await page.goto(ROTA_PORTARIA_ENTRAR)
  await tentarEntrar(page, usuario.email, usuario.password)
  await expect(page).toHaveURL(new RegExp(`${ROTA_PORTARIA}$`))
  await expect(avisoDaFase5(page)).toBeVisible()
}

async function cookieDaSessao(page: Page) {
  return (await page.context().cookies()).find((c) => c.name === COOKIE)
}

/**
 * O cookie de sessão autentica a portaria e os admins (PR #70). É sempre
 * HttpOnly e SameSite=Lax. No CI, os testes rodam contra o build de produção
 * (scripts/e2e-server.mjs), em que ele sai com Secure; fora do CI, contra o
 * next dev, em que fica sem Secure para entrar por http na máquina.
 */
async function conferirCookieDaSessao(page: Page) {
  const cookie = await cookieDaSessao(page)
  expect(cookie, 'cookie de sessão').toBeDefined()
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', secure: Boolean(process.env.CI) })
}

/** A página não rola para os lados (cabe na largura da tela). */
async function semRolagemHorizontal(page: Page) {
  const { rolagem, largura } = await page.evaluate(() => ({
    rolagem: document.documentElement.scrollWidth,
    largura: document.documentElement.clientWidth,
  }))
  expect(rolagem).toBeLessThanOrEqual(largura)
}

test('sem sessão, /portaria vai para o login, em português e fora dos buscadores', async ({ page }) => {
  const resposta = await page.goto(ROTA_PORTARIA)
  await expect(page).toHaveURL(new RegExp(`${ROTA_PORTARIA_ENTRAR}$`))
  expect(resposta?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1, name: TEXTOS_PORTARIA.tituloEntrar })).toBeVisible()
  await expect(avisoDaFase5(page)).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect(page).toHaveTitle('Entrar na portaria | Atlética Madrasta')
  // No layout do site (header e footer) e com noindex.
  await expect(page.locator('header')).toBeVisible()
  await expect(page.locator('footer')).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
})

test('portaria entra, vê a página e sai; voltar não mostra a página', async ({ page, request }) => {
  const usuario = await novoUsuario('entra-sai', 'portaria')
  await entrar(page, usuario)

  await expect(tituloDaPortaria(page)).toBeVisible()
  await expect(page.getByText(usuario.email)).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
  await conferirCookieDaSessao(page)
  const token = (await cookieDaSessao(page))?.value
  expect(token).toBeTruthy()

  // Já logado, o login manda direto para a página da portaria.
  await page.goto(ROTA_PORTARIA_ENTRAR)
  await expect(page).toHaveURL(new RegExp(`${ROTA_PORTARIA}$`))
  await expect(avisoDaFase5(page)).toBeVisible()

  await page.getByRole('button', { name: TEXTOS_PORTARIA.botaoSair, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`${ROTA_PORTARIA_ENTRAR}$`))
  await expect(page.getByLabel(TEXTOS_PORTARIA.rotuloEmail)).toBeVisible()
  expect(await cookieDaSessao(page)).toBeUndefined()

  // O botão voltar do navegador não mostra a página da portaria.
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`${ROTA_PORTARIA_ENTRAR}$`))
  await expect(page.getByLabel(TEXTOS_PORTARIA.rotuloEmail)).toBeVisible()
  await expect(avisoDaFase5(page)).toHaveCount(0)

  // A sessão acabou no servidor: o token antigo não vale mais.
  const comTokenAntigo = await request.get('/api/users/me', { headers: { Authorization: `JWT ${token}` } })
  expect((await comTokenAntigo.json()).user).toBeNull()
  await page.goto(ROTA_PORTARIA)
  await expect(page).toHaveURL(new RegExp(`${ROTA_PORTARIA_ENTRAR}$`))
})

test('admin também entra na página da portaria', async ({ page }) => {
  const usuario = await novoUsuario('admin', 'admin')
  await entrar(page, usuario)
  await expect(page.getByText(usuario.email)).toBeVisible()
  await conferirCookieDaSessao(page)
})

test('senha errada e e-mail que não existe são recusados com a mesma mensagem', async ({ page }) => {
  const usuario = await novoUsuario('senha-errada', 'portaria')
  await page.goto(ROTA_PORTARIA_ENTRAR)

  await tentarEntrar(page, usuario.email, `${usuario.password}x`)
  await expect(erroDoLogin(page)).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`${ROTA_PORTARIA_ENTRAR}$`))
  expect(await cookieDaSessao(page)).toBeUndefined()
  // O e-mail fica preenchido para tentar de novo; a senha não.
  await expect(page.getByLabel(TEXTOS_PORTARIA.rotuloEmail)).toHaveValue(usuario.email)
  const comSenhaErrada = await page.locator('#erro-login').textContent()

  await page.goto(ROTA_PORTARIA_ENTRAR)
  await tentarEntrar(page, `e2e-portaria-ninguem-${suffix}@example.com`, senhaForte())
  await expect(erroDoLogin(page)).toBeVisible()
  expect(await page.locator('#erro-login').textContent()).toBe(comSenhaErrada)
  expect(await cookieDaSessao(page)).toBeUndefined()
  await expect(page.getByText(/incorrect|locked/i)).toHaveCount(0)
})

test('depois de 5 senhas erradas, nem a senha certa entra, com a mesma mensagem', async ({ page }) => {
  const usuario = await novoUsuario('bloqueio', 'portaria')
  await page.goto(ROTA_PORTARIA_ENTRAR)

  for (let tentativa = 1; tentativa <= LOGIN_TENTATIVAS_MAXIMAS; tentativa++) {
    await tentarEntrar(page, usuario.email, `errada-${tentativa}-${senhaForte()}`)
    await expect(erroDoLogin(page)).toBeVisible()
    // Espera a resposta antes da próxima tentativa (o botão volta a "Entrar").
    await expect(page.getByRole('button', { name: TEXTOS_PORTARIA.botaoEntrar, exact: true })).toBeEnabled()
  }
  const [bloqueado] = (
    await payload.find({ collection: 'users', where: { email: { equals: usuario.email } }, showHiddenFields: true })
  ).docs
  expect(bloqueado.loginAttempts).toBe(LOGIN_TENTATIVAS_MAXIMAS)
  expect(new Date(bloqueado.lockUntil ?? 0).getTime()).toBeGreaterThan(Date.now())

  await tentarEntrar(page, usuario.email, usuario.password)
  await expect(erroDoLogin(page)).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`${ROTA_PORTARIA_ENTRAR}$`))
  expect(await cookieDaSessao(page)).toBeUndefined()
})

// QA do #70: o bloqueio é o mesmo contador do painel (critério "vale igual ao
// painel"), não um bloqueio só da portaria. Vale nos dois sentidos.
test('o bloqueio da portaria e o do painel são o mesmo, nos dois sentidos', async ({ page, request }) => {
  const bloqueadoNaPortaria = await novoUsuario('bloqueio-portaria-painel', 'portaria')
  await page.goto(ROTA_PORTARIA_ENTRAR)
  for (let tentativa = 1; tentativa <= LOGIN_TENTATIVAS_MAXIMAS; tentativa++) {
    await tentarEntrar(page, bloqueadoNaPortaria.email, `errada-${tentativa}-${senhaForte()}`)
    await expect(erroDoLogin(page)).toBeVisible()
    await expect(page.getByRole('button', { name: TEXTOS_PORTARIA.botaoEntrar, exact: true })).toBeEnabled()
  }
  // O login do painel (/api/users/login) recusa a senha certa.
  expect((await request.post('/api/users/login', { data: bloqueadoNaPortaria })).status()).toBe(401)

  const bloqueadoNoPainel = await novoUsuario('bloqueio-painel-portaria', 'portaria')
  for (let tentativa = 1; tentativa <= LOGIN_TENTATIVAS_MAXIMAS; tentativa++) {
    const resposta = await request.post('/api/users/login', {
      data: { email: bloqueadoNoPainel.email, password: `errada-${tentativa}-${senhaForte()}` },
    })
    expect(resposta.status()).toBe(401)
  }
  // A portaria recusa a senha certa, com a mesma mensagem e sem sessão.
  await page.goto(ROTA_PORTARIA_ENTRAR)
  await tentarEntrar(page, bloqueadoNoPainel.email, bloqueadoNoPainel.password)
  await expect(erroDoLogin(page)).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`${ROTA_PORTARIA_ENTRAR}$`))
  expect(await cookieDaSessao(page)).toBeUndefined()
})

test('sem internet, o login continua na tela, avisa em português e mantém o e-mail', async ({ page, context }) => {
  // QA do PR #70: antes, a tela trocava pela página de erro do Next, em
  // inglês e fora do layout, e o e-mail digitado se perdia.
  const usuario = await novoUsuario('sem-internet', 'portaria')
  await page.goto(ROTA_PORTARIA_ENTRAR)
  await page.getByLabel(TEXTOS_PORTARIA.rotuloEmail).fill(usuario.email)
  await page.getByLabel(TEXTOS_PORTARIA.rotuloSenha).fill(usuario.password)

  await context.setOffline(true)
  await page.getByRole('button', { name: TEXTOS_PORTARIA.botaoEntrar, exact: true }).click()

  await expect(page.locator('#erro-login[role="alert"]')).toHaveText(MENSAGEM_SEM_CONEXAO)
  await expect(page).toHaveURL(new RegExp(`${ROTA_PORTARIA_ENTRAR}$`))
  await expect(page.getByRole('heading', { level: 1, name: TEXTOS_PORTARIA.tituloEntrar })).toBeVisible()
  await expect(page.locator('header')).toBeVisible()
  await expect(page.locator('footer')).toBeVisible()
  await expect(page.getByText(/couldn.t load|Reload/i)).toHaveCount(0)
  await expect(page.getByLabel(TEXTOS_PORTARIA.rotuloEmail)).toHaveValue(usuario.email)
  await expect(page.getByLabel(TEXTOS_PORTARIA.rotuloSenha)).toHaveValue('')
  await expect(page.getByRole('button', { name: TEXTOS_PORTARIA.botaoEntrar, exact: true })).toBeEnabled()
  expect(await cookieDaSessao(page)).toBeUndefined()

  // Com a internet de volta, basta digitar a senha e entrar.
  await context.setOffline(false)
  await page.getByLabel(TEXTOS_PORTARIA.rotuloSenha).fill(usuario.password)
  await page.getByRole('button', { name: TEXTOS_PORTARIA.botaoEntrar, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`${ROTA_PORTARIA}$`))
  await expect(avisoDaFase5(page)).toBeVisible()
})

test('no celular (360 px), o login e a página cabem sem rolar para os lados', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const usuario = await novoUsuario('celular', 'portaria')

  await page.goto(ROTA_PORTARIA_ENTRAR)
  await expect(page.getByLabel(TEXTOS_PORTARIA.rotuloSenha)).toBeVisible()
  await semRolagemHorizontal(page)

  await tentarEntrar(page, usuario.email, usuario.password)
  await expect(avisoDaFase5(page)).toBeVisible()
  await expect(page.getByRole('button', { name: TEXTOS_PORTARIA.botaoSair, exact: true })).toBeVisible()
  await semRolagemHorizontal(page)
})

test('o site público não tem link para a portaria', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('a[href*="/portaria"]')).toHaveCount(0)
})

test('sair só aceita POST', async ({ request }) => {
  const resposta = await request.get('/portaria/sair', { maxRedirects: 0 })
  expect(resposta.status()).toBe(405)
})
