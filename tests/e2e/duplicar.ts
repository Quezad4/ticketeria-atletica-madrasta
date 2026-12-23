import { type APIRequestContext, expect, type Page } from '@playwright/test'
import type { Payload, Where } from 'payload'

// Duplicar um documento (issue #41), pela API e pelo painel, para os testes de
// Competições e Páginas.

type Id = number | string

/**
 * `POST /api/<coleção>/<id>/duplicate`, o mesmo pedido que o painel faz. Com
 * sucesso, o Payload responde 200 (e não 201, como no cadastro comum).
 *
 * O id da cópia entra em `criados` antes de qualquer verificação, para o
 * afterAll apagá-la mesmo se o teste falhar.
 */
export async function duplicarPelaApi(
  request: APIRequestContext,
  colecao: string,
  id: Id,
  criados: Id[],
  data: object = {},
) {
  const res = await request.post(`/api/${colecao}/${id}/duplicate`, { data })
  const corpo = await res.json()
  if (corpo?.doc?.id !== undefined) criados.push(corpo.doc.id)
  return { status: res.status(), corpo, doc: corpo?.doc }
}

/**
 * No painel: abre o documento, menu de três pontos > Duplicate. Espera o
 * painel abrir a cópia e devolve o id dela. A página precisa estar logada.
 */
export async function duplicarPeloPainel(page: Page, colecao: string, id: Id): Promise<string> {
  await page.goto(`/admin/collections/${colecao}/${id}`)
  const duplicar = page.locator('#action-duplicate')
  // Um clique antes de o React assumir a página não abre o menu (como no #50).
  // Repete só a abertura do menu; o Duplicate é clicado uma vez só.
  await expect(async () => {
    if (!(await duplicar.isVisible())) await page.locator('.doc-controls__popup .popup-button').first().click()
    await expect(duplicar).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
  await duplicar.click()

  const doDocumento = new RegExp(`/admin/collections/${colecao}/(\\d+)$`)
  await expect
    .poll(() => doDocumento.exec(new URL(page.url()).pathname)?.[1], { timeout: 15_000 })
    .not.toBe(String(id))
  const copia = doDocumento.exec(new URL(page.url()).pathname)?.[1]
  expect(copia, page.url()).toBeTruthy()
  return copia as string
}

/**
 * Abrir um documento no painel o trava para outros usuários (423) por alguns
 * minutos. Como o usuário de teste é apagado no fim, solta as travas dele.
 * Repete até sumirem, porque um pedido do painel ainda em andamento pode
 * recriar a trava logo depois de a página fechar.
 */
export async function soltarTravas(payload: Payload, userId: Id | undefined) {
  if (userId === undefined) return
  const travasDoTeste: Where = {
    and: [{ 'user.relationTo': { equals: 'users' } }, { 'user.value': { equals: userId } }],
  }
  await expect(async () => {
    await payload.delete({ collection: 'payload-locked-documents', where: travasDoTeste })
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect((await payload.count({ collection: 'payload-locked-documents', where: travasDoTeste })).totalDocs).toBe(0)
  }).toPass({ timeout: 15_000 })
}
