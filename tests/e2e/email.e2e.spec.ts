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

let payload: Payload
let id: number | string | undefined

test.beforeAll(async ({ request }) => {
  // Faz o servidor subir o Payload antes da Local API deste processo.
  expect((await request.get('/api/users')).status()).toBe(403)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config, key: 'e2e-email' })
  id = (await payload.create({ collection: SLUG, data: { ...usuario, papel: 'portaria' } })).id
})

test.afterAll(async () => {
  await apagarEmailsPara(usuario.email)
  await apagarEmailsPara(semConta)
  if (id !== undefined) await payload.delete({ collection: SLUG, id })
})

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
  // Nenhum outro spec envia e-mail; se algum passar a enviar, ele precisa
  // rodar fora deste intervalo.
  const pasta = resolverPastaLocal()
  const antes = (await emailsPara(usuario.email)).length
  const guardada = `${pasta}.guardada-${suffix}`
  await mkdir(pasta, { recursive: true, mode: 0o700 })
  await rename(pasta, guardada)
  await writeFile(pasta, 'não é uma pasta')
  try {
    const comConta = await request.post(`/api/${SLUG}/forgot-password`, { data: { email: usuario.email } })
    const semContaResposta = await request.post(`/api/${SLUG}/forgot-password`, { data: { email: semConta } })

    expect(comConta.status()).toBe(200)
    expect(semContaResposta.status()).toBe(comConta.status())
    expect(await comConta.json()).toEqual(await semContaResposta.json())
    expect(comConta.headers()['content-type']).toBe(semContaResposta.headers()['content-type'])
    expect((await stat(pasta)).isFile()).toBe(true)
  } finally {
    await rm(pasta, { force: true })
    await rename(guardada, pasta)
  }
  // A falha não deixou e-mail para trás.
  expect(await emailsPara(usuario.email)).toHaveLength(antes)
})
