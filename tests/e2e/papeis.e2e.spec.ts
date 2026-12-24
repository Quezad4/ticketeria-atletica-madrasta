import { type APIRequestContext, expect, type Page, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload, type Where } from 'payload'

import { MENSAGEM_SENHA_CURTA } from '../../src/lib/senha'
import { MENSAGEM_PAINEL_SEM_PERMISSAO, MENSAGEM_PAINEL_SO_ADMIN } from '../../src/lib/painel'
import config from '../../src/payload.config'

import { nomesDasMutacoes } from './graphql'

// Papéis admin e portaria nos usuários do painel (issue #59).
//
// O teste usa a Local API do Payload (no banco do seu .env): cria um admin,
// uma portaria e uma modalidade temporários e apaga tudo no fim. A trava do
// último admin não entra aqui: o banco é compartilhado com os outros specs,
// que criam admins próprios em paralelo. Ela é coberta pelos testes unitários
// (src/access/usuarios.test.ts).

const suffix = randomBytes(4).toString('hex')
const senhaForte = () => randomBytes(18).toString('base64url')

const admin = { email: `e2e-papeis-admin-${suffix}@example.com`, password: senhaForte() }
const portaria = { email: `e2e-papeis-portaria-${suffix}@example.com`, password: senhaForte() }

// PNG 1x1 válido, para tentar um upload na Mídia.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

let payload: Payload
let adminId: number
let portariaId: number
let modalidadeId: number
const usuariosCriados: number[] = []
const modalidadesCriadas: number[] = []

test.beforeAll(async ({ request }) => {
  // Faz o servidor de dev subir o Payload antes da Local API deste processo.
  expect((await request.get('/api/users')).status()).toBe(403)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config, key: 'e2e-papeis' })
  adminId = (await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })).id
  usuariosCriados.push(adminId)
  portariaId = (await payload.create({ collection: 'users', data: { ...portaria, papel: 'portaria' } })).id
  usuariosCriados.push(portariaId)
  modalidadeId = (await payload.create({ collection: 'modalidades', data: { nome: `Papéis E2E ${suffix}`, ordem: 998 } })).id
  modalidadesCriadas.push(modalidadeId)
})

test.afterAll(async () => {
  if (!payload) return
  // Os testes do painel abrem documentos para edição, e o Payload guarda uma
  // trava de edição em nome de quem abriu. Apaga as travas antes dos usuários.
  await payload.delete({
    collection: 'payload-locked-documents',
    where: { 'user.value': { in: usuariosCriados } },
    overrideAccess: true,
  })
  if (modalidadesCriadas.length) {
    await payload.delete({ collection: 'modalidades', where: { id: { in: modalidadesCriadas } } })
  }
  if (usuariosCriados.length) {
    await payload.delete({ collection: 'users', where: { id: { in: usuariosCriados } } })
  }
  await payload.destroy()
})

async function entrarNaApi(request: APIRequestContext, usuario: { email: string; password: string }) {
  expect((await request.post('/api/users/login', { data: usuario })).status()).toBe(200)
}

async function entrarNoPainel(page: Page, usuario: { email: string; password: string }) {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(usuario.email)
  await page.locator('input[name="password"]').fill(usuario.password)
  await page.locator('button[type="submit"]').click()
  await expect(page).not.toHaveURL(/\/admin\/login/, { timeout: 15_000 })
}

async function graphql(request: APIRequestContext, query: string) {
  const res = await request.post('/api/graphql', { data: { query } })
  return (await res.json()) as { data?: Record<string, unknown>; errors?: { extensions?: { statusCode?: number } }[] }
}

// O título da página "não autorizado" (o texto também aparece no anúncio de rota do Next).
const tituloRecusa = (page: Page) => page.getByRole('heading', { name: MENSAGEM_PAINEL_SO_ADMIN })
// O Payload põe o id field-<nome> na div do campo, com a classe read-only quando travado.
const campoPapel = (page: Page) => page.locator('div.field-type.select#field-papel')

const papelNoBanco = async (id: number) => (await payload.findByID({ collection: 'users', id, depth: 0 })).papel

test('admin edita conteúdo pela API e pelo painel', async ({ page, request }) => {
  await entrarNaApi(request, admin)
  const criar = await request.post('/api/modalidades', { data: { nome: `Criada pelo Admin ${suffix}`, ordem: 997 } })
  expect(criar.status()).toBe(201)
  modalidadesCriadas.push((await criar.json()).doc.id)

  await entrarNoPainel(page, admin)
  await expect(tituloRecusa(page)).toHaveCount(0)
  await page.goto(`/admin/collections/modalidades/${modalidadeId}`)
  const nome = `Editada no Painel ${suffix}`
  await page.locator('#field-nome').fill(nome)
  await page.locator('#action-save').click()
  await expect(page.getByText(/updated successfully|atualizad/i).first()).toBeVisible()
  expect((await payload.findByID({ collection: 'modalidades', id: modalidadeId, depth: 0 })).nome).toBe(nome)
})

test('portaria é recusada no painel, com mensagem em português', async ({ page }) => {
  await entrarNoPainel(page, portaria)
  await expect(page).toHaveURL(/\/admin\/unauthorized/)
  await expect(tituloRecusa(page)).toBeVisible()
  await expect(page.locator(".unauthorized").getByText(MENSAGEM_PAINEL_SEM_PERMISSAO)).toBeVisible()

  // Nenhuma página do painel abre pelo endereço direto.
  for (const caminho of [
    '/admin',
    `/admin/collections/modalidades/${modalidadeId}`,
    '/admin/collections/users',
    `/admin/collections/users/${portariaId}`,
    '/admin/globals/configuracoes-do-site',
  ]) {
    await page.goto(caminho)
    await expect(page, caminho).toHaveURL(/\/admin\/unauthorized/)
    await expect(tituloRecusa(page), caminho).toBeVisible()
    await expect(page.locator('#field-nome'), caminho).toHaveCount(0)
  }
})

test('portaria na REST: não cria, não edita e não apaga conteúdo', async ({ request }) => {
  await entrarNaApi(request, portaria)
  const antes = await payload.findByID({ collection: 'modalidades', id: modalidadeId, depth: 0 })

  // A leitura pública continua como está.
  expect((await request.get(`/api/modalidades/${modalidadeId}`)).status()).toBe(200)
  expect((await request.get('/api/globals/configuracoes-do-site')).status()).toBe(200)

  const tentativas = [
    () => request.post('/api/modalidades', { data: { nome: `Invasora ${suffix}` } }),
    () => request.patch(`/api/modalidades/${modalidadeId}`, { data: { nome: 'Alterada pela portaria' } }),
    () => request.patch(`/api/modalidades?where[id][equals]=${modalidadeId}`, { data: { nome: 'Alterada em lote' } }),
    () => request.delete(`/api/modalidades/${modalidadeId}`),
    () => request.post('/api/globals/configuracoes-do-site', { data: { rodape: {} } }),
    () => request.post('/api/globals/pagina-inicial', { data: {} }),
    () =>
      request.post('/api/media', {
        multipart: {
          file: { name: `portaria-${suffix}.png`, mimeType: 'image/png', buffer: PNG_1X1 },
          _payload: JSON.stringify({ alt: 'Enviada pela portaria' }),
        },
      }),
  ]
  for (const [i, tentar] of tentativas.entries()) {
    const res = await tentar()
    expect(res.status(), `tentativa ${i}`).toBe(403)
  }

  const depois = await payload.findByID({ collection: 'modalidades', id: modalidadeId, depth: 0 })
  expect(depois.nome).toBe(antes.nome)
  expect((await payload.count({ collection: 'modalidades', where: { nome: { like: 'Invasora' } } })).totalDocs).toBe(0)
  expect((await payload.count({ collection: 'media', where: { alt: { equals: 'Enviada pela portaria' } } })).totalDocs).toBe(0)
})

test('portaria na REST: não lê dados de outros usuários e não mexe em usuários', async ({ request }) => {
  await entrarNaApi(request, portaria)

  // Lê só o próprio cadastro, que a sessão usa.
  const lista = await request.get('/api/users?limit=100')
  expect(lista.status()).toBe(200)
  const { docs } = (await lista.json()) as { docs: { id: number; email: string }[] }
  expect(docs.map((doc) => doc.email)).toEqual([portaria.email])
  expect((await request.get(`/api/users/${adminId}`)).status()).toBe(404)
  const me = await (await request.get('/api/users/me')).json()
  expect(me.user).toMatchObject({ id: portariaId, papel: 'portaria' })

  const tentativas = [
    () => request.post('/api/users', { data: { email: `e2e-papeis-nova-${suffix}@example.com`, password: senhaForte(), papel: 'admin' } }),
    () => request.patch(`/api/users/${portariaId}`, { data: { papel: 'admin' } }),
    () => request.patch(`/api/users/${adminId}`, { data: { papel: 'portaria' } }),
    () => request.delete(`/api/users/${adminId}`),
    () => request.post(`/api/users/unlock`, { data: { email: admin.email } }),
  ]
  for (const [i, tentar] of tentativas.entries()) {
    const res = await tentar()
    expect(res.status(), `tentativa ${i}`).toBe(403)
  }

  expect(await papelNoBanco(portariaId)).toBe('portaria')
  expect(await papelNoBanco(adminId)).toBe('admin')
  expect((await payload.count({ collection: 'users', where: { email: { like: `e2e-papeis-nova-${suffix}` } } })).totalDocs).toBe(0)
})

test('portaria no GraphQL: as mesmas regras da REST', async ({ request }) => {
  await entrarNaApi(request, portaria)
  const nomes = nomesDasMutacoes(payload)
  const achar = (padrao: RegExp) => {
    const nome = nomes.find((n) => padrao.test(n))
    expect(nome, String(padrao)).toBeDefined()
    return nome as string
  }

  const mutacoes = [
    `${achar(/^createModalidade$/)}(data: { nome: "Invasora GQL ${suffix}" }) { id }`,
    `${achar(/^updateModalidade$/)}(id: ${modalidadeId}, data: { nome: "Alterada GQL" }) { id }`,
    `${achar(/^deleteModalidade$/)}(id: ${modalidadeId}) { id }`,
    `${achar(/^updateConfigura/)}(data: {}) { updatedAt }`,
    `${achar(/^createUser$/)}(data: { email: "e2e-papeis-gql-${suffix}@example.com", password: "${senhaForte()}", papel: admin }) { id }`,
    `${achar(/^updateUser$/)}(id: ${portariaId}, data: { papel: admin }) { id }`,
    `${achar(/^deleteUser$/)}(id: ${adminId}) { id }`,
  ]
  for (const mutacao of mutacoes) {
    const body = await graphql(request, `mutation { ${mutacao} }`)
    expect(body.errors?.[0]?.extensions?.statusCode, mutacao).toBe(403)
  }

  const usuarios = await graphql(request, '{ Users(limit: 100) { docs { id email } } }')
  expect(usuarios.errors).toBeUndefined()
  expect((usuarios.data?.Users as { docs: { email: string }[] }).docs.map((doc) => doc.email)).toEqual([portaria.email])

  expect((await payload.findByID({ collection: 'modalidades', id: modalidadeId, depth: 0 })).nome).not.toBe('Alterada GQL')
  expect(await papelNoBanco(portariaId)).toBe('portaria')
  expect(await papelNoBanco(adminId)).toBe('admin')
})

test('ninguém muda o próprio papel: a API ignora e o painel deixa o campo travado', async ({ page, request }) => {
  await entrarNaApi(request, admin)
  const res = await request.patch(`/api/users/${adminId}`, { data: { papel: 'portaria' } })
  expect(res.status()).toBe(200)
  expect((await res.json()).doc.papel).toBe('admin')
  expect(await papelNoBanco(adminId)).toBe('admin')

  // GraphQL também.
  const body = await graphql(request, `mutation { updateUser(id: ${adminId}, data: { papel: portaria }) { papel } }`)
  expect(body.errors).toBeUndefined()
  expect(await papelNoBanco(adminId)).toBe('admin')

  await entrarNoPainel(page, admin)
  await page.goto(`/admin/collections/users/${adminId}`)
  const campoProprio = campoPapel(page)
  await expect(campoProprio).toBeVisible()
  await expect(campoProprio).toHaveClass(/read-only/)

  // No cadastro de outro usuário, o admin escolhe o papel.
  await page.goto(`/admin/collections/users/${portariaId}`)
  const campoDeOutro = campoPapel(page)
  await expect(campoDeOutro).toBeVisible()
  await expect(campoDeOutro).not.toHaveClass(/read-only/)
})

test('admin cria usuário da portaria; senha mínima e bloqueio valem para ela', async ({ request }) => {
  await entrarNaApi(request, admin)
  const email = `e2e-papeis-nova-portaria-${suffix}@example.com`

  const curta = await request.post('/api/users', { data: { email, password: 'abcdefghijk', papel: 'portaria' } })
  expect(curta.status()).toBe(400)
  expect(JSON.stringify(await curta.json())).toContain(MENSAGEM_SENHA_CURTA)

  const password = senhaForte()
  const criar = await request.post('/api/users', { data: { email, password, papel: 'portaria' } })
  expect(criar.status()).toBe(201)
  const { doc } = await criar.json()
  usuariosCriados.push(doc.id)
  expect(doc.papel).toBe('portaria')

  // 5 senhas erradas: bloqueado, mesmo com a senha certa.
  const errada = { email, password: `${password}-errada` }
  for (let i = 0; i < 5; i++) expect((await request.post('/api/users/login', { data: errada })).status()).toBe(401)
  expect((await request.post('/api/users/login', { data: { email, password } })).status()).toBe(401)
})

// Travas de edição (revisão de segurança do PR #64): a coleção interna
// payload-locked-documents guarda quem está editando cada documento. A
// portaria não lê, não cria, não edita e não apaga travas, nem as de um
// admin; o admin continua editando com a trava dele.
const TRAVAS = 'payload-locked-documents'

test('travas de edição: portaria não lê, cria, edita nem apaga; admin segue editando com trava', async ({
  page,
  request,
}) => {
  // O admin abre a modalidade no painel e começa a editar: é aí que o Payload
  // cria a trava em nome dele.
  const travaDoAdmin: Where = {
    and: [
      { 'document.relationTo': { equals: 'modalidades' } },
      { 'document.value': { equals: modalidadeId } },
      { 'user.value': { equals: adminId } },
    ],
  }
  await entrarNoPainel(page, admin)
  await page.goto(`/admin/collections/modalidades/${modalidadeId}`)
  const nome = `Editada com Trava ${suffix}`
  // O que é digitado antes de o React assumir a página pode se perder (como
  // no #50): digita de novo até a trava aparecer.
  await expect(async () => {
    await page.locator('#field-nome').fill(nome)
    await expect
      .poll(async () => (await payload.count({ collection: TRAVAS, where: travaDoAdmin })).totalDocs, { timeout: 5_000 })
      .toBeGreaterThan(0)
  }).toPass({ timeout: 30_000 })
  const trava = (await payload.find({ collection: TRAVAS, where: travaDoAdmin, depth: 0, limit: 1 })).docs[0]
  const daPortaria = { relationTo: 'users', value: portariaId }

  // Portaria pela REST: listar, ler, criar, editar e apagar (uma e várias).
  await entrarNaApi(request, portaria)
  const porId = `/api/${TRAVAS}/${trava.id}`
  const porFiltro = `/api/${TRAVAS}?where[id][equals]=${trava.id}`
  const tentativas = [
    ['listar', () => request.get(`/api/${TRAVAS}`)],
    ['ler', () => request.get(porId)],
    ['criar', () => request.post(`/api/${TRAVAS}`, { data: { document: { relationTo: 'modalidades', value: modalidadeId }, user: daPortaria } })],
    ['editar', () => request.patch(porId, { data: { user: daPortaria } })],
    ['editar várias', () => request.patch(porFiltro, { data: { user: daPortaria } })],
    ['apagar', () => request.delete(porId)],
    ['apagar várias', () => request.delete(porFiltro)],
  ] as const
  for (const [acao, tentar] of tentativas) expect((await tentar()).status(), acao).toBe(403)

  // Portaria pelo GraphQL: as mesmas regras.
  const nomes = nomesDasMutacoes(payload)
  const achar = (padrao: RegExp) => {
    const nome = nomes.find((n) => padrao.test(n))
    expect(nome, String(padrao)).toBeDefined()
    return nome as string
  }
  const operacoes = [
    `{ PayloadLockedDocuments { docs { id } } }`,
    `{ PayloadLockedDocument(id: ${trava.id}) { id } }`,
    `mutation { ${achar(/^createPayloadLockedDocument$/)}(data: { globalSlug: "invasora-${suffix}", user: { relationTo: users, value: ${portariaId} } }) { id } }`,
    `mutation { ${achar(/^updatePayloadLockedDocument$/)}(id: ${trava.id}, data: { user: { relationTo: users, value: ${portariaId} } }) { id } }`,
    `mutation { ${achar(/^deletePayloadLockedDocument$/)}(id: ${trava.id}) { id } }`,
  ]
  for (const operacao of operacoes) {
    const body = await graphql(request, operacao)
    expect(body.errors?.[0]?.extensions?.statusCode, operacao).toBe(403)
  }

  // A trava do admin continua lá, em nome dele, e nenhuma foi criada para a portaria.
  const depois = await payload.findByID({ collection: TRAVAS, id: trava.id, depth: 0 })
  expect(depois.user).toEqual({ relationTo: 'users', value: adminId })
  expect((await payload.count({ collection: TRAVAS, where: { 'user.value': { equals: portariaId } } })).totalDocs).toBe(0)

  // O admin lê a própria trava pela API, como o painel faz.
  const lidasPeloAdmin = await page.request.get(porFiltro)
  expect(lidasPeloAdmin.status()).toBe(200)
  expect((await lidasPeloAdmin.json()).docs).toHaveLength(1)

  // E salva normalmente com a trava (salvar solta a trava).
  await expect(page.locator('#field-nome')).toHaveValue(nome)
  await page.locator('#action-save').click()
  await expect(page.getByText(/updated successfully|atualizad/i).first()).toBeVisible()
  expect((await payload.findByID({ collection: 'modalidades', id: modalidadeId, depth: 0 })).nome).toBe(nome)
})

// Testes do QA (revisão do PR #64).

/** Espera o React assumir o formulário do painel: antes disso, o que é digitado pode se perder (#50). */
const formularioPronto = (page: Page) =>
  page.waitForFunction(() => {
    const salvar = document.querySelector('#action-save')
    return !!salvar && Object.keys(salvar).some((k) => k.startsWith('__reactProps'))
  })

async function escolherPapel(page: Page, rotulo: 'Admin' | 'Portaria') {
  await campoPapel(page).locator('.rs__control').click()
  await page.getByRole('option', { name: rotulo, exact: true }).click()
  await expect(campoPapel(page).locator('.rs__single-value')).toHaveText(rotulo)
}

test('admin rebaixado pelo painel perde o painel e a API na hora, e volta ao ser promovido', async ({ browser, page }, testInfo) => {
  const outro = { email: `e2e-papeis-rebaixado-${suffix}@example.com`, password: senhaForte() }
  const outroId = (await payload.create({ collection: 'users', data: { ...outro, papel: 'admin' } })).id
  usuariosCriados.push(outroId)

  // O outro admin está com o painel aberto, em outra sessão.
  const sessaoDoOutro = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
  const telaDoOutro = await sessaoDoOutro.newPage()
  try {
    await entrarNoPainel(telaDoOutro, outro)
    await telaDoOutro.goto('/admin/collections/modalidades')
    await expect(telaDoOutro).toHaveURL(/\/admin\/collections\/modalidades/)

    // O admin troca o papel dele para Portaria pelo painel.
    await entrarNoPainel(page, admin)
    await page.goto(`/admin/collections/users/${outroId}`)
    await formularioPronto(page)
    await escolherPapel(page, 'Portaria')
    await page.locator('#action-save').click()
    await expect(page.getByText(/updated successfully|atualizad/i).first()).toBeVisible()
    expect(await papelNoBanco(outroId)).toBe('portaria')

    // Sem sair e entrar de novo: a próxima página e o próximo pedido já são recusados.
    await telaDoOutro.reload()
    await expect(telaDoOutro).toHaveURL(/\/admin\/unauthorized/)
    await expect(tituloRecusa(telaDoOutro)).toBeVisible()
    const criar = await telaDoOutro.request.post('/api/modalidades', { data: { nome: `Rebaixado ${suffix}` } })
    expect(criar.status()).toBe(403)
    expect((await payload.count({ collection: 'modalidades', where: { nome: { equals: `Rebaixado ${suffix}` } } })).totalDocs).toBe(0)

    // Promovido de novo, entra no painel sem precisar de outro login.
    await page.reload()
    await formularioPronto(page)
    await escolherPapel(page, 'Admin')
    await page.locator('#action-save').click()
    await expect.poll(() => papelNoBanco(outroId)).toBe('admin')
    await telaDoOutro.goto('/admin/collections/modalidades')
    await expect(telaDoOutro).toHaveURL(/\/admin\/collections\/modalidades/)
    await expect(tituloRecusa(telaDoOutro)).toHaveCount(0)
  } finally {
    await sessaoDoOutro.close()
  }
})

test('no celular, o admin cria uma portaria pelo painel: o formulário abre com Admin e ele troca', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const email = `e2e-papeis-portaria-painel-${suffix}@example.com`
  const password = senhaForte()

  await entrarNoPainel(page, admin)
  await page.goto('/admin/collections/users/create')
  await formularioPronto(page)
  await expect(campoPapel(page)).toBeVisible()
  await expect(campoPapel(page)).not.toHaveClass(/read-only/)
  await expect(campoPapel(page).locator('.rs__single-value')).toHaveText('Admin')

  await page.locator('#field-email').fill(email)
  await page.locator('#field-password').fill(password)
  await page.locator('#field-confirm-password').fill(password)
  await escolherPapel(page, 'Portaria')
  await page.locator('#action-save').click()
  await expect(page).toHaveURL(/\/admin\/collections\/users\/\d+/, { timeout: 15_000 })

  const { docs } = await payload.find({ collection: 'users', where: { email: { equals: email } }, depth: 0 })
  expect(docs).toHaveLength(1)
  usuariosCriados.push(docs[0].id)
  expect(docs[0].papel).toBe('portaria')
})

test('portaria não descobre outros usuários filtrando a lista (REST e GraphQL)', async ({ request }) => {
  await entrarNaApi(request, portaria)
  for (const filtro of [
    'where[papel][equals]=admin',
    `where[email][equals]=${encodeURIComponent(admin.email)}`,
    `where[id][equals]=${adminId}`,
    'where[email][like]=e2e-papeis',
  ]) {
    const res = await request.get(`/api/users?${filtro}&limit=100`)
    expect(res.status(), filtro).toBe(200)
    const emails = ((await res.json()) as { docs: { email: string }[] }).docs.map((doc) => doc.email)
    expect(emails.filter((email) => email !== portaria.email), filtro).toEqual([])
  }

  const body = await graphql(request, `{ Users(where: { papel: { equals: admin } }, limit: 100) { totalDocs docs { email } } }`)
  expect(body.errors).toBeUndefined()
  expect(body.data?.Users).toEqual({ totalDocs: 0, docs: [] })
})
