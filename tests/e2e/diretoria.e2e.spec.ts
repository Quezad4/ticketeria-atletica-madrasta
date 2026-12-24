import { type APIRequestContext, expect, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { mensagemMidiaInexistente } from '../../src/lib/midia'
import config from '../../src/payload.config'
import { idDeMidiaInexistente } from './midia'

// Diretoria (issue #11): membro cadastrado aparece na /diretoria, só a gestão
// mais recente, agrupada por setor; visitante não altera nada.
// Issue #27: visitante só lê a gestão atual e as fotos em uso público, na API
// e no arquivo; logado no /admin lê e gerencia todas as gestões.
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
  antigoComModalidade: `Anterior Modalidade E2E ${suffix}`,
  modalidade: `Modalidade E2E ${suffix}`,
  novaGestao: `Nova Gestão E2E ${suffix}`,
}

test.describe.configure({ mode: 'serial' })

let payload: Payload
let ano: number
let userId: number | string | undefined
let mediaId: number | string | undefined
// Foto usada só por um membro da gestão anterior: deixa de ser pública.
let fotoAntigaId: number | string | undefined
// Foto de um membro da gestão anterior que também é imagem de uma modalidade: continua pública.
let fotoModalidadeId: number | string | undefined
let modalidadeId: number | string | undefined
let antigoId: number | string | undefined
const memberIds: (number | string)[] = []

async function criarFoto(nome: string) {
  const media = await payload.create({
    collection: 'media',
    data: { alt: `${nome} ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `diretoria-e2e-${nome.toLowerCase().replace(/\W+/g, '-')}-${suffix}.png`, size: PNG_1X1.length },
  })
  return media.id
}

/** Endereço do arquivo da foto (/api/media/file/...), lido sem as regras de acesso. */
async function urlDoArquivo(id: number | string | undefined) {
  const media = await payload.findByID({ collection: 'media', id: id! })
  expect(media.url).toMatch(/^\/api\/media\/file\//)
  return media.url!
}

test.beforeAll(async ({ request }) => {
  // Faz o servidor de dev subir o Payload (e criar as tabelas) antes de a
  // Local API deste processo se conectar ao mesmo banco.
  expect((await request.get(`/api/${SLUG}`)).status()).toBe(200)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config })

  // Gestão nova, acima de qualquer uma já cadastrada, para ser a "mais recente".
  const latest = await payload.find({ collection: SLUG, sort: '-gestao', limit: 1, depth: 0 })
  ano = Math.max(latest.docs[0]?.gestao ?? 0, new Date().getFullYear()) + 1

  const user = await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })
  userId = user.id

  const media = await payload.create({
    collection: 'media',
    data: { alt: `Foto de teste ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `diretoria-e2e-${suffix}.png`, size: PNG_1X1.length },
  })
  mediaId = media.id
  fotoAntigaId = await criarFoto('Foto antiga')
  fotoModalidadeId = await criarFoto('Foto modalidade')

  const modalidade = await payload.create({
    collection: 'modalidades',
    data: { nome: nomes.modalidade, imagem: fotoModalidadeId as number, ordem: 999 },
  })
  modalidadeId = modalidade.id

  const membros = [
    // Cadastrados fora de ordem de propósito: a página é que ordena.
    { nome: nomes.patrocinio, setor: 'patrocinio', gestao: ano, ordem: 1 },
    { nome: nomes.vice, cargo: 'Vice-presidente', setor: 'presidencia', gestao: ano, ordem: 2 },
    { nome: nomes.marketing, setor: 'marketing', gestao: ano },
    { nome: nomes.presidente, cargo: 'Presidente', setor: 'presidencia', gestao: ano, ordem: 1, foto: media.id },
    { nome: nomes.longo, setor: 'eventos', gestao: ano },
    { nome: nomes.antigo, cargo: 'Presidente', setor: 'presidencia', gestao: ano - 1, ordem: 0, foto: fotoAntigaId as number },
    { nome: nomes.antigoComModalidade, setor: 'esportivo', gestao: ano - 1, foto: fotoModalidadeId as number },
  ] as const
  for (const data of membros) {
    const doc = await payload.create({ collection: SLUG, data })
    memberIds.push(doc.id)
    if (data.nome === nomes.antigo) antigoId = doc.id
  }
})

test.afterAll(async () => {
  if (!payload) return
  for (const id of memberIds) await payload.delete({ collection: SLUG, id })
  if (modalidadeId !== undefined) await payload.delete({ collection: 'modalidades', id: modalidadeId })
  for (const id of [mediaId, fotoAntigaId, fotoModalidadeId]) {
    if (id !== undefined) await payload.delete({ collection: 'media', id })
  }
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

type Membro = { id: number | string; nome: string; gestao: number }

async function graphql(request: APIRequestContext, query: string, variables: Record<string, unknown> = {}) {
  const res = await request.post('/api/graphql', { data: { query, variables } })
  expect(res.status()).toBe(200)
  return (await res.json()) as { data?: Record<string, unknown>; errors?: unknown[] }
}

test('visitante: REST e GraphQL da Diretoria devolvem só a gestão atual', async ({ request }) => {
  const lista = await request.get(`/api/${SLUG}?limit=1000&depth=0`)
  expect(lista.status()).toBe(200)
  const { docs } = (await lista.json()) as { docs: Membro[] }
  expect(docs.map((doc) => doc.nome)).toContain(nomes.presidente)
  expect(docs.every((doc) => doc.gestao === ano), 'só membros da gestão atual').toBe(true)

  // Membro de gestão anterior pedido pelo id: 404, como se não existisse.
  expect((await request.get(`/api/${SLUG}/${antigoId}`)).status()).toBe(404)

  // Filtro (where) não fura a regra: o filtro do visitante soma com o da gestão atual.
  for (const where of [`where[gestao][equals]=${ano - 1}`, `where[nome][equals]=${encodeURIComponent(nomes.antigo)}`, `where[id][equals]=${antigoId}`]) {
    const res = await request.get(`/api/${SLUG}?${where}`)
    expect(res.status(), where).toBe(200)
    expect((await res.json()).totalDocs, where).toBe(0)
  }
  const contagem = await request.get(`/api/${SLUG}/count?where[gestao][less_than]=${ano}`)
  expect((await contagem.json()).totalDocs).toBe(0)

  const gql = await graphql(
    request,
    `query ($anterior: Float!, $id: Int!) {
      anteriores: Diretorias(where: { gestao: { equals: $anterior } }, limit: 1000) { totalDocs docs { nome } }
      todos: Diretorias(limit: 1000) { docs { nome gestao } }
      porId: Diretoria(id: $id) { nome }
    }`,
    { anterior: ano - 1, id: antigoId },
  )
  const data = gql.data as {
    anteriores: { totalDocs: number }
    todos: { docs: { nome: string; gestao: number }[] }
    porId: { nome: string } | null
  }
  expect(data.anteriores.totalDocs).toBe(0)
  expect(data.todos.docs.map((doc) => doc.nome)).toContain(nomes.presidente)
  expect(data.todos.docs.every((doc) => doc.gestao === ano)).toBe(true)
  expect(data.porId).toBeNull()
  expect(JSON.stringify(gql)).not.toContain(nomes.antigo)
})

test('visitante não acessa foto usada só pela gestão anterior; fotos em uso público seguem abertas', async ({ request }) => {
  // Só da gestão anterior: 404 na API (REST e GraphQL) e 403 no arquivo.
  expect((await request.get(`/api/media/${fotoAntigaId}`)).status()).toBe(404)
  const filtrada = await request.get(`/api/media?where[id][equals]=${fotoAntigaId}`)
  expect((await filtrada.json()).totalDocs).toBe(0)
  const arquivoAntigo = await urlDoArquivo(fotoAntigaId)
  expect((await request.get(arquivoAntigo)).status()).toBe(403)
  const gql = await graphql(request, 'query ($id: Int!) { Media(id: $id) { url alt } }', { id: fotoAntigaId })
  expect((gql.data as { Media: unknown } | undefined)?.Media ?? null).toBeNull()
  expect(JSON.stringify(gql)).not.toContain('Foto antiga')

  // Na lista da Mídia, a foto antiga não aparece; as em uso, sim.
  const lista = await request.get('/api/media?limit=1000&depth=0')
  expect(lista.status()).toBe(200)
  const ids = ((await lista.json()).docs as { id: number }[]).map((doc) => doc.id)
  expect(ids).not.toContain(fotoAntigaId)
  expect(ids).toEqual(expect.arrayContaining([mediaId, fotoModalidadeId]))

  // Foto da gestão atual e foto de gestão anterior que também é imagem de modalidade: públicas.
  for (const id of [mediaId, fotoModalidadeId]) {
    expect((await request.get(`/api/media/${id}`)).status(), String(id)).toBe(200)
    expect((await request.get(await urlDoArquivo(id))).status(), String(id)).toBe(200)
  }

  // A foto do membro antigo também não vem populada pela Diretoria nem pela Mídia.
  const membros = await request.get(`/api/${SLUG}?limit=1000&depth=1`)
  expect(JSON.stringify(await membros.json())).not.toContain('Foto antiga')
})

test('visitante não pega a foto antiga por variações do endereço, pelo otimizador do Next nem depois de sair do painel', async ({ request }) => {
  const arquivo = await urlDoArquivo(fotoAntigaId)
  const nome = arquivo.split('/').pop()!
  const pasta = arquivo.slice(0, -nome.length)

  // Variações do nome que um sistema de arquivos sem distinção de maiúsculas
  // ou que ignora ponto no fim (Windows) poderia levar ao mesmo arquivo.
  const variacoes = [
    pasta + nome.toUpperCase(),
    `${arquivo}.`,
    `${arquivo}%20`,
    pasta + nome.replace(/\.png$/, '%2Epng'),
    `${arquivo}?download=true`,
  ]
  for (const url of variacoes) {
    const res = await request.get(url, { maxRedirects: 0 })
    expect(res.status(), url).toBe(403)
  }

  // O otimizador de imagem do Next não pode servir a foto no lugar da Mídia.
  const otimizada = await request.get(`/_next/image?url=${encodeURIComponent(arquivo)}&w=64&q=75`)
  expect(otimizada.status()).not.toBe(200)
  expect(otimizada.headers()['content-type'] ?? '').not.toMatch(/^image\//)

  // Logado abre; depois de sair, fecha de novo.
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)
  expect((await request.get(arquivo)).status()).toBe(200)
  expect((await request.post('/api/users/logout')).status()).toBe(200)
  expect((await request.get(arquivo)).status()).toBe(403)
})

test('logado no /admin vê, edita e exclui membros e fotos de todas as gestões', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const lista = await request.get(`/api/${SLUG}?limit=1000&depth=0&where[gestao][equals]=${ano - 1}`)
  expect(((await lista.json()).docs as Membro[]).map((doc) => doc.nome)).toEqual(
    expect.arrayContaining([nomes.antigo, nomes.antigoComModalidade]),
  )
  const porId = await request.get(`/api/${SLUG}/${antigoId}?depth=1`)
  expect(porId.status()).toBe(200)
  expect((await porId.json()).foto).toMatchObject({ id: fotoAntigaId })

  expect((await request.get(`/api/media/${fotoAntigaId}`)).status()).toBe(200)
  expect((await request.get(await urlDoArquivo(fotoAntigaId))).status()).toBe(200)

  const editado = await request.patch(`/api/${SLUG}/${antigoId}`, { data: { cargo: 'Ex-presidente' } })
  expect(editado.status()).toBe(200)
  const foto = await request.patch(`/api/media/${fotoAntigaId}`, { data: { alt: `Foto antiga ${suffix} editada` } })
  expect(foto.status()).toBe(200)

  // Exclui um membro de gestão anterior criado só para este teste, e a foto dele.
  const fotoDescartavel = await criarFoto('Foto descartavel')
  const descartavel = await payload.create({
    collection: SLUG,
    data: { nome: `Descartável ${suffix}`, setor: 'bazar', gestao: ano - 1, foto: fotoDescartavel as number },
  })
  expect((await request.delete(`/api/${SLUG}/${descartavel.id}`)).status()).toBe(200)
  expect((await request.delete(`/api/media/${fotoDescartavel}`)).status()).toBe(200)
  expect((await payload.find({ collection: SLUG, where: { id: { equals: descartavel.id } } })).totalDocs).toBe(0)
})

// Por último: muda a gestão atual, que os testes acima usam.
test('ao cadastrar uma gestão nova, a anterior deixa de ser pública sozinha', async ({ page, request }) => {
  const presidenteId = memberIds[3]
  const arquivoPresidente = await urlDoArquivo(mediaId)
  const arquivoAntigo = await urlDoArquivo(fotoAntigaId)
  expect((await request.get(`/api/${SLUG}/${presidenteId}`)).status()).toBe(200)

  // Nova gestão reaproveita a foto antiga: ela volta a ser pública.
  const novo = await payload.create({
    collection: SLUG,
    data: { nome: nomes.novaGestao, setor: 'presidencia', gestao: ano + 1, foto: fotoAntigaId as number },
  })
  memberIds.push(novo.id)

  // A gestão que saiu some da API e a foto dela (só dela) fica restrita.
  expect((await request.get(`/api/${SLUG}/${presidenteId}`)).status()).toBe(404)
  const { docs } = (await (await request.get(`/api/${SLUG}?limit=1000&depth=0`)).json()) as { docs: Membro[] }
  expect(docs.map((doc) => doc.nome)).toEqual([nomes.novaGestao])
  expect((await request.get(`/api/media/${mediaId}`)).status()).toBe(404)
  expect((await request.get(arquivoPresidente)).status()).toBe(403)
  expect((await request.get(arquivoAntigo)).status()).toBe(200)
  expect((await request.get(`/api/media/${fotoModalidadeId}`)).status()).toBe(200)

  // A página mostra a gestão nova, sem pedir nada ao admin.
  await page.goto('/diretoria')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(`Diretoria ${ano + 1}`)
  await expect(main.getByText(nomes.novaGestao)).toBeVisible()
  await expect(main.getByText(nomes.presidente)).toHaveCount(0)
  const foto = main.getByRole('img', { name: new RegExp(`^Foto antiga ${suffix}`) })
  await expect(foto).toHaveJSProperty('complete', true)
  expect(await foto.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
})
