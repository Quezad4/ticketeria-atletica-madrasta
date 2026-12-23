import { expect, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { existsSync } from 'fs'
import path from 'path'
import { getPayload, type Payload } from 'payload'

import { MEDIA_STATIC_DIR } from '../../src/collections/Media'
import { mensagemMidiaInexistente } from '../../src/lib/midia'
import config from '../../src/payload.config'
import { idDeMidiaInexistente } from './midia'

// Patrocinadores (issue #14): na página inicial, a faixa mostra só os
// ativos, na ordem do campo ordem; visitante não altera nada; o link só
// aceita http:// ou https://.
//
// O teste usa a Local API do Payload (no banco do seu .env) para criar um
// usuário, um logo e patrocinadores temporários, com nomes fictícios. No fim,
// apaga tudo o que criou.

const SLUG = 'patrocinadores'

// PNG 1x1 válido, só para o logo de teste.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const suffix = randomBytes(4).toString('hex')
const admin = {
  email: `e2e-patrocinadores-${suffix}@example.com`,
  password: randomBytes(18).toString('base64url'),
}

const nomes = {
  comLink: `Patrocinador Com Link E2E ${suffix}`,
  semLink: `Patrocinador Sem Link E2E ${suffix}`,
  inativo: `Patrocinador Inativo E2E ${suffix}`,
}
const LINK = 'https://patrocinador.example.com/'

test.describe.configure({ mode: 'serial' })

let payload: Payload
let userId: number | string | undefined
let mediaId: number | string | undefined
const ids: Record<keyof typeof nomes, number | string> = { comLink: '', semLink: '', inativo: '' }
const extraIds: (number | string)[] = []
// Mídias criadas pelos testes de exclusão; apagadas no fim, depois dos patrocinadores.
const extraMediaIds: (number | string)[] = []

test.beforeAll(async ({ request }) => {
  // Faz o servidor de dev subir o Payload (e criar as tabelas) antes de a
  // Local API deste processo se conectar ao mesmo banco.
  expect((await request.get(`/api/${SLUG}`)).status()).toBe(200)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  // Chave própria no cache do getPayload: o destroy() do afterAll de outro
  // spec (ex.: diretoria) fecharia a instância padrão que este spec receberia
  // no mesmo processo do Playwright, como acontece com --workers=1 (padrão no CI).
  payload = await getPayload({ config, key: 'e2e-patrocinadores' })

  const user = await payload.create({ collection: 'users', data: admin })
  userId = user.id

  const media = await payload.create({
    collection: 'media',
    data: { alt: `Logo de teste ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `patrocinador-e2e-${suffix}.png`, size: PNG_1X1.length },
  })
  mediaId = media.id

  // Cadastrados fora de ordem de propósito: a faixa é que ordena. Ordens altas
  // para ficarem depois de patrocinadores reais que existam no banco.
  const docs = {
    comLink: { nome: nomes.comLink, logo: media.id, link: LINK, ordem: 991, ativo: true },
    inativo: { nome: nomes.inativo, logo: media.id, link: LINK, ordem: 989, ativo: false },
    semLink: { nome: nomes.semLink, logo: media.id, ordem: 990, ativo: true },
  } as const
  for (const [key, data] of Object.entries(docs)) {
    const doc = await payload.create({ collection: SLUG, data })
    ids[key as keyof typeof nomes] = doc.id
  }
})

test.afterAll(async () => {
  if (!payload) return
  for (const id of [...Object.values(ids), ...extraIds]) {
    if (id !== '') await payload.delete({ collection: SLUG, id })
  }
  if (mediaId !== undefined) await payload.delete({ collection: 'media', id: mediaId })
  for (const id of extraMediaIds) {
    await payload.delete({ collection: 'media', where: { id: { equals: id } } })
  }
  if (userId !== undefined) await payload.delete({ collection: 'users', id: userId })
  await payload.destroy()
})

test('visitante lê os Patrocinadores, mas não cria, edita nem exclui', async ({ request }) => {
  expect((await request.get(`/api/${SLUG}`)).status()).toBe(200)

  const create = await request.post(`/api/${SLUG}`, {
    data: { nome: `Invasor ${suffix}`, logo: mediaId, ativo: true },
  })
  expect(create.status()).toBe(403)

  const id = ids.comLink
  expect((await request.patch(`/api/${SLUG}/${id}`, { data: { link: 'https://invasor.example.com' } })).status()).toBe(
    403,
  )
  expect((await request.delete(`/api/${SLUG}/${id}`)).status()).toBe(403)

  const doc = await payload.findByID({ collection: SLUG, id })
  expect(doc.link).toBe(LINK)
  expect((await payload.find({ collection: SLUG, where: { nome: { equals: `Invasor ${suffix}` } } })).totalDocs).toBe(0)
})

test('logado no /admin cadastra patrocinador; link só com http:// ou https://', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  for (const link of ['javascript:alert(1)', 'ftp://patrocinador.example.com', 'patrocinador.example.com']) {
    const res = await request.post(`/api/${SLUG}`, {
      data: { nome: `Link Errado ${suffix}`, logo: mediaId, link, ativo: false },
    })
    const status = res.status()
    // Se o cadastro passar, apaga na hora para não sobrar lixo no banco.
    if (status === 201) extraIds.push((await res.json()).doc.id)
    expect(status, link).toBe(400)
  }

  const semLogo = await request.post(`/api/${SLUG}`, { data: { nome: `Sem Logo ${suffix}`, ativo: false } })
  if (semLogo.status() === 201) extraIds.push((await semLogo.json()).doc.id)
  expect(semLogo.status()).toBe(400)

  const espacos = await request.post(`/api/${SLUG}`, { data: { nome: '   ', logo: mediaId, ativo: false } })
  if (espacos.status() === 201) extraIds.push((await espacos.json()).doc.id)
  expect(espacos.status()).toBe(400)

  // Inativo, para não mudar o que a página mostra nos outros testes.
  const valido = await request.post(`/api/${SLUG}`, {
    data: { nome: `Cadastro REST ${suffix}`, logo: mediaId, link: 'http://patrocinador.example.com', ativo: false },
  })
  expect(valido.status()).toBe(201)
  extraIds.push((await valido.json()).doc.id)
})

// Issue #26: logo com id que não existe na Mídia (apagado, acima do inteiro
// do Postgres ou com casas decimais) dá 400 com mensagem clara, não 500.
test('logo com id de Mídia inexistente ou fora do inteiro é recusado com 400 e mensagem clara', async ({
  request,
}) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)
  const apagado = await idDeMidiaInexistente(payload, `patrocinadores-${suffix}`)
  const nome = `Logo Inexistente ${suffix}`
  const id = ids.inativo

  for (const logo of [apagado, 2_147_483_648, 1.5]) {
    // Inativo, para não mudar o que a página mostra nos outros testes.
    const criar = await request.post(`/api/${SLUG}`, { data: { nome, logo, ativo: false } })
    // Se o cadastro passar, apaga no fim para não sobrar lixo no banco.
    if (criar.status() === 201) extraIds.push((await criar.json()).doc.id)
    expect(criar.status(), `logo ${logo}`).toBe(400)
    expect(JSON.stringify(await criar.json()), `logo ${logo}`).toContain(mensagemMidiaInexistente([logo]))

    const editar = await request.patch(`/api/${SLUG}/${id}`, { data: { logo } })
    expect(editar.status(), `logo ${logo} na edição`).toBe(400)
    expect(JSON.stringify(await editar.json()), `logo ${logo} na edição`).toContain(mensagemMidiaInexistente([logo]))
  }
  expect((await payload.find({ collection: SLUG, where: { nome: { equals: nome } } })).totalDocs).toBe(0)
  expect((await payload.findByID({ collection: SLUG, id, depth: 0 })).logo).toBe(mediaId)
})

test('a página inicial mostra só os patrocinadores ativos, na ordem, com link em nova aba', async ({
  page,
  request,
}) => {
  await page.goto('/')
  const faixa = page.getByRole('region', { name: 'Patrocinadores' })
  await expect(faixa.getByRole('heading', { level: 2, name: 'Patrocinadores' })).toBeVisible()

  // Inativo não aparece.
  await expect(page.getByRole('img', { name: nomes.inativo })).toHaveCount(0)
  await expect(page.getByText(`Cadastro REST ${suffix}`)).toHaveCount(0)

  // Pela ordem: Sem Link (990) antes de Com Link (991).
  const itens = faixa.getByRole('listitem').filter({ has: page.getByRole('img', { name: new RegExp(suffix) }) })
  await expect(itens).toHaveCount(2)
  await expect(itens.nth(0).getByRole('img')).toHaveAccessibleName(nomes.semLink)
  await expect(itens.nth(1).getByRole('img')).toHaveAccessibleName(nomes.comLink)

  // Logo com link: nova aba, sem dar acesso à nossa página (noopener noreferrer).
  const link = faixa.getByRole('link', { name: `${nomes.comLink} (abre em nova aba)` })
  await expect(link).toHaveAttribute('href', LINK)
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')

  // Logo sem link: não vira link.
  await expect(itens.nth(0).getByRole('link')).toHaveCount(0)

  // O logo carrega do /api/media.
  const logo = itens.nth(1).getByRole('img')
  const src = await logo.getAttribute('src')
  expect(src).toBeTruthy()
  expect((await request.get(src!)).status()).toBe(200)
  // Com a home completa (issue #16), a faixa pode ficar bem abaixo da dobra e
  // o logo (loading="lazy") só carrega quando chega perto da tela: rola até ele.
  await logo.scrollIntoViewIfNeeded()
  await expect(logo).toHaveJSProperty('complete', true)
})

test('no celular (360 px) a página inicial com a faixa não tem rolagem horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')

  await expect(page.getByRole('img', { name: nomes.comLink })).toBeVisible()
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(scrollWidth).toBeLessThanOrEqual(360)
})

test('patrocinador desativado sai da faixa; sem nenhum ativo, a faixa some', async ({ page }) => {
  await payload.update({ collection: SLUG, id: ids.comLink, data: { ativo: false } })
  await payload.update({ collection: SLUG, id: ids.semLink, data: { ativo: false } })

  await page.goto('/')
  await expect(page.getByRole('img', { name: new RegExp(suffix) })).toHaveCount(0)

  // Se o seu banco tiver patrocinadores reais ativos, a faixa continua com eles.
  const outrosAtivos = await payload.count({ collection: SLUG, where: { ativo: { equals: true } } })
  const titulo = page.getByRole('heading', { name: 'Patrocinadores' })
  if (outrosAtivos.totalDocs === 0) {
    await expect(titulo).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Patrocinadores' })).toHaveCount(0)
  } else {
    await expect(titulo).toBeVisible()
  }
})

// Testes do QA (PR #30): GraphQL e links disfarçados.

test('visitante também não altera os Patrocinadores pela API GraphQL', async ({ request }) => {
  const schema = await (
    await request.post('/api/graphql', { data: { query: '{ __schema { mutationType { fields { name } } } }' } })
  ).json()
  const names = (schema.data.__schema.mutationType.fields as { name: string }[])
    .map((f) => f.name)
    .filter((name) => /^(create|update|delete|duplicate)Patrocinador/.test(name))
  expect(names).toHaveLength(4)

  const id = ids.comLink
  for (const name of names) {
    const query = name.startsWith('create')
      ? `mutation { ${name}(data: { nome: "Invasor ${suffix}", logo: ${mediaId} }) { id } }`
      : name.startsWith('delete')
        ? `mutation { ${name}(id: ${id}) { id } }`
        : // update e duplicate (o duplicate exige data, porque o nome é obrigatório)
          `mutation { ${name}(id: ${id}, data: { nome: "Invasor ${suffix}", link: "https://invasor.example.com" }) { id } }`
    const body = await (await request.post('/api/graphql', { data: { query } })).json()
    expect(body.errors?.[0]?.extensions?.statusCode, name).toBe(403)
  }

  const doc = await payload.findByID({ collection: SLUG, id })
  expect(doc.link).toBe(LINK)
  expect((await payload.count({ collection: SLUG, where: { nome: { equals: `Invasor ${suffix}` } } })).totalDocs).toBe(0)
  expect((await payload.count({ collection: SLUG, where: { nome: { like: suffix } } })).totalDocs).toBe(
    Object.keys(ids).length + extraIds.length,
  )
})

test('links disfarçados também são recusados; espaços nas pontas são removidos', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  for (const link of [
    ' JaVaScRiPt:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    '//malicioso.example',
    '/\\malicioso.example',
    'http:/malicioso.example',
    'https://',
    'mailto:contato@example.com',
  ]) {
    const res = await request.post(`/api/${SLUG}`, {
      data: { nome: `Link Disfarçado ${suffix}`, logo: mediaId, link, ativo: false },
    })
    if (res.status() === 201) extraIds.push((await res.json()).doc.id)
    expect(res.status(), JSON.stringify(link)).toBe(400)
  }

  const ok = await request.post(`/api/${SLUG}`, {
    data: { nome: `Link Com Espaços ${suffix}`, logo: mediaId, link: `  ${LINK}  `, ativo: false },
  })
  expect(ok.status()).toBe(201)
  const { doc } = await ok.json()
  extraIds.push(doc.id)
  expect(doc.link).toBe(LINK)
})

// Correção do PR #30: imagem usada como logo não pode ser apagada da Mídia.

test('apagar da Mídia o logo de um patrocinador é recusado com mensagem clara, sem apagar o arquivo', async ({
  page,
  request,
}) => {
  const media = await payload.create({
    collection: 'media',
    data: { alt: `Logo em uso ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `logo-em-uso-e2e-${suffix}.png`, size: PNG_1X1.length },
  })
  extraMediaIds.push(media.id)
  const ativo = await payload.create({
    collection: SLUG,
    data: { nome: `Logo Em Uso Ativo E2E ${suffix}`, logo: media.id, ordem: 992, ativo: true },
  })
  const inativo = await payload.create({
    collection: SLUG,
    data: { nome: `Logo Em Uso Inativo E2E ${suffix}`, logo: media.id, ordem: 993, ativo: false },
  })
  extraIds.push(ativo.id, inativo.id)
  const arquivo = media.url!
  const noDisco = path.join(MEDIA_STATIC_DIR, media.filename!)
  expect(existsSync(noDisco)).toBe(true)

  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  // Pelo id (botão Delete do documento) e pela lista (exclusão em lote).
  const porId = await request.delete(`/api/media/${media.id}`)
  expect(porId.status()).toBe(400)
  const mensagem = (await porId.json()).errors[0].message as string
  expect(mensagem).toContain(`"${ativo.nome}"`)
  expect(mensagem).toContain(`"${inativo.nome}"`)
  expect(mensagem).toContain('Troque os logos ou exclua os patrocinadores antes de apagar a imagem.')

  const emLote = await request.delete(`/api/media?where[id][equals]=${media.id}`)
  expect(emLote.status()).toBe(400)
  expect(JSON.stringify(await emLote.json())).toContain('Troque os logos')

  // Nada foi apagado: a mídia, o arquivo e o logo na faixa continuam.
  expect((await payload.count({ collection: 'media', where: { id: { equals: media.id } } })).totalDocs).toBe(1)
  expect(existsSync(noDisco)).toBe(true)
  expect((await request.get(arquivo)).status()).toBe(200)
  await page.goto('/')
  const logo = page.getByRole('img', { name: ativo.nome })
  await expect(logo).toBeVisible()
  await logo.scrollIntoViewIfNeeded() // loading="lazy" abaixo da dobra, como no teste da faixa
  await expect(logo).toHaveJSProperty('complete', true)
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
})

test('depois de trocar o logo dos patrocinadores, a imagem antiga pode ser apagada', async ({ request }) => {
  const media = await payload.create({
    collection: 'media',
    data: { alt: `Logo antigo ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `logo-antigo-e2e-${suffix}.png`, size: PNG_1X1.length },
  })
  extraMediaIds.push(media.id)
  const ativo = await payload.create({
    collection: SLUG,
    data: { nome: `Troca Ativo E2E ${suffix}`, logo: media.id, ordem: 994, ativo: true },
  })
  const inativo = await payload.create({
    collection: SLUG,
    data: { nome: `Troca Inativo E2E ${suffix}`, logo: media.id, ordem: 994, ativo: false },
  })
  extraIds.push(ativo.id, inativo.id)
  const noDisco = path.join(MEDIA_STATIC_DIR, media.filename!)

  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  // Trocar só um não basta: o outro (mesmo inativo) ainda usa a imagem.
  expect((await request.patch(`/api/${SLUG}/${ativo.id}`, { data: { logo: mediaId } })).status()).toBe(200)
  const recusada = await request.delete(`/api/media/${media.id}`)
  expect(recusada.status()).toBe(400)
  const mensagem = (await recusada.json()).errors[0].message as string
  expect(mensagem).toBe(
    `Esta imagem é o logo do patrocinador "${inativo.nome}". Troque o logo ou exclua o patrocinador antes de apagar a imagem.`,
  )
  expect(existsSync(noDisco)).toBe(true)

  expect((await request.patch(`/api/${SLUG}/${inativo.id}`, { data: { logo: mediaId } })).status()).toBe(200)
  expect((await request.delete(`/api/media/${media.id}`)).status()).toBe(200)
  expect((await payload.count({ collection: 'media', where: { id: { equals: media.id } } })).totalDocs).toBe(0)
  expect(existsSync(noDisco)).toBe(false)
})

test('a faixa mostra todos os ativos, mesmo com mais de 100 cadastrados', async ({ page }) => {
  const lote: (number | string)[] = []
  try {
    for (let i = 1; i <= 101; i++) {
      const n = String(i).padStart(3, '0')
      const doc = await payload.create({
        collection: SLUG,
        data: { nome: `Lote E2E ${suffix} ${n}`, logo: mediaId as number, ativo: true },
      })
      lote.push(doc.id)
    }

    await page.goto('/')
    const faixa = page.getByRole('region', { name: 'Patrocinadores' })
    await expect(faixa.getByRole('img', { name: new RegExp(`^Lote E2E ${suffix} `) })).toHaveCount(101)
  } finally {
    for (const id of lote) await payload.delete({ collection: SLUG, id })
  }
})
