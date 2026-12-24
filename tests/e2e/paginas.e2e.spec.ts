import { type APIRequestContext, expect, type Page, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { mensagemMidiaInexistente } from '../../src/lib/midia'
import { mensagemSlugEmUso } from '../../src/lib/slug'
import config from '../../src/payload.config'
import type { Pagina } from '../../src/payload-types'
import { duplicarPelaApi, duplicarPeloPainel, soltarTravas } from './duplicar'
import { nomesDasMutacoes } from './graphql'
import { gotoComMenuPronto, menu } from './menu'
import { idDeMidiaInexistente } from './midia'
import { mensagensDoCampo, mensagensDoCampoGraphql, salvarNoPainelEsperando } from './slug-repetido'

// Páginas (issue #15): página cadastrada abre em /<slug>, a /associacao abre
// quando existe a Página "associacao", slug que é rota do site é recusado com
// mensagem clara, slug inexistente dá 404 e visitante não altera nada.
//
// O teste usa a Local API do Payload (no banco do seu .env) para criar um
// usuário, uma imagem e páginas temporárias, e apaga tudo no fim. Se a Página
// "associacao" já existir, ela é usada como está e não é apagada.

const SLUG = 'paginas'

// PNG 1x1 válido, só para a imagem de teste.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const suffix = randomBytes(4).toString('hex')
const admin = {
  email: `e2e-paginas-${suffix}@example.com`,
  password: randomBytes(18).toString('base64url'),
}

const completa = { titulo: `Estatuto E2E ${suffix}`, slug: `e2e-estatuto-${suffix}` }
const vazia = { titulo: `PaginaComTituloMuitoLongoSemEspacoNenhum${suffix}`, slug: `e2e-vazia-${suffix}` }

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
const conteudo = (...children: object[]): Pagina['conteudo'] => ({
  root: {
    type: 'root',
    version: 1,
    direction: 'ltr' as const,
    format: '',
    indent: 0,
    children: [
      { type: 'paragraph', version: 1, direction: 'ltr', format: '', indent: 0, textFormat: 0, children },
    ],
  },
})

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
  // spec não pode fechar a instância deste, como acontece com --workers=1
  // (padrão no CI), e vice-versa.
  payload = await getPayload({ config, key: 'e2e-paginas' })

  const user = await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })
  userId = user.id

  const media = await payload.create({
    collection: 'media',
    data: { alt: `Assembleia E2E ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `pagina-e2e-${suffix}.png`, size: PNG_1X1.length },
  })
  mediaId = media.id

  const paginas = [
    {
      ...completa,
      imagem: media.id,
      conteudo: conteudo(
        textNode(`Regras da Atlética ${suffix}. `),
        linkNode('https://example.com/', 'Documento'),
        textNode(' '),
        linkNode('javascript:alert(1)', 'Clique aqui'),
      ),
    },
    vazia,
  ]
  for (const data of paginas) {
    const doc = await payload.create({ collection: SLUG, data })
    ids.push(doc.id)
  }

  const { totalDocs } = await payload.find({ collection: SLUG, where: { slug: { equals: 'associacao' } }, limit: 1 })
  if (totalDocs === 0) {
    const doc = await payload.create({
      collection: SLUG,
      data: { titulo: 'Associação', slug: 'associacao', conteudo: conteudo(textNode(`Seja sócio ${suffix}.`)) },
    })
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

test('visitante lê as Páginas, mas não cria, edita nem exclui', async ({ request }) => {
  expect((await request.get(`/api/${SLUG}`)).status()).toBe(200)

  const invasora = { titulo: `Invasora ${suffix}`, slug: `invasora-${suffix}` }
  expect((await request.post(`/api/${SLUG}`, { data: invasora })).status()).toBe(403)

  const id = ids[0]
  expect((await request.patch(`/api/${SLUG}/${id}`, { data: { titulo: 'Alterado' } })).status()).toBe(403)
  expect((await request.delete(`/api/${SLUG}/${id}`)).status()).toBe(403)

  expect((await payload.findByID({ collection: SLUG, id })).titulo).toBe(completa.titulo)
  expect((await payload.find({ collection: SLUG, where: { slug: { equals: invasora.slug } } })).totalDocs).toBe(0)
})

test('logado no /admin: slug de rota do site é recusado com mensagem clara', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  for (const slug of ['admin', 'api', 'diretoria', 'modalidades', 'competicoes', 'patrocinadores', 'media']) {
    const res = await request.post(`/api/${SLUG}`, { data: { titulo: `Colisão ${suffix}`, slug } })
    // Se o cadastro passar, apaga na hora para não afetar os próximos testes.
    if (res.status() === 201) await payload.delete({ collection: SLUG, id: (await res.json()).doc.id })
    expect(res.status(), `slug ${slug}`).toBe(400)
    expect(JSON.stringify(await res.json()), `slug ${slug}`).toContain(
      `O endereço /${slug} já é usado pelo site. Escolha outro slug.`,
    )
  }
})

test('logado no /admin: slug é único e validado; título só com espaços é recusado', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const tentativas = [
    { titulo: `Outra ${suffix}`, slug: completa.slug },
    { titulo: `Slug Errado ${suffix}`, slug: 'Quem Somos' },
    { titulo: '   ', slug: `e2e-branco-${suffix}` },
  ]
  for (const data of tentativas) {
    const res = await request.post(`/api/${SLUG}`, { data })
    if (res.status() === 201) await payload.delete({ collection: SLUG, id: (await res.json()).doc.id })
    expect(res.status(), `slug ${data.slug}`).toBe(400)
  }

  const valida = await request.post(`/api/${SLUG}`, { data: { titulo: `Cadastro REST ${suffix}`, slug: `e2e-rest-${suffix}` } })
  expect(valida.status()).toBe(201)
  ids.push((await valida.json()).doc.id)
})

test('página cadastrada abre pelo slug, com imagem e texto', async ({ page }) => {
  const res = await page.goto(`/${completa.slug}`)
  expect(res?.status()).toBe(200)
  await expect(page).toHaveTitle(`${completa.titulo} | Atlética Madrasta`)

  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(completa.titulo)
  await expect(main).toContainText(`Regras da Atlética ${suffix}.`)

  const imagem = main.getByRole('img', { name: `Assembleia E2E ${suffix}` })
  await expect(imagem).toBeVisible()
  // Espera o carregamento terminar antes de conferir que a imagem abriu.
  await expect(imagem).toHaveJSProperty('complete', true)
  expect(await imagem.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)

  await expect(main.getByRole('link', { name: 'Documento' })).toHaveAttribute('href', 'https://example.com/')
  // Link com javascript: vira texto sem link.
  await expect(main.getByText('Clique aqui')).toBeVisible()
  await expect(main.getByRole('link', { name: 'Clique aqui' })).toHaveCount(0)
})

test('página sem imagem e sem texto mostra só o título', async ({ page }) => {
  await page.goto(`/${vazia.slug}`)
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(vazia.titulo)
  await expect(main.getByRole('img')).toHaveCount(0)
  await expect(main.locator('p')).toHaveCount(0)
})

test('a /associacao abre pelo menu', async ({ page }) => {
  await gotoComMenuPronto(page)
  await menu(page).getByRole('link', { name: 'Associação' }).click()
  await expect(page).toHaveURL(/\/associacao$/, { timeout: 15_000 })
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
})

test('slug inexistente ou fora do formato dá 404', async ({ page }) => {
  for (const slug of [`nao-existe-${suffix}`, 'Associacao', 'favicon.ico', 'jim%2F..']) {
    const res = await page.goto(`/${slug}`)
    expect(res?.status(), slug).toBe(404)
    // A 404 do site (#35), em português e com o layout, não a padrão do Next.
    await expect(page.getByRole('heading', { level: 1, name: 'Página não encontrada' }), slug).toBeVisible()
    await expect(page.getByRole('contentinfo'), slug).toBeVisible()
  }
})

test('rotas próprias continuam com a página delas', async ({ page }) => {
  await page.goto('/diretoria')
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText(/^Diretoria/)
})

test('no celular (360 px), sem rolagem lateral', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })

  for (const path of [`/${completa.slug}`, `/${vazia.slug}`, '/associacao']) {
    await page.goto(path)
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
    await expectNoHorizontalScroll(page, 360)
  }
})

// Testes do QA (PR #36): editar para slug reservado e o que o visitante vê.
test('logado no /admin: editar uma Página para slug de rota do site também é recusado', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const res = await request.patch(`/api/${SLUG}/${ids[0]}`, { data: { slug: 'diretoria' } })
  expect(res.status()).toBe(400)
  expect(JSON.stringify(await res.json())).toContain('O endereço /diretoria já é usado pelo site. Escolha outro slug.')
  expect((await payload.findByID({ collection: SLUG, id: ids[0] })).slug).toBe(completa.slug)
})

// Issue #26: imagem de destaque com id que não existe na Mídia (apagado,
// acima do inteiro do Postgres ou com casas decimais) dá 400 com mensagem
// clara, não 500, ao criar e ao editar.
test('imagem de destaque com id de Mídia inexistente ou fora do inteiro é recusada com 400 e mensagem clara', async ({
  request,
}) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)
  const apagado = await idDeMidiaInexistente(payload, `paginas-${suffix}`)
  const titulo = `Imagem Inexistente ${suffix}`
  const id = ids[0]

  for (const [i, imagem] of [apagado, 2_147_483_648, 1.5].entries()) {
    const criar = await request.post(`/api/${SLUG}`, { data: { titulo, slug: `e2e-sem-imagem-${i}-${suffix}`, imagem } })
    // Se o cadastro passar, apaga no fim para não sobrar lixo no banco.
    if (criar.status() === 201) ids.push((await criar.json()).doc.id)
    expect(criar.status(), `imagem ${imagem}`).toBe(400)
    expect(JSON.stringify(await criar.json()), `imagem ${imagem}`).toContain(mensagemMidiaInexistente([imagem]))

    const editar = await request.patch(`/api/${SLUG}/${id}`, { data: { imagem } })
    expect(editar.status(), `imagem ${imagem} na edição`).toBe(400)
    expect(JSON.stringify(await editar.json()), `imagem ${imagem} na edição`).toContain(
      mensagemMidiaInexistente([imagem]),
    )
  }
  expect((await payload.find({ collection: SLUG, where: { titulo: { equals: titulo } } })).totalDocs).toBe(0)
  expect((await payload.findByID({ collection: SLUG, id, depth: 0 })).imagem).toBe(mediaId)
})

test('título com HTML aparece como texto, e link "//outro-site" vira texto sem link', async ({ page }) => {
  const titulo = `<img src=x onerror="window.__xss=1">Sobre ${suffix}`
  const doc = await payload.create({
    collection: SLUG,
    data: {
      titulo,
      slug: `e2e-html-${suffix}`,
      conteudo: conteudo(textNode('Veja '), linkNode('//evil.example/', 'este site')),
    },
  })
  ids.push(doc.id)

  await page.goto(`/e2e-html-${suffix}`)
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(titulo)
  await expect(main.getByRole('img')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()

  await expect(main.getByText('este site')).toBeVisible()
  await expect(main.getByRole('link', { name: 'este site' })).toHaveCount(0)
})

// Duplicar (issue #41): Páginas tinha o mesmo problema das Competições (o
// Payload punha " - Copy" no slug e a cópia era recusada). Mesma correção.

const loginRest = async (request: APIRequestContext) =>
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

test('duplicar pela API: a cópia ganha <slug>-copia, depois -copia-2; slug no corpo continua valendo', async ({
  request,
}) => {
  await loginRest(request)
  const original = await payload.findByID({ collection: SLUG, id: ids[0], depth: 0 })
  expect(original.slug).toBe(completa.slug)

  const primeira = await duplicarPelaApi(request, SLUG, original.id, ids)
  expect(primeira.status).toBe(200)
  expect(primeira.doc).toMatchObject({ slug: `${completa.slug}-copia`, titulo: completa.titulo })
  expect((await request.get(`/${completa.slug}-copia`)).status()).toBe(200)

  const segunda = await duplicarPelaApi(request, SLUG, original.id, ids)
  expect(segunda.status).toBe(200)
  expect(segunda.doc.slug).toBe(`${completa.slug}-copia-2`)

  const comSlug = await duplicarPelaApi(request, SLUG, original.id, ids, { slug: `e2e-dup-outra-${suffix}` })
  expect(comSlug.status).toBe(200)
  expect(comSlug.doc.slug).toBe(`e2e-dup-outra-${suffix}`)

  // Slug do corpo fora do formato ou de rota do site: recusado em português.
  const recusas = [
    { slug: 'Outra Pagina', mensagem: 'Use só letras minúsculas sem acento, números e hífens (até 60)' },
    { slug: 'admin', mensagem: 'O endereço /admin já é usado pelo site. Escolha outro slug.' },
  ]
  for (const { slug, mensagem } of recusas) {
    const res = await duplicarPelaApi(request, SLUG, original.id, ids, { slug })
    expect(res.status, slug).toBe(400)
    expect(JSON.stringify(res.corpo), slug).toContain(mensagem)
  }
})

test('duplicar pela API: slug de 60 caracteres gera cópias com no máximo 60', async ({ request }) => {
  await loginRest(request)
  const slug = `e2e-dup-longa-${suffix}-`.padEnd(60, 'x')
  expect(slug).toHaveLength(60)
  const original = await payload.create({ collection: SLUG, data: { titulo: `Longa E2E ${suffix}`, slug } })
  ids.push(original.id)

  for (const esperado of [`${slug.slice(0, 54)}-copia`, `${slug.slice(0, 52)}-copia-2`]) {
    const { status, doc } = await duplicarPelaApi(request, SLUG, original.id, ids)
    expect(status).toBe(200)
    expect(doc.slug).toBe(esperado)
    expect(doc.slug.length).toBeLessThanOrEqual(60)
  }
})

// Teste do QA (PR #52): sem login, duplicar continua recusado.
test('duplicar sem login é recusado com 403 e não cria cópia', async ({ request }) => {
  const original = (await payload.find({ collection: SLUG, where: { slug: { equals: completa.slug } }, depth: 0 })).docs[0]
  const copias = async () =>
    (await payload.count({ collection: SLUG, where: { slug: { contains: `${completa.slug}-copia` } } })).totalDocs
  const antes = await copias()

  const { status } = await duplicarPelaApi(request, SLUG, original.id, ids)
  expect(status).toBe(403)
  expect(await copias()).toBe(antes)
})

test('no painel, Duplicate cria a cópia com <slug>-copia e abre a cópia', async ({ page }) => {
  const original = (await payload.find({ collection: SLUG, where: { slug: { equals: vazia.slug } }, depth: 0 })).docs[0]
  await loginRest(page.request)

  try {
    const id = await duplicarPeloPainel(page, SLUG, original.id)
    await expect(page.locator('#field-slug')).toHaveValue(`${vazia.slug}-copia`)
    await expect(page.locator('#field-titulo')).toHaveValue(vazia.titulo)
    expect((await payload.findByID({ collection: SLUG, id, depth: 0 })).slug).toBe(`${vazia.slug}-copia`)
  } finally {
    await page.close()
    await soltarTravas(payload, userId)
    // A cópia entra na limpeza mesmo se o teste falhar no meio.
    const { docs } = await payload.find({ collection: SLUG, where: { slug: { equals: `${vazia.slug}-copia` } }, depth: 0 })
    ids.push(...docs.map((doc) => doc.id))
  }
})

// Issue #53: slug já usado por outra página é recusado com 400 e uma mensagem
// em português no campo slug, ao criar, editar e duplicar, na API e no
// painel. A própria página não conta como repetida.

const paginaPeloSlug = async (slug: string) => {
  const { docs } = await payload.find({ collection: SLUG, where: { slug: { equals: slug } }, limit: 1, depth: 0 })
  expect(docs, slug).toHaveLength(1)
  return docs[0]
}

test('slug repetido pela API: criar, editar e duplicar são recusados em português; editar sem trocar o slug continua valendo', async ({
  request,
}) => {
  await loginRest(request)
  const original = await paginaPeloSlug(completa.slug)
  const outra = await paginaPeloSlug(vazia.slug)
  const titulo = `Repetida E2E ${suffix}`

  for (const slug of [completa.slug, 'associacao']) {
    const res = await request.post(`/api/${SLUG}`, { data: { titulo, slug } })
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
  expect((await payload.count({ collection: SLUG, where: { titulo: { equals: titulo } } })).totalDocs).toBe(0)

  // Slug reservado continua com a mensagem dele, que vem antes.
  const reservado = await request.patch(`/api/${SLUG}/${outra.id}`, { data: { slug: 'admin' } })
  expect(reservado.status()).toBe(400)
  expect(mensagensDoCampo(await reservado.json(), 'slug')).toEqual([
    'O endereço /admin já é usado pelo site. Escolha outro slug.',
  ])

  // Editar mandando o próprio slug, ou sem mandar o slug, continua valendo.
  for (const data of [{ slug: vazia.slug, titulo: vazia.titulo }, { titulo: vazia.titulo }]) {
    const res = await request.patch(`/api/${SLUG}/${outra.id}`, { data })
    expect(res.status(), JSON.stringify(data)).toBe(200)
  }
  expect((await payload.findByID({ collection: SLUG, id: outra.id, depth: 0 })).slug).toBe(vazia.slug)
})

test('slug repetido no painel: criar ou editar mostra a mensagem em português e não salva', async ({ page }) => {
  const outra = await paginaPeloSlug(vazia.slug)
  const titulo = `Repetida Painel E2E ${suffix}`
  await loginRest(page.request)
  // Uma aba para cada formulário: sair de um formulário alterado abriria o
  // aviso de alterações não salvas.
  const edicao = await page.context().newPage()

  try {
    await salvarNoPainelEsperando(
      page,
      `/admin/collections/${SLUG}/create`,
      { titulo, slug: completa.slug },
      mensagemSlugEmUso(completa.slug),
    )
    await salvarNoPainelEsperando(
      edicao,
      `/admin/collections/${SLUG}/${outra.id}`,
      { slug: completa.slug },
      mensagemSlugEmUso(completa.slug),
    )

    expect((await payload.count({ collection: SLUG, where: { titulo: { equals: titulo } } })).totalDocs).toBe(0)
    expect((await payload.findByID({ collection: SLUG, id: outra.id, depth: 0 })).slug).toBe(vazia.slug)
  } finally {
    await edicao.close()
    await page.close()
    await soltarTravas(payload, userId)
    // Se algum clique tiver salvo, a página entra na limpeza.
    const { docs } = await payload.find({ collection: SLUG, where: { titulo: { equals: titulo } }, depth: 0 })
    ids.push(...docs.map((doc) => doc.id))
  }
})

test('slug repetido: com espaços em volta e pela GraphQL também é recusado; sem login dá 403; o slug de uma Competição não conta', async ({
  request,
}) => {
  const outra = await paginaPeloSlug(vazia.slug)
  const titulo = `Repetida QA E2E ${suffix}`
  const competicoes: (number | string)[] = []

  try {
    // Sem login, a recusa é de acesso: o validate nem chega a rodar.
    const visitante = await request.post(`/api/${SLUG}`, { data: { titulo, slug: completa.slug } })
    expect(visitante.status()).toBe(403)

    await loginRest(request)

    // Os espaços em volta saem antes do validate, então o slug é reconhecido.
    const comEspacos = await request.post(`/api/${SLUG}`, { data: { titulo, slug: ` ${completa.slug} ` } })
    const corpoEspacos = await comEspacos.json()
    if (corpoEspacos?.doc?.id !== undefined) ids.push(corpoEspacos.doc.id)
    expect(comEspacos.status()).toBe(400)
    expect(mensagensDoCampo(corpoEspacos, 'slug')).toEqual([mensagemSlugEmUso(completa.slug)])

    // GraphQL: criar e editar com slug de outra são recusados em português;
    // editar mandando o próprio slug continua valendo.
    const nomes = nomesDasMutacoes(payload)
    const criar = nomes.find((n) => /^createPagina/.test(n))
    const editar = nomes.find((n) => /^updatePagina/.test(n))
    expect(criar && editar).toBeTruthy()
    const gql = async (query: string) => (await request.post('/api/graphql', { data: { query } })).json()

    const criada = await gql(`mutation { ${criar}(data: { titulo: "${titulo}", slug: "${completa.slug}" }) { id } }`)
    if (criada?.data?.[criar!]?.id !== undefined) ids.push(criada.data[criar!].id)
    expect(mensagensDoCampoGraphql(criada, 'slug')).toEqual([mensagemSlugEmUso(completa.slug)])

    const editada = await gql(`mutation { ${editar}(id: ${outra.id}, data: { slug: "${completa.slug}" }) { id slug } }`)
    expect(mensagensDoCampoGraphql(editada, 'slug')).toEqual([mensagemSlugEmUso(completa.slug)])
    const propria = await gql(`mutation { ${editar}(id: ${outra.id}, data: { slug: "${vazia.slug}" }) { id slug } }`)
    expect(propria.data?.[editar!]?.slug).toBe(vazia.slug)

    // A checagem é por coleção: uma Competição pode usar o slug de uma página.
    const competicao = await request.post('/api/competicoes', { data: { nome: titulo, slug: completa.slug, ordem: 999 } })
    const corpoCompeticao = await competicao.json()
    if (corpoCompeticao?.doc?.id !== undefined) competicoes.push(corpoCompeticao.doc.id)
    expect(competicao.status()).toBe(201)

    expect((await payload.count({ collection: SLUG, where: { slug: { equals: completa.slug } } })).totalDocs).toBe(1)
    expect((await payload.count({ collection: SLUG, where: { titulo: { equals: titulo } } })).totalDocs).toBe(0)
    expect((await payload.findByID({ collection: SLUG, id: outra.id, depth: 0 })).slug).toBe(vazia.slug)
  } finally {
    if (competicoes.length > 0) await payload.delete({ collection: 'competicoes', where: { id: { in: competicoes } } })
    // Se algo tiver sido criado com o título do teste, entra na limpeza.
    const { docs } = await payload.find({ collection: SLUG, where: { titulo: { equals: titulo } }, depth: 0 })
    ids.push(...docs.map((doc) => doc.id).filter((id) => !ids.includes(id)))
  }
})
