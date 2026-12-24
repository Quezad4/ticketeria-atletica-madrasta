import { expect, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { getPayload, type Payload } from 'payload'

import { resolverConfigDeEmail, resolverPastaLocal } from '../../src/lib/email'
import config from '../../src/payload.config'
import { apagarEmailsPara, emailsPara } from './emails'

// Envio de e-mail com destino local (issue #61). O "esqueci minha senha" do
// painel é um e-mail que o próprio Payload envia; ele passa pelo ponto único
// de envio (src/lib/email.ts) e vira um arquivo na pasta local, sem sair do
// computador. Aqui ele serve só de exemplo de envio real pelo servidor.
//
// Usa um usuário temporário (Local API do Payload, no banco do seu .env) e
// apaga o usuário e os e-mails dele no fim.

const SLUG = 'users'
const suffix = randomBytes(4).toString('hex')
const senhaForte = () => randomBytes(18).toString('base64url')

const usuario = { email: `e2e-email-${suffix}@example.com`, password: senhaForte() }
const semConta = `e2e-email-sem-conta-${suffix}@example.com`
// O Payload aceita um pedido de nova senha por usuário a cada 15 s
// (forgotPassword.minRequestInterval); dentro desse intervalo, ele responde
// igual e nem tenta enviar. Por isso, cada teste que envia usa o seu usuário.
const usuarioFalha = { email: `e2e-email-falha-${suffix}@example.com`, password: senhaForte() }
const usuarioPainel = { email: `e2e-email-painel-${suffix}@example.com`, password: senhaForte() }

let payload: Payload
const ids: (number | string)[] = []

test.beforeAll(async ({ request }) => {
  // Faz o servidor subir o Payload antes da Local API deste processo.
  expect((await request.get('/api/users')).status()).toBe(403)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config, key: 'e2e-email' })
  for (const dados of [usuario, usuarioFalha, usuarioPainel]) {
    ids.push((await payload.create({ collection: SLUG, data: { ...dados, papel: 'portaria' } })).id)
  }
})

test.afterAll(async () => {
  for (const email of [usuario.email, usuarioFalha.email, usuarioPainel.email, semConta]) await apagarEmailsPara(email)
  for (const id of ids) await payload.delete({ collection: SLUG, id })
})

/** Token de redefinição guardado no banco: o Payload o grava logo antes de enviar o e-mail. */
async function tokenNoBanco(email: string) {
  const { docs } = await payload.find({
    collection: SLUG,
    where: { email: { equals: email } },
    showHiddenFields: true,
    overrideAccess: true,
  })
  return (docs[0] as { resetPasswordToken?: string | null } | undefined)?.resetPasswordToken ?? null
}

test('o e-mail enviado pelo servidor fica na pasta local, e o e2e lê e usa o link', async ({ request }) => {
  const pedido = await request.post(`/api/${SLUG}/forgot-password`, { data: { email: usuario.email } })
  expect(pedido.status()).toBe(200)

  // O servidor só responde depois de gravar o e-mail; a espera curta é folga.
  await expect.poll(async () => (await emailsPara(usuario.email)).length, { timeout: 10_000 }).toBe(1)
  const [email] = await emailsPara(usuario.email)

  expect(email.de).toBe(resolverConfigDeEmail(process.env).remetente)
  expect(email.assunto.trim()).not.toBe('')
  const token = /\/admin\/reset\/([^"'\s<]+)/.exec(email.html ?? '')?.[1]
  expect(token, 'o e-mail traz o link de redefinição').toBeTruthy()

  // O link do e-mail funciona: redefine a senha e o login com a nova passa.
  const nova = senhaForte()
  expect((await request.post(`/api/${SLUG}/reset-password`, { data: { token, password: nova } })).status()).toBe(200)
  expect((await request.post(`/api/${SLUG}/login`, { data: { email: usuario.email, password: nova } })).status()).toBe(200)
})

test('pedido para e-mail sem conta responde igual e não grava e-mail', async ({ request }) => {
  const pedido = await request.post(`/api/${SLUG}/forgot-password`, { data: { email: semConta } })
  expect(pedido.status()).toBe(200)
  expect(await emailsPara(semConta)).toEqual([])
})

test('com a gravação falhando, a resposta para conta existente é igual à de conta inexistente', async ({ request }) => {
  // Troca a pasta local por um arquivo com o mesmo nome: a gravação do e-mail
  // falha no servidor. Os e-mails que já estavam na pasta voltam no fim.
  // Os outros specs que enviam e-mail (entrar.e2e.spec.ts) rodam em outro
  // projeto do playwright.config.ts, depois deste, e nunca neste intervalo.
  const pasta = resolverPastaLocal()
  const antes = (await emailsPara(usuarioFalha.email)).length
  const tokenAntes = await tokenNoBanco(usuarioFalha.email)
  const guardada = `${pasta}.guardada-${suffix}`
  await mkdir(pasta, { recursive: true, mode: 0o700 })
  await rename(pasta, guardada)
  await writeFile(pasta, 'não é uma pasta')
  try {
    const comConta = await request.post(`/api/${SLUG}/forgot-password`, { data: { email: usuarioFalha.email } })
    const semContaResposta = await request.post(`/api/${SLUG}/forgot-password`, { data: { email: semConta } })

    expect(comConta.status()).toBe(200)
    expect(semContaResposta.status()).toBe(comConta.status())
    expect(await comConta.json()).toEqual(await semContaResposta.json())
    expect(comConta.headers()['content-type']).toBe(semContaResposta.headers()['content-type'])
    expect((await stat(pasta)).isFile()).toBe(true)
    // O Payload chegou ao envio (e não parou no intervalo entre pedidos): um
    // token novo foi gravado, e o e-mail com ele não foi.
    const tokenDepois = await tokenNoBanco(usuarioFalha.email)
    expect(tokenDepois, 'o servidor tentou enviar o e-mail').toBeTruthy()
    expect(tokenDepois, 'o servidor tentou enviar o e-mail').not.toBe(tokenAntes)
  } finally {
    await rm(pasta, { force: true })
    await rename(guardada, pasta)
  }
  // A falha não deixou e-mail para trás.
  expect(await emailsPara(usuarioFalha.email)).toHaveLength(antes)
})

test('painel: "Esqueceu sua senha?" grava o e-mail, e o link dele redefine a senha pelo navegador', async ({
  page,
  request,
}) => {
  // No build de produção, a tela chega antes de o React assumir o formulário
  // (hidratação): repete o preenchimento até sair o pedido com o e-mail.
  await page.goto('/admin/forgot')
  const campo = page.locator('input[name="email"]')
  await expect(async () => {
    await campo.fill('')
    await campo.fill(usuarioPainel.email)
    const resposta = page.waitForResponse(
      (res) => new URL(res.url()).pathname === `/api/${SLUG}/forgot-password` && res.request().method() === 'POST',
      { timeout: 5_000 },
    )
    await page.locator('button[type="submit"]').click()
    expect((await resposta).status()).toBe(200)
  }).toPass({ timeout: 30_000 })

  await expect.poll(async () => (await emailsPara(usuarioPainel.email)).length, { timeout: 10_000 }).toBe(1)
  const [email] = await emailsPara(usuarioPainel.email)
  const link = /href="([^"]*\/admin\/reset\/[^"]+)"/.exec(email.html ?? '')?.[1]
  expect(link, 'o e-mail traz o link de redefinição').toBeTruthy()

  // Abre o link do e-mail e define a senha nova na tela do painel.
  await page.goto(link!)
  const nova = senhaForte()
  await expect(async () => {
    for (const nome of ['password', 'confirm-password']) {
      await page.locator(`input[name="${nome}"]`).fill('')
      await page.locator(`input[name="${nome}"]`).fill(nova)
    }
    const resposta = page.waitForResponse(
      (res) => new URL(res.url()).pathname === `/api/${SLUG}/reset-password` && res.request().method() === 'POST',
      { timeout: 5_000 },
    )
    await page.locator('button[type="submit"]').click()
    expect((await resposta).status()).toBe(200)
  }).toPass({ timeout: 30_000 })

  // Sai da tela de redefinição já dentro do painel, e a senha nova vale.
  await expect(page).not.toHaveURL(/\/admin\/reset\//, { timeout: 15_000 })
  expect(
    (await request.post(`/api/${SLUG}/login`, { data: { email: usuarioPainel.email, password: nova } })).status(),
  ).toBe(200)
})
