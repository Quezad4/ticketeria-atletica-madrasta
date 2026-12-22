import { expect, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { mensagemMidiaInexistente } from '../../src/lib/midia'
import config from '../../src/payload.config'
import { idDeMidiaInexistente } from './midia'

// Diretoria (issue #11): membro cadastrado aparece na /diretoria, só a gestão
// mais recente, agrupada por setor; visitante não altera nada.
//
// O teste usa a Local API do Payload (no banco do seu .env) para criar um
// usuário, uma foto e membros temporários, com nomes fictícios, numa gestão
// mais nova que qualquer outra do banco. No fim, apaga tudo o que criou.

const SLUG = 'diretoria'

// PNG 1x1 válido, só para a foto de teste.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const suffix = randomBytes(4).toString('hex')
const admin = {
  email: `e2e-diretoria-${suffix}@example.com`,
  password: randomBytes(18).toString('base64url'),
}

const nomes = {
  presidente: `Presidente E2E ${suffix}`,
  vice: `Vice E2E ${suffix}`,
  marketing: `Marketing E2E ${suffix}`,
  patrocinio: `Patrocínio E2E ${suffix}`,
  longo: `NomeMuitoLongoSemEspacoParaQuebrarALinhaNoCelular${suffix}`,
  antigo: `Gestão Anterior E2E ${suffix}`,
}

test.describe.configure({ mode: 'serial' })

let payload: Payload
let ano: number
let userId: number | string | undefined
let mediaId: number | string | undefined
const memberIds: (number | string)[] = []

test.beforeAll(async ({ request }) => {
  // Faz o servidor de dev subir o Payload (e criar as tabelas) antes de a
  // Local API deste processo se conectar ao mesmo banco.
  expect((await request.get(`/api/${SLUG}`)).status()).toBe(200)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config })

  // Gestão nova, acima de qualquer uma já cadastrada, para ser a "mais recente".
  const latest = await payload.find({ collection: SLUG, sort: '-gestao', limit: 1, depth: 0 })
  ano = Math.max(latest.docs[0]?.gestao ?? 0, new Date().getFullYear()) + 1

  const user = await payload.create({ collection: 'users', data: admin })
  userId = user.id

  const media = await payload.create({
    collection: 'media',
    data: { alt: `Foto de teste ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `diretoria-e2e-${suffix}.png`, size: PNG_1X1.length },
  })
  mediaId = media.id

  const membros = [
    // Cadastrados fora de ordem de propósito: a página é que ordena.
    { nome: nomes.patrocinio, setor: 'patrocinio', gestao: ano, ordem: 1 },
    { nome: nomes.vice, cargo: 'Vice-presidente', setor: 'presidencia', gestao: ano, ordem: 2 },
    { nome: nomes.marketing, setor: 'marketing', gestao: ano },
    { nome: nomes.presidente, cargo: 'Presidente', setor: 'presidencia', gestao: ano, ordem: 1, foto: media.id },
    { nome: nomes.longo, setor: 'eventos', gestao: ano },
    { nome: nomes.antigo, cargo: 'Presidente', setor: 'presidencia', gestao: ano - 1, ordem: 0 },
  ] as const
  for (const data of membros) {
    const doc = await payload.create({ collection: SLUG, data })
    memberIds.push(doc.id)
  }
})

test.afterAll(async () => {
  if (!payload) return
  for (const id of memberIds) await payload.delete({ collection: SLUG, id })
  if (mediaId !== undefined) await payload.delete({ collection: 'media', id: mediaId })
  if (userId !== undefined) await payload.delete({ collection: 'users', id: userId })
  await payload.destroy()
})

test('visitante lê a Diretoria, mas não cria, edita nem exclui', async ({ request }) => {
  expect((await request.get(`/api/${SLUG}`)).status()).toBe(200)

  const create = await request.post(`/api/${SLUG}`, {
    data: { nome: `Invasor ${suffix}`, setor: 'bazar', gestao: ano },
  })
  expect(create.status()).toBe(403)

  const id = memberIds[0]
  expect((await request.patch(`/api/${SLUG}/${id}`, { data: { nome: 'Alterado' } })).status()).toBe(403)
  expect((await request.delete(`/api/${SLUG}/${id}`)).status()).toBe(403)

  const doc = await payload.findByID({ collection: SLUG, id })
  expect(doc.nome).toBe(nomes.patrocinio)
  expect((await payload.find({ collection: SLUG, where: { nome: { equals: `Invasor ${suffix}` } } })).totalDocs).toBe(0)
})

test('logado no /admin cadastra membro, e o ano da gestão é validado', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const invalido = await request.post(`/api/${SLUG}`, {
    data: { nome: `Ano Errado ${suffix}`, setor: 'bazar', gestao: 20226 },
  })
  expect(invalido.status()).toBe(400)
  expect(JSON.stringify(await invalido.json())).toContain('Informe um ano entre 2000 e 2100')

  // Gestão anterior, para não mudar o que a página mostra nos outros testes.
  const valido = await request.post(`/api/${SLUG}`, {
    data: { nome: `Cadastro REST ${suffix}`, setor: 'bazar', gestao: ano - 1 },
  })
  expect(valido.status()).toBe(201)
  memberIds.push((await valido.json()).doc.id)
})

test('foto com id de Mídia inexistente é recusada com 400 e mensagem clara', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)
  const inexistente = await idDeMidiaInexistente(payload, `diretoria-${suffix}`)
  const mensagem = mensagemMidiaInexistente([inexistente])

  // Gestão anterior, para não mudar o que a página mostra nos outros testes.
  const nome = `Foto Inexistente ${suffix}`
  const criar = await request.post(`/api/${SLUG}`, { data: { nome, setor: 'bazar', gestao: ano - 1, foto: inexistente } })
  // Se o cadastro passar, apaga na hora para não afetar os próximos testes.
  if (criar.status() === 201) await payload.delete({ collection: SLUG, id: (await criar.json()).doc.id })
  expect(criar.status()).toBe(400)
  expect(JSON.stringify(await criar.json())).toContain(mensagem)
  expect((await payload.find({ collection: SLUG, where: { nome: { equals: nome } } })).totalDocs).toBe(0)

  const id = memberIds[0]
  const editar = await request.patch(`/api/${SLUG}/${id}`, { data: { foto: inexistente } })
  expect(editar.status()).toBe(400)
  expect(JSON.stringify(await editar.json())).toContain(mensagem)
  expect((await payload.findByID({ collection: SLUG, id, depth: 0 })).foto ?? null).toBeNull()

  // Com foto válida, cadastrar e trocar a foto continua funcionando.
  const comFoto = await request.post(`/api/${SLUG}`, {
    data: { nome: `Foto Válida ${suffix}`, setor: 'bazar', gestao: ano - 1, foto: mediaId },
  })
  expect(comFoto.status()).toBe(201)
  const novoId = (await comFoto.json()).doc.id
  try {
    expect((await payload.findByID({ collection: SLUG, id: novoId, depth: 0 })).foto).toBe(mediaId)

    const semFoto = await request.patch(`/api/${SLUG}/${novoId}`, { data: { foto: null } })
    expect(semFoto.status()).toBe(200)
    expect((await payload.findByID({ collection: SLUG, id: novoId, depth: 0 })).foto ?? null).toBeNull()
  } finally {
    await payload.delete({ collection: SLUG, id: novoId })
  }
})

// Teste do QA (PR #37): id numérico que o banco não guarda (acima do inteiro
// do Postgres ou com casas decimais) também não existe na Mídia: 400, não 500.
test('foto com id grande demais ou com casas decimais é recusada com 400, não 500', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  for (const foto of [2_147_483_648, 1.5]) {
    const nome = `Foto Fora do Inteiro ${suffix}`
    const criar = await request.post(`/api/${SLUG}`, { data: { nome, setor: 'bazar', gestao: ano - 1, foto } })
    if (criar.status() === 201) await payload.delete({ collection: SLUG, id: (await criar.json()).doc.id })
    expect(criar.status(), `foto ${foto}`).toBe(400)
    expect((await payload.find({ collection: SLUG, where: { nome: { equals: nome } } })).totalDocs).toBe(0)

    const editar = await request.patch(`/api/${SLUG}/${memberIds[0]}`, { data: { foto } })
    expect(editar.status(), `foto ${foto} na edição`).toBe(400)
  }
  // O id acima do inteiro é um número de imagem que não existe: mesma mensagem.
  const res = await request.post(`/api/${SLUG}`, { data: { nome: `X ${suffix}`, setor: 'bazar', gestao: ano - 1, foto: 2_147_483_648 } })
  const corpo = await res.json()
  if (res.status() === 201) await payload.delete({ collection: SLUG, id: corpo.doc.id })
  expect(JSON.stringify(corpo)).toContain(mensagemMidiaInexistente([2_147_483_648]))
})

test('nome só com espaços é recusado, senão a gestão some da /diretoria', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  // Numa gestão mais nova, um membro sem nome visível faria a página escolher
  // essa gestão, não achar ninguém para mostrar e exibir "ainda não foi cadastrada".
  const res = await request.post(`/api/${SLUG}`, {
    data: { nome: '   ', setor: 'bazar', gestao: ano + 1 },
  })
  const status = res.status()
  // Se o cadastro passar, apaga na hora para não afetar os próximos testes.
  if (status === 201) await payload.delete({ collection: SLUG, id: (await res.json()).doc.id })
  expect(status).toBe(400)
})

test('a /diretoria mostra só a gestão mais recente, por setor e na ordem', async ({ page, request }) => {
  await page.goto('/diretoria')
  const main = page.getByRole('main')

  await expect(main.getByRole('heading', { level: 1 })).toHaveText(`Diretoria ${ano}`)
  await expect(main.getByRole('heading', { level: 2 })).toHaveText(['Presidência', 'Marketing', 'Eventos', 'Patrocínio'])

  // Gestão anterior não aparece.
  await expect(main.getByText(nomes.antigo)).toHaveCount(0)
  await expect(main.getByText(`Cadastro REST ${suffix}`)).toHaveCount(0)

  // Dentro do setor, pela ordem: Presidente (1) antes do Vice (2).
  const presidencia = main.getByRole('region', { name: 'Presidência' })
  await expect(presidencia.getByRole('listitem')).toHaveCount(2)
  await expect(presidencia.getByRole('listitem').nth(0)).toContainText(nomes.presidente)
  await expect(presidencia.getByRole('listitem').nth(0)).toContainText('Presidente')
  await expect(presidencia.getByRole('listitem').nth(1)).toContainText(nomes.vice)
  await expect(presidencia.getByRole('listitem').nth(1)).toContainText('Vice-presidente')

  // Card com foto: a imagem carrega do /api/media.
  const foto = presidencia.getByRole('img', { name: `Foto de teste ${suffix}` })
  const src = await foto.getAttribute('src')
  expect(src).toBeTruthy()
  expect((await request.get(src!)).status()).toBe(200)
  await expect(foto).toHaveJSProperty('complete', true)

  // Sem foto: imagem padrão.
  const marketing = main.getByRole('region', { name: 'Marketing' }).getByRole('listitem')
  await expect(marketing).toContainText(nomes.marketing)
  await expect(marketing.locator('[data-foto-padrao]')).toBeVisible()
})

test('no celular (360 px) a /diretoria não tem rolagem horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/diretoria')

  await expect(page.getByText(nomes.longo)).toBeVisible()
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(scrollWidth).toBeLessThanOrEqual(360)
})
