import { expect, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { mensagemMidiaInexistente } from '../../src/lib/midia'
import config from '../../src/payload.config'
import { idDeMidiaInexistente } from './midia'

// Modalidades (issue #12): modalidade cadastrada aparece na /modalidades, na
// ordem do campo ordem; visitante não altera nada.
//
// O teste usa a Local API do Payload (no banco do seu .env) para criar um
// usuário, uma imagem e modalidades temporárias. No fim, apaga tudo o que criou.

const SLUG = 'modalidades'

// PNG 1x1 válido, só para a imagem de teste.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const suffix = randomBytes(4).toString('hex')
const admin = {
  email: `e2e-modalidades-${suffix}@example.com`,
  password: randomBytes(18).toString('base64url'),
}

const nomes = {
  primeira: `Futsal E2E ${suffix}`,
  segunda: `Vôlei E2E ${suffix}`,
  semOrdem: `Xadrez E2E ${suffix}`,
  longa: `ModalidadeComNomeMuitoLongoSemEspaco${suffix}`,
}

test.describe.configure({ mode: 'serial' })

let payload: Payload
let userId: number | string | undefined
let mediaId: number | string | undefined
const ids: (number | string)[] = []

test.beforeAll(async ({ request }) => {
  // Faz o servidor de dev subir o Payload (e criar as tabelas) antes de a
  // Local API deste processo se conectar ao mesmo banco.
  expect((await request.get(`/api/${SLUG}`)).status()).toBe(200)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  // Chave própria no cache do getPayload: o destroy() do afterAll de outro
  // spec (ex.: diretoria) fecharia a instância padrão que este spec receberia
  // no mesmo processo do Playwright, como acontece com --workers=1 (padrão no CI).
  payload = await getPayload({ config, key: 'e2e-modalidades' })

  const user = await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })
  userId = user.id

  const media = await payload.create({
    collection: 'media',
    data: { alt: `Imagem de teste ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `modalidade-e2e-${suffix}.png`, size: PNG_1X1.length },
  })
  mediaId = media.id

  // Cadastradas fora de ordem de propósito: a página é que ordena.
  const modalidades = [
    { nome: nomes.semOrdem },
    { nome: nomes.segunda, ordem: 901 },
    { nome: nomes.primeira, ordem: 900, descricao: `Treinos às terças ${suffix}.`, imagem: media.id },
    { nome: nomes.longa, ordem: 902 },
  ]
  for (const data of modalidades) {
    const doc = await payload.create({ collection: SLUG, data })
    ids.push(doc.id)
  }
})

test.afterAll(async () => {
  if (!payload) return
  for (const id of ids) await payload.delete({ collection: SLUG, id })
  if (mediaId !== undefined) await payload.delete({ collection: 'media', id: mediaId })
  if (userId !== undefined) await payload.delete({ collection: 'users', id: userId })
  await payload.destroy()
})

test('visitante lê as Modalidades, mas não cria, edita nem exclui', async ({ request }) => {
  expect((await request.get(`/api/${SLUG}`)).status()).toBe(200)

  expect((await request.post(`/api/${SLUG}`, { data: { nome: `Invasor ${suffix}` } })).status()).toBe(403)

  const id = ids[0]
  expect((await request.patch(`/api/${SLUG}/${id}`, { data: { nome: 'Alterado' } })).status()).toBe(403)
  expect((await request.delete(`/api/${SLUG}/${id}`)).status()).toBe(403)

  expect((await payload.findByID({ collection: SLUG, id })).nome).toBe(nomes.semOrdem)
  expect((await payload.find({ collection: SLUG, where: { nome: { equals: `Invasor ${suffix}` } } })).totalDocs).toBe(0)
})

test('logado no /admin cadastra modalidade, e a ordem é validada', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const invalida = await request.post(`/api/${SLUG}`, { data: { nome: `Ordem Errada ${suffix}`, ordem: 1.5 } })
  expect(invalida.status()).toBe(400)
  expect(JSON.stringify(await invalida.json())).toContain('Informe um número inteiro de 0 a 999.')

  const valida = await request.post(`/api/${SLUG}`, { data: { nome: `Cadastro REST ${suffix}`, ordem: 999 } })
  expect(valida.status()).toBe(201)
  ids.push((await valida.json()).doc.id)
})

test('imagem com id de Mídia inexistente é recusada com 400 e mensagem clara', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)
  const inexistente = await idDeMidiaInexistente(payload, `modalidades-${suffix}`)
  const mensagem = mensagemMidiaInexistente([inexistente])

  const nome = `Imagem Inexistente ${suffix}`
  const criar = await request.post(`/api/${SLUG}`, { data: { nome, ordem: 999, imagem: inexistente } })
  if (criar.status() === 201) await payload.delete({ collection: SLUG, id: (await criar.json()).doc.id })
  expect(criar.status()).toBe(400)
  expect(JSON.stringify(await criar.json())).toContain(mensagem)
  expect((await payload.find({ collection: SLUG, where: { nome: { equals: nome } } })).totalDocs).toBe(0)

  const id = ids[0]
  const editar = await request.patch(`/api/${SLUG}/${id}`, { data: { imagem: inexistente } })
  expect(editar.status()).toBe(400)
  expect(JSON.stringify(await editar.json())).toContain(mensagem)
  expect((await payload.findByID({ collection: SLUG, id, depth: 0 })).imagem ?? null).toBeNull()

  // Com imagem que existe, o cadastro passa. Apaga na hora: a listagem dos
  // outros testes confere só as modalidades criadas no beforeAll.
  const valida = await request.post(`/api/${SLUG}`, { data: { nome: `Imagem Válida ${suffix}`, ordem: 999, imagem: mediaId } })
  expect(valida.status()).toBe(201)
  const validaId = (await valida.json()).doc.id
  try {
    expect((await payload.findByID({ collection: SLUG, id: validaId, depth: 0 })).imagem).toBe(mediaId)
  } finally {
    await payload.delete({ collection: SLUG, id: validaId })
  }
})

test('no painel, salvar uma modalidade com imagem continua funcionando', async ({ page }) => {
  // Modalidade própria, com imagem válida, apagada no fim deste teste.
  const { id } = await payload.create({
    collection: SLUG,
    data: { nome: `Para o Painel ${suffix}`, ordem: 999, imagem: mediaId as number },
  })
  try {
    await page.goto('/admin/login')
    await page.locator('input[name="email"]').fill(admin.email)
    await page.locator('input[name="password"]').fill(admin.password)
    await page.locator('button[type="submit"]').click()
    await expect(page).not.toHaveURL(/\/admin\/login/)

    await page.goto(`/admin/collections/${SLUG}/${id}`)
    const nome = `Salva no Painel ${suffix}`
    await page.locator('#field-nome').fill(nome)
    await page.locator('#action-save').click()
    await expect(page.getByText(/updated successfully|atualizad/i).first()).toBeVisible()

    const doc = await payload.findByID({ collection: SLUG, id, depth: 0 })
    expect(doc.nome).toBe(nome)
    expect(doc.imagem).toBe(mediaId)
  } finally {
    await payload.delete({ collection: SLUG, id })
  }
})

test('nome só com espaços é recusado', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const res = await request.post(`/api/${SLUG}`, { data: { nome: '   ', ordem: 999 } })
  const status = res.status()
  // Se o cadastro passar, apaga na hora para não afetar os próximos testes.
  if (status === 201) await payload.delete({ collection: SLUG, id: (await res.json()).doc.id })
  expect(status).toBe(400)
})

test('a /modalidades mostra as modalidades em cards, na ordem', async ({ page, request }) => {
  await page.goto('/modalidades')
  const main = page.getByRole('main')

  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Modalidades')

  // Só as modalidades deste teste, na ordem do campo ordem; sem ordem no fim.
  const titulos = (await main.getByRole('heading', { level: 2 }).allTextContents()).filter((t) => t.includes(suffix))
  expect(titulos).toEqual([nomes.primeira, nomes.segunda, nomes.longa, `Cadastro REST ${suffix}`, nomes.semOrdem])

  // Card com imagem e descrição: a imagem carrega do /api/media.
  const primeira = main.getByRole('listitem').filter({ hasText: nomes.primeira })
  await expect(primeira).toContainText(`Treinos às terças ${suffix}.`)
  const imagem = primeira.getByRole('img', { name: `Imagem de teste ${suffix}` })
  const src = await imagem.getAttribute('src')
  expect(src).toBeTruthy()
  expect((await request.get(src!)).status()).toBe(200)
  await expect(imagem).toHaveJSProperty('complete', true)

  // Sem imagem: imagem padrão.
  const segunda = main.getByRole('listitem').filter({ hasText: nomes.segunda })
  await expect(segunda.locator('[data-imagem-padrao]')).toBeVisible()
})

test('no celular (360 px) a /modalidades não tem rolagem horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/modalidades')

  await expect(page.getByText(nomes.longa)).toBeVisible()
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(scrollWidth).toBeLessThanOrEqual(360)
})
