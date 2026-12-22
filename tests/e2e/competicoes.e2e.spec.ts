import { expect, type Page, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { COMPETICOES_PADRAO } from '../../src/lib/competicoes'
import { mensagemMidiaInexistente } from '../../src/lib/midia'
import { seedCompeticoes } from '../../src/lib/seed-competicoes'
import config from '../../src/payload.config'
import type { Competicao } from '../../src/payload-types'
import { gotoComMenuPronto, menu } from './menu'
import { idDeMidiaInexistente } from './midia'

// Competições (issue #13): as 5 do menu existem e abrem pelo submenu; a página
// da competição mostra nome, texto, datas e galeria (o que estiver vazio não
// aparece); slug inexistente dá 404; visitante não altera nada.
//
// O teste usa a Local API do Payload (no banco do seu .env). Roda o seed (que
// não duplica) e cria um usuário, uma imagem e competições temporárias. No
// fim, apaga tudo o que criou, inclusive as competições do seed que não
// existiam antes.

const SLUG = 'competicoes'

// PNG 1x1 válido, só para a imagem de teste.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const suffix = randomBytes(4).toString('hex')
const admin = {
  email: `e2e-competicoes-${suffix}@example.com`,
  password: randomBytes(18).toString('base64url'),
}

const completa = { nome: `Torneio E2E ${suffix}`, slug: `e2e-completa-${suffix}` }
const vazia = { nome: `Amistoso E2E ${suffix}`, slug: `e2e-vazia-${suffix}` }
const longa = { nome: `CompeticaoComNomeMuitoLongoSemEspaco${suffix}`, slug: `e2e-longa-${suffix}` }

const textNode = (text: string) => ({ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' })
const linkNode = (url: string, text: string) => ({
  type: 'link',
  version: 3,
  direction: 'ltr',
  format: '',
  indent: 0,
  fields: { url, newTab: false, linkType: 'custom' },
  children: [textNode(text)],
})
const texto: Competicao['texto'] = {
  root: {
    type: 'root',
    version: 1,
    direction: 'ltr' as const,
    format: '',
    indent: 0,
    children: [
      {
        type: 'paragraph',
        version: 1,
        direction: 'ltr',
        format: '',
        indent: 0,
        textFormat: 0,
        children: [
          textNode(`O maior campeonato ${suffix}. `),
          linkNode('https://example.com/', 'Regulamento'),
          textNode(' '),
          linkNode('javascript:alert(1)', 'Clique aqui'),
        ],
      },
    ],
  },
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
  // Chave própria no cache do getPayload: o destroy() do afterAll não pode
  // fechar a instância que outro spec (ex.: diretoria) usa no mesmo processo
  // do Playwright, como acontece com --workers=1 (padrão no CI).
  payload = await getPayload({ config, key: 'e2e-competicoes' })

  // As 5 do menu precisam existir. Guarda as que o seed criou agora, para
  // apagar no fim e deixar o banco como estava.
  const { criadas } = await seedCompeticoes(payload)
  for (const slug of criadas) {
    const { docs } = await payload.find({ collection: SLUG, where: { slug: { equals: slug } }, limit: 1 })
    ids.push(docs[0].id)
  }

  const user = await payload.create({ collection: 'users', data: admin })
  userId = user.id

  const media = await payload.create({
    collection: 'media',
    data: { alt: `Torcida E2E ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `competicao-e2e-${suffix}.png`, size: PNG_1X1.length },
  })
  mediaId = media.id

  const competicoes = [
    {
      ...completa,
      ordem: 997,
      resumo: `Resumo do torneio ${suffix}.`,
      texto,
      imagens: [media.id],
      datas: [
        { data: '2026-07-20T12:00:00.000Z', descricao: `Abertura ${suffix}` },
        { data: '2026-07-25T12:00:00.000Z', descricao: `Final ${suffix}` },
      ],
    },
    { ...vazia, ordem: 998 },
    { ...longa, ordem: 999 },
  ]
  for (const data of competicoes) {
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

async function expectNoHorizontalScroll(page: Page, width: number) {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(scrollWidth).toBeLessThanOrEqual(width)
}

test('visitante lê as Competições, mas não cria, edita nem exclui', async ({ request }) => {
  expect((await request.get(`/api/${SLUG}`)).status()).toBe(200)

  const invasor = { nome: `Invasor ${suffix}`, slug: `invasor-${suffix}` }
  expect((await request.post(`/api/${SLUG}`, { data: invasor })).status()).toBe(403)

  const { docs } = await payload.find({ collection: SLUG, where: { slug: { equals: 'jim' } }, limit: 1 })
  const jim = docs[0]
  expect((await request.patch(`/api/${SLUG}/${jim.id}`, { data: { nome: 'Alterado' } })).status()).toBe(403)
  expect((await request.delete(`/api/${SLUG}/${jim.id}`)).status()).toBe(403)

  expect((await payload.findByID({ collection: SLUG, id: jim.id })).nome).toBe(jim.nome)
  expect((await payload.find({ collection: SLUG, where: { slug: { equals: invasor.slug } } })).totalDocs).toBe(0)
})

test('logado no /admin: slug é único e validado; nome só com espaços é recusado', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const tentativas = [
    { nome: `Outro Jim ${suffix}`, slug: 'jim' },
    { nome: `Slug Errado ${suffix}`, slug: 'Maior Inter' },
    { nome: '   ', slug: `e2e-branco-${suffix}` },
  ]
  for (const data of tentativas) {
    const res = await request.post(`/api/${SLUG}`, { data })
    // Se o cadastro passar, apaga na hora para não afetar os próximos testes.
    if (res.status() === 201) await payload.delete({ collection: SLUG, id: (await res.json()).doc.id })
    expect(res.status(), `slug ${data.slug}`).toBe(400)
  }

  expect((await payload.find({ collection: SLUG, where: { slug: { equals: 'jim' } } })).totalDocs).toBe(1)

  const valida = await request.post(`/api/${SLUG}`, {
    data: { nome: `Cadastro REST ${suffix}`, slug: `e2e-rest-${suffix}`, ordem: 999 },
  })
  expect(valida.status()).toBe(201)
  ids.push((await valida.json()).doc.id)
})

test('galeria com id de Mídia inexistente é recusada com 400, citando só o que falta', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)
  const inexistente = await idDeMidiaInexistente(payload, `competicoes-${suffix}`)
  const mensagem = mensagemMidiaInexistente([inexistente])

  const nova = { nome: `Galeria Inexistente ${suffix}`, slug: `e2e-galeria-${suffix}`, ordem: 999 }
  const criar = await request.post(`/api/${SLUG}`, { data: { ...nova, imagens: [mediaId, inexistente] } })
  if (criar.status() === 201) await payload.delete({ collection: SLUG, id: (await criar.json()).doc.id })
  expect(criar.status()).toBe(400)
  expect(JSON.stringify(await criar.json())).toContain(mensagem)
  expect((await payload.find({ collection: SLUG, where: { slug: { equals: nova.slug } } })).totalDocs).toBe(0)

  const { docs } = await payload.find({ collection: SLUG, where: { slug: { equals: vazia.slug } }, limit: 1, depth: 0 })
  const editar = await request.patch(`/api/${SLUG}/${docs[0].id}`, { data: { imagens: [inexistente] } })
  expect(editar.status()).toBe(400)
  expect(JSON.stringify(await editar.json())).toContain(mensagem)
  expect((await payload.findByID({ collection: SLUG, id: docs[0].id, depth: 0 })).imagens ?? []).toEqual([])

  // Com imagens que existem, o cadastro passa. Apaga na hora: a listagem dos
  // outros testes confere só as competições criadas no beforeAll.
  const valida = await request.post(`/api/${SLUG}`, { data: { ...nova, imagens: [mediaId] } })
  expect(valida.status()).toBe(201)
  const validaId = (await valida.json()).doc.id
  try {
    expect((await payload.findByID({ collection: SLUG, id: validaId, depth: 0 })).imagens).toEqual([mediaId])
  } finally {
    await payload.delete({ collection: SLUG, id: validaId })
  }
})

test('galeria com id grande demais ou com casas decimais é recusada com 400, não 500', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const nova = { nome: `Galeria Fora do Inteiro ${suffix}`, slug: `e2e-fora-do-inteiro-${suffix}`, ordem: 999 }
  const criar = await request.post(`/api/${SLUG}`, { data: { ...nova, imagens: [mediaId, 2_147_483_648, 1.5, 1e20] } })
  if (criar.status() === 201) await payload.delete({ collection: SLUG, id: (await criar.json()).doc.id })
  expect(criar.status()).toBe(400)
  // Cita só as que faltam: a imagem válida não entra na mensagem.
  expect(JSON.stringify(await criar.json())).toContain(mensagemMidiaInexistente([2_147_483_648, 1.5, 1e20]))
  expect((await payload.find({ collection: SLUG, where: { slug: { equals: nova.slug } } })).totalDocs).toBe(0)

  const { docs } = await payload.find({ collection: SLUG, where: { slug: { equals: vazia.slug } }, limit: 1, depth: 0 })
  for (const imagem of [2_147_483_648, 1.5]) {
    const editar = await request.patch(`/api/${SLUG}/${docs[0].id}`, { data: { imagens: [imagem] } })
    expect(editar.status(), `imagem ${imagem} na edição`).toBe(400)
  }
  expect((await payload.findByID({ collection: SLUG, id: docs[0].id, depth: 0 })).imagens ?? []).toEqual([])
})

test('abre cada competição pelo submenu Competições', async ({ page }) => {
  for (const { nome, slug } of COMPETICOES_PADRAO) {
    await gotoComMenuPronto(page)
    await menu(page).getByRole('button', { name: 'Competições' }).click()
    await page.locator('#submenu-competicoes').getByRole('link', { name: nome, exact: true }).click()

    await expect(page).toHaveURL(new RegExp(`/competicoes/${slug}$`))
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText(nome)
  }
})

test('a /competicoes lista todas em cards, na ordem, com link para cada uma', async ({ page }) => {
  await page.goto('/competicoes')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Competições')

  const titulos = await main.getByRole('heading', { level: 2 }).allTextContents()
  const padrao: string[] = COMPETICOES_PADRAO.map((c) => c.nome)
  expect(titulos.filter((t) => padrao.includes(t))).toEqual(padrao)
  // Cadastro REST e a longa têm ordem 999: o empate é decidido pelo nome.
  expect(titulos.filter((t) => t.includes(suffix))).toEqual([completa.nome, vazia.nome, `Cadastro REST ${suffix}`, longa.nome])

  // Card com capa e resumo.
  const card = main.getByRole('listitem').filter({ hasText: completa.nome })
  await expect(card).toContainText(`Resumo do torneio ${suffix}.`)
  const capa = card.getByRole('img', { name: `Torcida E2E ${suffix}` })
  await expect(capa).toBeVisible()
  expect(await capa.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)

  await main.getByRole('link', { name: completa.nome }).click()
  await expect(page).toHaveURL(new RegExp(`/competicoes/${completa.slug}$`))
})

test('página da competição mostra nome, texto, datas e galeria', async ({ page }) => {
  await page.goto(`/competicoes/${completa.slug}`)
  const main = page.getByRole('main')

  await expect(main.getByRole('heading', { level: 1 })).toHaveText(completa.nome)
  await expect(main).toContainText(`O maior campeonato ${suffix}.`)
  await expect(page).toHaveTitle(`${completa.nome} | Atlética Madrasta`)

  // Link seguro vira link; o javascript: aparece só como texto.
  await expect(main.getByRole('link', { name: 'Regulamento' })).toHaveAttribute('href', 'https://example.com/')
  await expect(main).toContainText('Clique aqui')
  await expect(main.getByRole('link', { name: 'Clique aqui' })).toHaveCount(0)
  expect(await main.locator('a[href^="javascript"]').count()).toBe(0)

  await expect(main.getByRole('heading', { level: 2, name: 'Datas' })).toBeVisible()
  await expect(main.locator('time[datetime="2026-07-20"]')).toHaveText('20 de julho de 2026')
  await expect(main.getByRole('listitem').filter({ hasText: `Abertura ${suffix}` })).toBeVisible()
  await expect(main.getByRole('listitem').filter({ hasText: `Final ${suffix}` })).toContainText('25 de julho de 2026')

  await expect(main.getByRole('heading', { level: 2, name: 'Galeria' })).toBeVisible()
  const foto = main.getByRole('img', { name: `Torcida E2E ${suffix}` })
  await expect(foto).toBeVisible()
  expect(await foto.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
})

test('campos vazios não aparecem na página da competição', async ({ page }) => {
  await page.goto(`/competicoes/${vazia.slug}`)
  const main = page.getByRole('main')

  await expect(main.getByRole('heading', { level: 1 })).toHaveText(vazia.nome)
  await expect(main.getByRole('heading', { level: 2 })).toHaveCount(0)
  await expect(main.getByRole('img')).toHaveCount(0)
  await expect(main.locator('time')).toHaveCount(0)
})

test('slug inexistente ou fora do formato dá 404', async ({ page }) => {
  for (const slug of [`nao-existe-${suffix}`, 'Maior%20Inter', 'jim%2F..']) {
    const res = await page.goto(`/competicoes/${slug}`)
    expect(res?.status(), slug).toBe(404)
  }
})

test('a /competicoes lista todas, mesmo com mais de 100 cadastradas', async ({ page }) => {
  test.setTimeout(120_000)

  // 101 competições sem ordem (vão para o fim da lista), além das que já
  // existem: com qualquer teto de 100 na consulta, as últimas somem.
  const lote = Array.from({ length: 101 }, (_, i) => {
    const n = String(i + 1).padStart(3, '0')
    return { nome: `Lote E2E ${suffix} ${n}`, slug: `e2e-lote-${suffix}-${n}` }
  })
  for (const data of lote) {
    const doc = await payload.create({ collection: SLUG, data })
    ids.push(doc.id)
  }

  await page.goto('/competicoes')
  const titulos = await page.getByRole('main').getByRole('heading', { level: 2 }).allTextContents()
  expect(titulos.filter((t) => t.startsWith(`Lote E2E ${suffix}`))).toEqual(lote.map((c) => c.nome))
})

test('no celular (360 px), sem rolagem lateral', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })

  for (const path of ['/competicoes', `/competicoes/${completa.slug}`, `/competicoes/${longa.slug}`]) {
    await page.goto(path)
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
    await expectNoHorizontalScroll(page, 360)
  }
})

// Testes do QA (PR #29): GraphQL, imagem apagada e links disfarçados.

test('visitante também não altera as Competições pela API GraphQL', async ({ request }) => {
  const schema = await request.post('/api/graphql', { data: { query: '{ __schema { mutationType { fields { name } } } }' } })
  const nomes: string[] = (await schema.json()).data.__schema.mutationType.fields.map((f: { name: string }) => f.name)
  const mutacoes = nomes.filter((nome) => /^(create|update|delete|duplicate)Competic/.test(nome))
  expect(mutacoes).toHaveLength(4)

  const { docs } = await payload.find({ collection: SLUG, where: { slug: { equals: 'jim' } }, limit: 1 })
  const jim = docs[0]
  const antes = (await payload.count({ collection: SLUG })).totalDocs

  for (const mutacao of mutacoes) {
    const dados = `data: { nome: "Invasor", slug: "invasor-gql-${suffix}" }`
    const args = mutacao.startsWith('create')
      ? dados
      : mutacao.startsWith('update')
        ? `id: ${jim.id}, data: { nome: "Alterado" }`
        : mutacao.startsWith('duplicate')
          ? `id: ${jim.id}, ${dados}`
          : `id: ${jim.id}`
    const res = await request.post('/api/graphql', { data: { query: `mutation { ${mutacao}(${args}) { id } }` } })
    const body = await res.json()
    expect(body.errors?.[0]?.extensions?.statusCode, mutacao).toBe(403)
  }

  expect((await payload.findByID({ collection: SLUG, id: jim.id })).nome).toBe(jim.nome)
  expect((await payload.count({ collection: SLUG })).totalDocs).toBe(antes)
})

test('imagem apagada da Mídia sai da galeria e do card, sem quebrar a página', async ({ page }) => {
  const foto = await payload.create({
    collection: 'media',
    data: { alt: `Foto apagada ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `competicao-apagada-${suffix}.png`, size: PNG_1X1.length },
  })
  const doc = await payload.create({
    collection: SLUG,
    data: { nome: `Sem Foto E2E ${suffix}`, slug: `e2e-sem-foto-${suffix}`, ordem: 999, imagens: [foto.id] },
  })
  ids.push(doc.id)
  await payload.delete({ collection: 'media', id: foto.id })

  const res = await page.goto(`/competicoes/${doc.slug}`)
  expect(res?.status()).toBe(200)
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(doc.nome)
  await expect(main.getByRole('heading', { level: 2, name: 'Galeria' })).toHaveCount(0)
  await expect(main.getByRole('img')).toHaveCount(0)

  await page.goto('/competicoes')
  const card = page.getByRole('main').getByRole('listitem').filter({ hasText: doc.nome })
  await expect(card.locator('[data-imagem-padrao]')).toHaveCount(1)
  await expect(card.getByRole('img')).toHaveCount(0)
})

test('links data:, // e javascript: disfarçado aparecem só como texto', async ({ page }) => {
  const perigosos = [
    'data:text/html,<script>alert(1)</script>',
    '//malicioso.example',
    '/\\malicioso.example',
    'JaVaScRiPt:alert(1)',
    'java\tscript:alert(1)',
    'vbscript:alert(1)',
  ]
  const textoPerigoso = {
    root: {
      ...texto.root,
      children: [
        {
          type: 'paragraph',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          textFormat: 0,
          children: perigosos.map((url, i) => linkNode(url, `Perigoso ${i} `)),
        },
      ],
    },
  } as Competicao['texto']
  const doc = await payload.create({
    collection: SLUG,
    data: { nome: `Links E2E ${suffix}`, slug: `e2e-links-${suffix}`, ordem: 999, texto: textoPerigoso },
  })
  ids.push(doc.id)

  await page.goto(`/competicoes/${doc.slug}`)
  const main = page.getByRole('main')
  for (const [i, url] of perigosos.entries()) {
    await expect(main, url).toContainText(`Perigoso ${i}`)
    await expect(main.getByRole('link', { name: `Perigoso ${i}` }), url).toHaveCount(0)
  }
})
