import { type APIRequestContext, expect, type Page, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { MENSAGEM_NADA_APAGADO, MENSAGEM_ULTIMO_ADMIN_APAGAR } from '../../src/access/usuarios'
import config from '../../src/payload.config'

// Exclusão em lote pela lista de Usuários do painel (issue #66).
//
// O banco é compartilhado com os outros specs, que criam admins próprios em
// paralelo, então não dá para ter "só dois admins". O teste marca, em vez
// disso, TODOS os admins do banco com o "Select all" da lista, que apaga pelo
// filtro da lista e não por uma lista de ids. A seleção sempre inclui todos
// os admins, mesmo os criados no meio do teste, e a trava sempre recusa.
// Nada é apagado, então os outros specs não percebem. O caso de só o último
// admin de verdade é coberto pelos testes unitários (src/access/usuarios.test.ts).

const suffix = randomBytes(4).toString('hex')
const senhaForte = () => randomBytes(18).toString('base64url')

const admin = { email: `e2e-ultimo-admin-${suffix}@example.com`, password: senhaForte() }

let payload: Payload
const usuariosCriados: number[] = []

test.beforeAll(async ({ request }) => {
  // Faz o servidor de dev subir o Payload antes da Local API deste processo.
  expect((await request.get('/api/users')).status()).toBe(403)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config, key: 'e2e-ultimo-admin' })
  usuariosCriados.push((await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })).id)
})

test.afterAll(async () => {
  if (!payload) return
  if (usuariosCriados.length) {
    await payload.delete({
      collection: 'payload-locked-documents',
      where: { 'user.value': { in: usuariosCriados } },
      overrideAccess: true,
    })
    await payload.delete({ collection: 'users', where: { id: { in: usuariosCriados } } })
  }
  await payload.destroy()
})

async function entrarNoPainel(page: Page) {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(admin.email)
  await page.locator('input[name="password"]').fill(admin.password)
  await page.locator('button[type="submit"]').click()
  await expect(page).not.toHaveURL(/\/admin\/login/, { timeout: 15_000 })
}

async function entrarNaApi(request: APIRequestContext) {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)
}

/** Cria usuários do teste e devolve os ids. */
async function criarUsuarios(...papeis: ('admin' | 'portaria')[]) {
  const ids: number[] = []
  for (const [i, papel] of papeis.entries()) {
    const email = `e2e-ultimo-admin-${papel}-${i}-${randomBytes(3).toString('hex')}-${suffix}@example.com`
    const { id } = await payload.create({ collection: 'users', data: { email, password: senhaForte(), papel } })
    usuariosCriados.push(id)
    ids.push(id)
  }
  return ids
}

const existe = async (id: number) =>
  (await payload.count({ collection: 'users', where: { id: { equals: id } } })).totalDocs === 1

/**
 * Abre a lista com uma linha por página, marca a página e depois o
 * "Select all (N)", que manda apagar pelo filtro da lista. Confirma a
 * exclusão e devolve o status da resposta da API.
 */
async function apagarTodosPelaLista(page: Page, filtro: string) {
  await page.goto(`/admin/collections/users?limit=1${filtro}`)
  await page.locator('#select-all').click()
  await page.locator('#select-all-across-pages').click()
  await page.locator('.delete-documents__toggle').click()
  const resposta = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/api/users'))
  await page.locator('#confirm-action').click()
  return (await resposta).status()
}

async function esperarAvisoDeRecusa(page: Page) {
  await expect(page.getByText(MENSAGEM_NADA_APAGADO)).toBeVisible()
  await expect(page.getByText(MENSAGEM_ULTIMO_ADMIN_APAGAR)).toBeVisible()
  await expect(page.getByText(/unknown error/i)).toHaveCount(0)
}

test('lista: apagar todos os usuários de uma vez mostra o motivo em português e não apaga nada', async ({ page }) => {
  const [outroAdmin, portaria] = await criarUsuarios('admin', 'portaria')
  await entrarNoPainel(page)

  expect(await apagarTodosPelaLista(page, '')).toBe(400)
  await esperarAvisoDeRecusa(page)

  for (const id of [usuariosCriados[0], outroAdmin, portaria]) expect(await existe(id)).toBe(true)
})

test('lista: apagar todos os admins (os últimos) de uma vez mostra o motivo em português e não apaga nada', async ({ page }) => {
  const [outroAdmin] = await criarUsuarios('admin')
  await entrarNoPainel(page)

  expect(await apagarTodosPelaLista(page, '&where[papel][equals]=admin')).toBe(400)
  await esperarAvisoDeRecusa(page)

  for (const id of [usuariosCriados[0], outroAdmin]) expect(await existe(id)).toBe(true)
})

test('lista: apagar um admin e uma portaria quando sobram outros admins continua funcionando', async ({ page }) => {
  const [outroAdmin, portaria] = await criarUsuarios('admin', 'portaria')
  await entrarNoPainel(page)

  // Só os dois usuários deste teste aparecem, e a página inteira é marcada. O
  // limit vai explícito: o painel guarda o da última visita (1, nos testes acima).
  await page.goto(`/admin/collections/users?limit=10&where[id][in][0]=${outroAdmin}&where[id][in][1]=${portaria}`)
  await expect(page.locator('.table tbody tr')).toHaveCount(2)
  await page.locator('#select-all').click()
  await page.locator('.delete-documents__toggle').click()
  await page.locator('#confirm-action').click()

  await expect(page.getByText('Deleted 2 Users successfully.')).toBeVisible()
  expect(await existe(outroAdmin)).toBe(false)
  expect(await existe(portaria)).toBe(false)
  expect(await existe(usuariosCriados[0])).toBe(true)
})

test('API: apagar em lote os últimos admins responde 400 com a mesma mensagem e não apaga nada', async ({ request }) => {
  const [outroAdmin] = await criarUsuarios('admin')
  await entrarNaApi(request)

  const res = await request.delete('/api/users?where[papel][equals]=admin')
  expect(res.status()).toBe(400)
  const corpo = (await res.json()) as { docs?: unknown[]; errors?: { message?: string }[]; message?: string }
  expect(corpo.errors?.[0]?.message).toBe(MENSAGEM_ULTIMO_ADMIN_APAGAR)
  expect(corpo.docs).toEqual([])
  expect(corpo.message).toBe(MENSAGEM_NADA_APAGADO)

  for (const id of [usuariosCriados[0], outroAdmin]) expect(await existe(id)).toBe(true)
})
