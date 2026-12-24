import { type APIRequestContext, expect, type Page, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload, type Where } from 'payload'

import { COMPETICOES_PADRAO, mensagemExclusaoDoMenu, mensagemSlugDoMenu } from '../../src/lib/competicoes'
import { mensagemMidiaInexistente } from '../../src/lib/midia'
import { mensagemSlugEmUso } from '../../src/lib/slug'
import { seedCompeticoes } from '../../src/lib/seed-competicoes'
import config from '../../src/payload.config'
import type { Competicao } from '../../src/payload-types'
import { duplicarPelaApi, duplicarPeloPainel, soltarTravas } from './duplicar'
import { nomesDasMutacoes } from './graphql'
import { gotoComMenuPronto, menu } from './menu'
import { idDeMidiaInexistente } from './midia'
import { mensagensDoCampo, mensagensDoCampoGraphql, salvarNoPainelEsperando } from './slug-repetido'

// Competições (issue #13): as 5 do menu existem e abrem pelo submenu; a página
// da competição mostra nome, texto, datas e galeria (o que estiver vazio não
// aparece); slug inexistente dá 404; visitante não altera nada.
//
// O teste usa a Local API do Payload (no banco do seu .env). Roda o seed (que
// não duplica) e cria um usuário, uma imagem e competições temporárias. No
// fim, apaga tudo o que criou, menos as 5 competições do menu: o site precisa
// delas e, desde a issue #32, elas não podem ser excluídas.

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

  // As 5 do menu precisam existir. As que o seed criar ficam no banco, como
  // ficariam rodando o seed à mão (README).
  await seedCompeticoes(payload)

  const user = await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })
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
  // Em lote por id: alguns testes já excluem as competições que criaram.
  if (ids.length > 0) {
    const { errors } = await payload.delete({ collection: SLUG, where: { id: { in: ids } } })
    expect(errors).toEqual([])
  }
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

    // No servidor de dev, a 1ª visita a /competicoes/[slug] compila a página e
    // pode passar dos 5 s padrão (mesma espera do e2e do menu no #15).
    await expect(page).toHaveURL(new RegExp(`/competicoes/${slug}$`), { timeout: 15_000 })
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
  // Espera o carregamento terminar antes de conferir que a imagem abriu.
  await expect(capa).toHaveJSProperty('complete', true)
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
  // Espera o carregamento terminar antes de conferir que a imagem abriu.
  await expect(foto).toHaveJSProperty('complete', true)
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
  const nomes = nomesDasMutacoes(payload)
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

// Issue #32: as 5 do menu não mudam de slug nem são excluídas, por nenhum
// caminho (REST, em lote, GraphQL, painel); o resto delas continua editável.

const loginRest = async (request: APIRequestContext) =>
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

const competicaoDoMenu = async (slug: string) => {
  const { docs } = await payload.find({ collection: SLUG, where: { slug: { equals: slug } }, limit: 1, depth: 0 })
  expect(docs, slug).toHaveLength(1)
  return docs[0]
}

test('as 5 do menu: trocar o slug ou excluir é recusado com 400 e mensagem clara', async ({ request }) => {
  await loginRest(request)

  for (const { slug } of COMPETICOES_PADRAO) {
    const doc = await competicaoDoMenu(slug)

    const troca = await request.patch(`/api/${SLUG}/${doc.id}`, { data: { slug: `${slug}-novo` } })
    expect(troca.status(), slug).toBe(400)
    expect(JSON.stringify(await troca.json())).toContain(mensagemSlugDoMenu(slug))

    const exclusao = await request.delete(`/api/${SLUG}/${doc.id}`)
    expect(exclusao.status(), slug).toBe(400)
    expect((await exclusao.json()).errors?.[0]?.message).toBe(mensagemExclusaoDoMenu(doc.nome))

    const depois = await payload.findByID({ collection: SLUG, id: doc.id, depth: 0 })
    expect(depois.slug).toBe(slug)
  }

  // O link do submenu continua abrindo a página.
  for (const { slug } of COMPETICOES_PADRAO) {
    expect((await request.get(`/competicoes/${slug}`)).status(), slug).toBe(200)
  }
})

test('as 5 do menu: em lote, só as comuns mudam ou são excluídas', async ({ request }) => {
  await loginRest(request)
  const jim = await competicaoDoMenu('jim')
  const comum = await payload.create({
    collection: SLUG,
    data: { nome: `Lote Menu E2E ${suffix}`, slug: `e2e-lote-menu-${suffix}`, ordem: 999 },
  })
  ids.push(comum.id)

  const alvo = `where[slug][in]=jim,${comum.slug}`
  // Em lote, o Payload resume o erro de campo ("The following field is invalid:
  // Slug"); o que importa é a Jim ficar de fora e a comum mudar.
  const troca = await request.patch(`/api/${SLUG}?${alvo}`, { data: { slug: `e2e-lote-novo-${suffix}` } })
  const corpoTroca = await troca.json()
  expect(corpoTroca.errors?.map((e: { id: unknown }) => e.id)).toEqual([jim.id])
  expect(corpoTroca.docs?.map((d: { id: unknown }) => d.id)).toEqual([comum.id])
  expect((await payload.findByID({ collection: SLUG, id: jim.id, depth: 0 })).slug).toBe('jim')
  expect((await payload.findByID({ collection: SLUG, id: comum.id, depth: 0 })).slug).toBe(`e2e-lote-novo-${suffix}`)

  const exclusao = await request.delete(`/api/${SLUG}?where[id][in]=${jim.id},${comum.id}`)
  const corpoExclusao = await exclusao.json()
  expect(corpoExclusao.errors).toMatchObject([{ id: jim.id, message: mensagemExclusaoDoMenu(jim.nome) }])
  expect(corpoExclusao.docs?.map((d: { id: unknown }) => d.id)).toEqual([comum.id])
  expect((await payload.find({ collection: SLUG, where: { id: { equals: jim.id } } })).totalDocs).toBe(1)
  expect((await payload.find({ collection: SLUG, where: { id: { equals: comum.id } } })).totalDocs).toBe(0)
})

test('as 5 do menu: pela GraphQL, também não mudam de slug nem são excluídas', async ({ request }) => {
  await loginRest(request)
  const jim = await competicaoDoMenu('jim')

  const nomes = nomesDasMutacoes(payload)
  const update = nomes.find((nome) => /^updateCompetic/.test(nome))
  const remover = nomes.find((nome) => /^deleteCompetic/.test(nome))
  expect(update && remover).toBeTruthy()

  const troca = await request.post('/api/graphql', {
    data: { query: `mutation { ${update}(id: ${jim.id}, data: { slug: "jim-gql-${suffix}" }) { id slug } }` },
  })
  expect(JSON.stringify(await troca.json())).toContain(mensagemSlugDoMenu('jim'))

  const exclusao = await request.post('/api/graphql', { data: { query: `mutation { ${remover}(id: ${jim.id}) { id } }` } })
  expect((await exclusao.json()).errors?.[0]?.message).toBe(mensagemExclusaoDoMenu(jim.nome))

  expect((await payload.findByID({ collection: SLUG, id: jim.id, depth: 0 })).slug).toBe('jim')
})

test('as 5 do menu: nome, resumo, texto, datas, imagens e ordem continuam editáveis', async ({ request }) => {
  await loginRest(request)
  const original = await competicaoDoMenu('copinha')
  const restaurar = {
    nome: original.nome,
    resumo: original.resumo ?? null,
    texto: original.texto ?? null,
    datas: (original.datas ?? []).map(({ data, descricao }) => ({ data, descricao })),
    imagens: (original.imagens ?? []).map((img) => (typeof img === 'object' ? img.id : img)),
    ordem: original.ordem ?? null,
  }

  try {
    const res = await request.patch(`/api/${SLUG}/${original.id}`, {
      data: {
        // O mesmo slug pode ir junto (o painel sempre manda): não conta como troca.
        slug: 'copinha',
        nome: `Copinha Editada ${suffix}`,
        resumo: `Resumo editado ${suffix}.`,
        texto,
        datas: [{ data: '2026-09-10T12:00:00.000Z', descricao: `Final ${suffix}` }],
        imagens: [mediaId],
        ordem: 55,
      },
    })
    expect(res.status()).toBe(200)

    const editada = await payload.findByID({ collection: SLUG, id: original.id, depth: 0 })
    expect(editada).toMatchObject({
      slug: 'copinha',
      nome: `Copinha Editada ${suffix}`,
      resumo: `Resumo editado ${suffix}.`,
      imagens: [mediaId],
      ordem: 55,
    })
    expect(editada.datas?.map((d) => d.descricao)).toEqual([`Final ${suffix}`])
  } finally {
    await payload.update({ collection: SLUG, id: original.id, data: restaurar })
  }
  expect((await payload.findByID({ collection: SLUG, id: original.id, depth: 0 })).nome).toBe(original.nome)
})

test('competição comum continua mudando de slug e sendo excluída', async ({ request }) => {
  await loginRest(request)
  const criada = await request.post(`/api/${SLUG}`, {
    data: { nome: `Comum E2E ${suffix}`, slug: `e2e-comum-${suffix}`, ordem: 999 },
  })
  expect(criada.status()).toBe(201)
  const id = (await criada.json()).doc.id
  ids.push(id)

  const troca = await request.patch(`/api/${SLUG}/${id}`, { data: { slug: `e2e-comum-novo-${suffix}` } })
  expect(troca.status()).toBe(200)
  expect((await troca.json()).doc.slug).toBe(`e2e-comum-novo-${suffix}`)

  expect((await request.delete(`/api/${SLUG}/${id}`)).status()).toBe(200)
  expect((await payload.find({ collection: SLUG, where: { id: { equals: id } } })).totalDocs).toBe(0)
})

test('no painel, trocar o slug de uma do menu mostra a mensagem e não salva', async ({ page }) => {
  const intermed = await competicaoDoMenu('intermed')

  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(admin.email)
  await page.locator('input[name="password"]').fill(admin.password)
  await page.locator('button[type="submit"]').click()
  await expect(page).not.toHaveURL(/\/admin\/login/)

  try {
    await page.goto(`/admin/collections/${SLUG}/${intermed.id}`)
    await page.locator('#field-slug').fill('intermed-2027')
    await page.locator('#action-save').click()
    await expect(page.getByText(mensagemSlugDoMenu('intermed')).first()).toBeVisible()

    expect((await payload.findByID({ collection: SLUG, id: intermed.id, depth: 0 })).slug).toBe('intermed')
  } finally {
    // Abrir o documento no painel o trava para outros usuários (423) por alguns
    // minutos, e o usuário de teste é apagado no fim: solta as travas dele aqui.
    // Repete até sumirem, porque um pedido do painel ainda em andamento pode
    // recriar a trava logo depois de a página fechar.
    await page.close()
    const travasDoTeste: Where = {
      and: [{ 'user.relationTo': { equals: 'users' } }, { 'user.value': { equals: userId } }],
    }
    await expect(async () => {
      await payload.delete({ collection: 'payload-locked-documents', where: travasDoTeste })
      await new Promise((resolve) => setTimeout(resolve, 500))
      expect((await payload.count({ collection: 'payload-locked-documents', where: travasDoTeste })).totalDocs).toBe(0)
    }).toPass({ timeout: 15_000 })
  }
})

test('no painel, excluir uma do menu (pelo documento ou pela lista) mostra a mensagem e ela continua', async ({ page }) => {
  const jim = await competicaoDoMenu('jim')
  const interbixos = await competicaoDoMenu('interbixos')
  const comum = await payload.create({
    collection: SLUG,
    data: { nome: `Painel Exclusao E2E ${suffix}`, slug: `e2e-painel-exclusao-${suffix}`, ordem: 999 },
  })
  ids.push(comum.id)

  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(admin.email)
  await page.locator('input[name="password"]').fill(admin.password)
  await page.locator('button[type="submit"]').click()
  await expect(page).not.toHaveURL(/\/admin\/login/)

  const confirmar = () => page.getByRole('dialog').getByRole('button', { name: /^(confirm|confirmar)$/i }).click()

  try {
    // Pela tela do documento: menu de três pontos > Excluir > Confirmar.
    await page.goto(`/admin/collections/${SLUG}/${jim.id}`)
    await page.locator('.doc-controls__popup .popup-button').first().click()
    await page.getByRole('button', { name: /^(delete|excluir)$/i }).last().click()
    await confirmar()
    await expect(page.getByText(mensagemExclusaoDoMenu(jim.nome)).first()).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/admin/collections/${SLUG}/${jim.id}$`))
    expect((await payload.find({ collection: SLUG, where: { id: { equals: jim.id } } })).totalDocs).toBe(1)

    // Pela lista, junto com uma comum: só a comum sai.
    await page.goto(`/admin/collections/${SLUG}?limit=100`)
    for (const nome of [interbixos.nome, comum.nome]) {
      await page.getByRole('row').filter({ hasText: nome }).first().locator('input[type="checkbox"]').check()
    }
    await page.getByRole('button', { name: /^(delete|excluir)$/i }).first().click()
    await confirmar()
    await expect(page.getByText(mensagemExclusaoDoMenu(interbixos.nome)).first()).toBeVisible()
    await expect(async () => {
      expect((await payload.find({ collection: SLUG, where: { id: { equals: comum.id } } })).totalDocs).toBe(0)
    }).toPass()
    expect((await payload.find({ collection: SLUG, where: { id: { equals: interbixos.id } } })).totalDocs).toBe(1)
    expect((await page.request.get('/competicoes/jim')).status()).toBe(200)
    expect((await page.request.get('/competicoes/interbixos')).status()).toBe(200)
  } finally {
    // Mesmo cuidado do teste acima: abrir o documento no painel cria uma trava
    // do usuário de teste, que é apagado no fim.
    await page.close()
    const travasDoTeste: Where = {
      and: [{ 'user.relationTo': { equals: 'users' } }, { 'user.value': { equals: userId } }],
    }
    await expect(async () => {
      await payload.delete({ collection: 'payload-locked-documents', where: travasDoTeste })
      await new Promise((resolve) => setTimeout(resolve, 500))
      expect((await payload.count({ collection: 'payload-locked-documents', where: travasDoTeste })).totalDocs).toBe(0)
    }).toPass({ timeout: 15_000 })
  }
})

// Duplicar (issue #41): o Payload punha " - Copy" no slug, fora do formato, e
// a cópia era recusada. Agora a cópia recebe "<slug>-copia", "-copia-2"...

test('duplicar pela API: a cópia ganha <slug>-copia, depois -copia-2; slug no corpo continua valendo', async ({
  request,
}) => {
  await loginRest(request)
  const original = (await payload.find({ collection: SLUG, where: { slug: { equals: completa.slug } }, depth: 0 }))
    .docs[0]

  const primeira = await duplicarPelaApi(request, SLUG, original.id, ids)
  expect(primeira.status).toBe(200)
  expect(primeira.doc).toMatchObject({ slug: `${completa.slug}-copia`, nome: completa.nome, resumo: original.resumo })
  expect(primeira.doc.datas.map((d: { descricao: string }) => d.descricao)).toEqual([
    `Abertura ${suffix}`,
    `Final ${suffix}`,
  ])

  const segunda = await duplicarPelaApi(request, SLUG, original.id, ids)
  expect(segunda.status).toBe(200)
  expect(segunda.doc.slug).toBe(`${completa.slug}-copia-2`)

  const comSlug = await duplicarPelaApi(request, SLUG, original.id, ids, { slug: `e2e-dup-outro-${suffix}` })
  expect(comSlug.status).toBe(200)
  expect(comSlug.doc.slug).toBe(`e2e-dup-outro-${suffix}`)

  // Slug inválido no corpo: recusado com a mensagem do formato, em português.
  const invalido = await duplicarPelaApi(request, SLUG, original.id, ids, { slug: 'Outro Slug' })
  expect(invalido.status).toBe(400)
  expect(JSON.stringify(invalido.corpo)).toContain('Use só letras minúsculas sem acento, números e hífens (até 60)')

  expect((await payload.findByID({ collection: SLUG, id: original.id, depth: 0 })).slug).toBe(completa.slug)
})

test('duplicar pela API: slug de 60 caracteres gera cópias com no máximo 60', async ({ request }) => {
  await loginRest(request)
  const slug = `e2e-dup-longo-${suffix}-`.padEnd(60, 'x')
  expect(slug).toHaveLength(60)
  const original = await payload.create({ collection: SLUG, data: { nome: `Longo E2E ${suffix}`, slug, ordem: 999 } })
  ids.push(original.id)

  for (const esperado of [`${slug.slice(0, 54)}-copia`, `${slug.slice(0, 52)}-copia-2`]) {
    const { status, doc } = await duplicarPelaApi(request, SLUG, original.id, ids)
    expect(status).toBe(200)
    expect(doc.slug).toBe(esperado)
    expect(doc.slug.length).toBeLessThanOrEqual(60)
    expect((await request.get(`/competicoes/${doc.slug}`)).status()).toBe(200)
  }
})

// Testes do QA (PR #52): a busca pelo slug livre passa do 1º lote de 20
// candidatos, reaproveita um número livre no meio e vale para a cópia de uma
// cópia. Sem login, duplicar continua recusado.

test('duplicar pela API: com -copia a -copia-20 ocupados, vai para -copia-21; número livre no meio é reaproveitado', async ({
  request,
}) => {
  await loginRest(request)
  const slug = `e2e-dup-lote-${suffix}`
  const original = await payload.create({ collection: SLUG, data: { nome: `Lote E2E ${suffix}`, slug, ordem: 999 } })
  ids.push(original.id)
  for (let n = 1; n <= 20; n++) {
    const ocupado = n === 1 ? `${slug}-copia` : `${slug}-copia-${n}`
    ids.push((await payload.create({ collection: SLUG, data: { nome: `Lote E2E ${suffix}`, slug: ocupado, ordem: 999 } })).id)
  }

  const depoisDoLote = await duplicarPelaApi(request, SLUG, original.id, ids)
  expect(depoisDoLote.status).toBe(200)
  expect(depoisDoLote.doc.slug).toBe(`${slug}-copia-21`)

  // Com a -copia-5 excluída, a próxima cópia fica com ela.
  await payload.delete({ collection: SLUG, where: { slug: { equals: `${slug}-copia-5` } } })
  const noBuraco = await duplicarPelaApi(request, SLUG, original.id, ids)
  expect(noBuraco.status).toBe(200)
  expect(noBuraco.doc.slug).toBe(`${slug}-copia-5`)

  const copiaDaCopia = await duplicarPelaApi(request, SLUG, depoisDoLote.doc.id, ids)
  expect(copiaDaCopia.status).toBe(200)
  expect(copiaDaCopia.doc.slug).toBe(`${slug}-copia-21-copia`)
})

test('duplicar sem login é recusado com 403 e não cria cópia', async ({ request }) => {
  const original = (await payload.find({ collection: SLUG, where: { slug: { equals: completa.slug } }, depth: 0 })).docs[0]
  const copias = async () =>
    (await payload.count({ collection: SLUG, where: { slug: { contains: `${completa.slug}-copia` } } })).totalDocs
  const antes = await copias()

  const { status } = await duplicarPelaApi(request, SLUG, original.id, ids)
  expect(status).toBe(403)
  expect(await copias()).toBe(antes)
})

test('duplicar uma das 5 do menu: a cópia muda de slug e é excluída; a original segue travada', async ({ request }) => {
  await loginRest(request)
  const jim = await competicaoDoMenu('jim')

  const { status, doc: copia } = await duplicarPelaApi(request, SLUG, jim.id, ids)
  expect(status).toBe(200)
  // -copia-2 em diante só se uma cópia da Jim já existir no banco.
  expect(copia.slug).toMatch(/^jim-copia(-\d+)?$/)
  expect(copia.nome).toBe(jim.nome)

  const troca = await request.patch(`/api/${SLUG}/${copia.id}`, { data: { slug: `e2e-jim-copia-${suffix}` } })
  expect(troca.status()).toBe(200)
  expect((await request.delete(`/api/${SLUG}/${copia.id}`)).status()).toBe(200)
  expect((await payload.count({ collection: SLUG, where: { id: { equals: copia.id } } })).totalDocs).toBe(0)

  const trocaOriginal = await request.patch(`/api/${SLUG}/${jim.id}`, { data: { slug: `jim-novo-${suffix}` } })
  expect(trocaOriginal.status()).toBe(400)
  expect(JSON.stringify(await trocaOriginal.json())).toContain(mensagemSlugDoMenu('jim'))
  expect((await request.delete(`/api/${SLUG}/${jim.id}`)).status()).toBe(400)
  expect((await payload.findByID({ collection: SLUG, id: jim.id, depth: 0 })).slug).toBe('jim')
})

test('no painel, Duplicate cria a cópia com <slug>-copia e abre a cópia', async ({ page }) => {
  const original = (await payload.find({ collection: SLUG, where: { slug: { equals: vazia.slug } }, depth: 0 })).docs[0]
  await loginRest(page.request)

  try {
    const id = await duplicarPeloPainel(page, SLUG, original.id)
    await expect(page.locator('#field-slug')).toHaveValue(`${vazia.slug}-copia`)
    await expect(page.locator('#field-nome')).toHaveValue(vazia.nome)
    expect((await payload.findByID({ collection: SLUG, id, depth: 0 })).slug).toBe(`${vazia.slug}-copia`)
  } finally {
    await page.close()
    await soltarTravas(payload, userId)
    // A cópia entra na limpeza mesmo se o teste falhar no meio.
    const { docs } = await payload.find({ collection: SLUG, where: { slug: { equals: `${vazia.slug}-copia` } }, depth: 0 })
    ids.push(...docs.map((doc) => doc.id))
  }
})

// Issue #53: slug já usado por outra competição é recusado com 400 e uma
// mensagem em português no campo slug, ao criar, editar e duplicar, na API e
// no painel. O próprio documento não conta como repetido.

test('slug repetido pela API: criar, editar e duplicar são recusados em português; editar sem trocar o slug continua valendo', async ({
  request,
}) => {
  await loginRest(request)
  const original = (await payload.find({ collection: SLUG, where: { slug: { equals: completa.slug } }, depth: 0 })).docs[0]
  const outra = (await payload.find({ collection: SLUG, where: { slug: { equals: vazia.slug } }, depth: 0 })).docs[0]

  for (const slug of [completa.slug, 'jim']) {
    const res = await request.post(`/api/${SLUG}`, { data: { nome: `Repetida E2E ${suffix}`, slug, ordem: 999 } })
    const corpo = await res.json()
    if (corpo?.doc?.id !== undefined) ids.push(corpo.doc.id)
    expect(res.status(), `criar com ${slug}`).toBe(400)
    expect(mensagensDoCampo(corpo, 'slug')).toEqual([mensagemSlugEmUso(slug)])
  }

  const edicao = await request.patch(`/api/${SLUG}/${outra.id}`, { data: { slug: completa.slug } })
  expect(edicao.status()).toBe(400)
  expect(mensagensDoCampo(await edicao.json(), 'slug')).toEqual([mensagemSlugEmUso(completa.slug)])
  expect((await payload.findByID({ collection: SLUG, id: outra.id, depth: 0 })).slug).toBe(vazia.slug)

  for (const slug of [vazia.slug, completa.slug]) {
    const copia = await duplicarPelaApi(request, SLUG, original.id, ids, { slug })
    expect(copia.status, `duplicar com ${slug}`).toBe(400)
    expect(mensagensDoCampo(copia.corpo, 'slug')).toEqual([mensagemSlugEmUso(slug)])
  }
  expect((await payload.count({ collection: SLUG, where: { slug: { equals: completa.slug } } })).totalDocs).toBe(1)
  expect((await payload.count({ collection: SLUG, where: { nome: { equals: `Repetida E2E ${suffix}` } } })).totalDocs).toBe(0)

  // Editar mandando o próprio slug, ou sem mandar o slug, continua valendo,
  // inclusive numa das 5 do menu.
  const jim = await competicaoDoMenu('jim')
  for (const [id, data] of [
    [outra.id, { slug: vazia.slug, nome: vazia.nome }],
    [outra.id, { nome: vazia.nome }],
    [jim.id, { slug: 'jim', nome: jim.nome }],
  ] as const) {
    const res = await request.patch(`/api/${SLUG}/${id}`, { data })
    expect(res.status(), JSON.stringify(data)).toBe(200)
  }
  expect((await payload.findByID({ collection: SLUG, id: jim.id, depth: 0 })).slug).toBe('jim')
})

test('slug repetido no painel: criar ou editar mostra a mensagem em português e não salva', async ({ page }) => {
  const outra = (await payload.find({ collection: SLUG, where: { slug: { equals: vazia.slug } }, depth: 0 })).docs[0]
  const nome = `Repetida Painel E2E ${suffix}`
  await loginRest(page.request)
  // Uma aba para cada formulário: sair de um formulário alterado abriria o
  // aviso de alterações não salvas.
  const edicao = await page.context().newPage()

  try {
    await salvarNoPainelEsperando(
      page,
      `/admin/collections/${SLUG}/create`,
      { nome, slug: completa.slug },
      mensagemSlugEmUso(completa.slug),
    )
    await salvarNoPainelEsperando(
      edicao,
      `/admin/collections/${SLUG}/${outra.id}`,
      { slug: completa.slug },
      mensagemSlugEmUso(completa.slug),
    )

    expect((await payload.count({ collection: SLUG, where: { nome: { equals: nome } } })).totalDocs).toBe(0)
    expect((await payload.findByID({ collection: SLUG, id: outra.id, depth: 0 })).slug).toBe(vazia.slug)
  } finally {
    await edicao.close()
    await page.close()
    await soltarTravas(payload, userId)
    // Se algum clique tiver salvo, a competição entra na limpeza.
    const { docs } = await payload.find({ collection: SLUG, where: { nome: { equals: nome } }, depth: 0 })
    ids.push(...docs.map((doc) => doc.id))
  }
})

test('slug repetido: com espaços em volta, pela GraphQL e em lote também é recusado; sem login dá 403; o slug de uma Página não conta', async ({
  request,
}) => {
  const outra = (await payload.find({ collection: SLUG, where: { slug: { equals: vazia.slug } }, depth: 0 })).docs[0]
  const nome = `Repetida QA E2E ${suffix}`
  const lote: (number | string)[] = []
  for (const n of [1, 2]) {
    const doc = await payload.create({ collection: SLUG, data: { nome, slug: `e2e-repetida-lote${n}-${suffix}`, ordem: 999 } })
    lote.push(doc.id)
    ids.push(doc.id)
  }
  const paginas: (number | string)[] = []

  try {
    // Sem login, a recusa é de acesso: o validate nem chega a rodar.
    const visitante = await request.post(`/api/${SLUG}`, { data: { nome, slug: completa.slug, ordem: 999 } })
    expect(visitante.status()).toBe(403)

    await loginRest(request)

    // Os espaços em volta saem antes do validate, então o slug é reconhecido.
    const comEspacos = await request.post(`/api/${SLUG}`, { data: { nome, slug: `  ${completa.slug}  `, ordem: 999 } })
    const corpoEspacos = await comEspacos.json()
    if (corpoEspacos?.doc?.id !== undefined) ids.push(corpoEspacos.doc.id)
    expect(comEspacos.status()).toBe(400)
    expect(mensagensDoCampo(corpoEspacos, 'slug')).toEqual([mensagemSlugEmUso(completa.slug)])

    // GraphQL: criar e editar com slug de outra são recusados em português;
    // editar mandando o próprio slug continua valendo.
    const nomes = nomesDasMutacoes(payload)
    const criar = nomes.find((n) => /^createCompetic/.test(n))
    const editar = nomes.find((n) => /^updateCompetic/.test(n))
    expect(criar && editar).toBeTruthy()
    const gql = async (query: string) => (await request.post('/api/graphql', { data: { query } })).json()

    const criada = await gql(`mutation { ${criar}(data: { nome: "${nome}", slug: "${completa.slug}", ordem: 999 }) { id } }`)
    if (criada?.data?.[criar!]?.id !== undefined) ids.push(criada.data[criar!].id)
    expect(mensagensDoCampoGraphql(criada, 'slug')).toEqual([mensagemSlugEmUso(completa.slug)])

    const editada = await gql(`mutation { ${editar}(id: ${outra.id}, data: { slug: "${completa.slug}" }) { id slug } }`)
    expect(mensagensDoCampoGraphql(editada, 'slug')).toEqual([mensagemSlugEmUso(completa.slug)])
    const propria = await gql(`mutation { ${editar}(id: ${outra.id}, data: { slug: "${vazia.slug}" }) { id slug } }`)
    expect(propria.data?.[editar!]?.slug).toBe(vazia.slug)

    // Em lote, para o slug de outra: ninguém muda. (O Payload resume o erro
    // de cada documento em "The following field is invalid", como no #32.)
    const alvo = `where[id][in]=${lote.join(',')}`
    const loteRepetido = await request.patch(`/api/${SLUG}?${alvo}`, { data: { slug: completa.slug } })
    const corpoLote = await loteRepetido.json()
    expect(loteRepetido.status()).toBe(400)
    expect(corpoLote.docs).toEqual([])
    expect(corpoLote.errors?.map((e: { id: unknown }) => e.id).sort()).toEqual([...lote].sort())

    // Em lote, as duas para o mesmo slug livre: no máximo uma fica com ele
    // (o índice único segura a outra) e a resposta não é erro de servidor.
    const novo = `e2e-repetida-novo-${suffix}`
    const loteIgual = await request.patch(`/api/${SLUG}?${alvo}`, { data: { slug: novo } })
    expect(loteIgual.status()).toBeLessThan(500)
    expect((await payload.count({ collection: SLUG, where: { slug: { equals: novo } } })).totalDocs).toBeLessThanOrEqual(1)

    // A checagem é por coleção: uma Página pode usar o slug de uma competição.
    const pagina = await request.post('/api/paginas', { data: { titulo: nome, slug: completa.slug } })
    const corpoPagina = await pagina.json()
    if (corpoPagina?.doc?.id !== undefined) paginas.push(corpoPagina.doc.id)
    expect(pagina.status()).toBe(201)

    expect((await payload.count({ collection: SLUG, where: { slug: { equals: completa.slug } } })).totalDocs).toBe(1)
    expect((await payload.findByID({ collection: SLUG, id: outra.id, depth: 0 })).slug).toBe(vazia.slug)
  } finally {
    if (paginas.length > 0) await payload.delete({ collection: 'paginas', where: { id: { in: paginas } } })
    // Se algo tiver sido criado com o nome do teste, entra na limpeza.
    const { docs } = await payload.find({ collection: SLUG, where: { nome: { equals: nome } }, depth: 0 })
    ids.push(...docs.map((doc) => doc.id).filter((id) => !ids.includes(id)))
  }
})
