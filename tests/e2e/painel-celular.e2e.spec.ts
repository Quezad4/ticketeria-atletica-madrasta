import { expect, type Locator, type Page, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { mensagemSlugEmUso } from '../../src/lib/slug'
import config from '../../src/payload.config'
import { soltarTravas } from './duplicar'

// Painel no celular (issue #55): o campo recusado ao salvar mostra a
// mensagem dele, legível e junto ao campo, em 360 px. No computador, o
// balão do Payload continua como sempre foi.
//
// Usa a Local API do Payload (no banco do seu .env) para criar um usuário e
// uma Competição temporária, e apaga tudo no fim. Nenhum salvamento do
// teste passa, porque todos têm um campo inválido.

const suffix = randomBytes(4).toString('hex')
const admin = {
  email: `e2e-painel-celular-${suffix}@example.com`,
  password: randomBytes(18).toString('base64url'),
}
const existente = { nome: `Celular E2E ${suffix}`, slug: `e2e-celular-${suffix}` }
const titulo = `Painel Celular E2E ${suffix}`
const nome = `Painel Celular Repetida E2E ${suffix}`
const slugLivre = `e2e-celular-livre-${suffix}`

const CELULAR = { width: 360, height: 740 }

test.describe.configure({ mode: 'serial' })

let payload: Payload
let userId: number | string | undefined
let competicaoId: number | string | undefined

test.beforeAll(async ({ request }) => {
  // Faz o servidor subir o Payload (e criar as tabelas) antes de a Local API
  // deste processo se conectar ao mesmo banco.
  expect((await request.get('/api/paginas')).status()).toBe(200)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config, key: 'e2e-painel-celular' })

  userId = (await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })).id
  competicaoId = (await payload.create({ collection: 'competicoes', data: existente })).id
})

test.afterAll(async () => {
  if (!payload) return
  await soltarTravas(payload, userId)
  // Se algum clique tiver salvo, o documento entra na limpeza.
  await payload.delete({
    collection: 'paginas',
    where: { or: [{ titulo: { equals: titulo } }, { slug: { equals: slugLivre } }] },
  })
  await payload.delete({ collection: 'competicoes', where: { nome: { equals: nome } } })
  if (competicaoId !== undefined) await payload.delete({ collection: 'competicoes', id: competicaoId })
  if (userId !== undefined) await payload.delete({ collection: 'users', id: userId })
  await payload.destroy()
})

const loginRest = async (page: Page) =>
  expect((await page.request.post('/api/users/login', { data: admin })).status()).toBe(200)

/** O erro do campo `#field-<campo>`: o balão do Payload, dentro do mesmo campo. */
function erroDoCampo(page: Page, campo: string): Locator {
  return page
    .locator(`#field-${campo}`)
    .locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " field-type__wrap ")][1]')
    .locator('.field-error')
}

/**
 * Abre `url`, preenche os campos e clica em Save até o erro de `campoComErro`
 * aparecer. Um clique antes de o React assumir a página não faz nada (#50),
 * por isso repete o preenchimento e o clique.
 *
 * Antes de digitar, espera o React assumir o botão Save. Sem isso, digitar e
 * clicar durante a hidratação às vezes faz o erro aparecer e sumir em
 * seguida, e a conferência abaixo não acha mais o elemento (visto pelo QA no
 * PR #56: 1 falha em 10 rodadas no Linux).
 */
async function salvarEsperandoErro(page: Page, url: string, campos: Record<string, string>, campoComErro: string) {
  await page.goto(url)
  await page.waitForFunction(() => {
    const salvar = document.querySelector('#action-save')
    return !!salvar && Object.keys(salvar).some((k) => k.startsWith('__reactProps'))
  })
  const erro = erroDoCampo(page, campoComErro)
  await expect(async () => {
    for (const [campo, valor] of Object.entries(campos)) await page.locator(`#field-${campo}`).fill(valor)
    await page.locator('#action-save').click()
    await expect(erro).toBeVisible({ timeout: 5_000 })
  }).toPass({ timeout: 30_000 })
  return erro
}

/**
 * Confere, na largura da tela do teste, que a mensagem está visível, inteira
 * (sem corte nem reticências), dentro da tela e logo acima do campo, sem
 * rolagem horizontal.
 */
async function expectMensagemLegivel(page: Page, campo: string, erro: Locator, mensagem?: string) {
  const largura = page.viewportSize()?.width ?? CELULAR.width
  if (mensagem !== undefined) await expect(erro).toHaveText(mensagem)
  else expect((await erro.innerText()).trim().length).toBeGreaterThan(0)
  await expect(erro).toHaveCSS('opacity', '1')
  await expect(erro).toHaveCSS('position', 'static')

  await erro.scrollIntoViewIfNeeded()
  await expect(erro).toBeInViewport()

  const caixa = await erro.boundingBox()
  const input = await page.locator(`#field-${campo}`).boundingBox()
  expect(caixa && input).toBeTruthy()
  if (!caixa || !input) return
  expect(caixa.x).toBeGreaterThanOrEqual(0)
  expect(caixa.x + caixa.width).toBeLessThanOrEqual(largura)
  // Logo acima do campo, sem nada entre os dois.
  const distancia = input.y - (caixa.y + caixa.height)
  expect(distancia).toBeGreaterThanOrEqual(0)
  expect(distancia).toBeLessThanOrEqual(16)

  const cortada = await erro.evaluate((el) =>
    [el, ...el.querySelectorAll('*')].some((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1),
  )
  expect(cortada, 'mensagem cortada').toBe(false)

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
}

test.describe('em 360×740', () => {
  test.use({ viewport: CELULAR })

  test('Páginas: o slug reservado mostra a mensagem junto ao campo', async ({ page }) => {
    await loginRest(page)
    const erro = await salvarEsperandoErro(page, '/admin/collections/paginas/create', { titulo, slug: 'admin' }, 'slug')
    await expectMensagemLegivel(page, 'slug', erro, 'O endereço /admin já é usado pelo site. Escolha outro slug.')
  })

  test('Competições: o slug repetido mostra a mensagem junto ao campo', async ({ page }) => {
    await loginRest(page)
    const erro = await salvarEsperandoErro(
      page,
      '/admin/collections/competicoes/create',
      { nome, slug: existente.slug },
      'slug',
    )
    await expectMensagemLegivel(page, 'slug', erro, mensagemSlugEmUso(existente.slug))
  })

  test('campo obrigatório vazio mostra a mensagem junto ao campo', async ({ page }) => {
    await loginRest(page)
    // O título fica vazio; o slug é válido e livre, então só o título é recusado.
    const erro = await salvarEsperandoErro(
      page,
      '/admin/collections/paginas/create',
      { titulo: '', slug: slugLivre },
      'titulo',
    )
    await expectMensagemLegivel(page, 'titulo', erro)
    const salvas = await payload.count({ collection: 'paginas', where: { slug: { equals: slugLivre } } })
    expect(salvas.totalDocs).toBe(0)
  })

  test('dois campos recusados de uma vez (texto e número) mostram cada um a sua mensagem', async ({ page }) => {
    await loginRest(page)
    // Nome vazio e ano fora da faixa: nada pode ser salvo.
    const erroAno = await salvarEsperandoErro(
      page,
      '/admin/collections/diretoria/create',
      { nome: '', gestao: '1800' },
      'gestao',
    )
    await expectMensagemLegivel(page, 'gestao', erroAno, 'Informe um ano entre 2000 e 2100, por exemplo 2026.')
    await expectMensagemLegivel(page, 'nome', erroDoCampo(page, 'nome'))
  })

  test('corrigir o slug tira a faixa e o campo volta ao lugar, sem salvar', async ({ page }) => {
    await loginRest(page)
    const erro = await salvarEsperandoErro(page, '/admin/collections/paginas/create', { titulo, slug: 'admin' }, 'slug')
    await expectMensagemLegivel(page, 'slug', erro, 'O endereço /admin já é usado pelo site. Escolha outro slug.')
    const comFaixa = await page.locator('#field-slug').boundingBox()

    await page.locator('#field-slug').fill(slugLivre)
    await expect(erro).toHaveCount(0, { timeout: 10_000 })
    const semFaixa = await page.locator('#field-slug').boundingBox()
    // A faixa ocupava espaço acima do campo; sem ela, o campo sobe.
    expect(semFaixa!.y).toBeLessThan(comFaixa!.y)
    const salvas = await payload.count({ collection: 'paginas', where: { slug: { equals: slugLivre } } })
    expect(salvas.totalDocs).toBe(0)
  })
})

for (const tela of [
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
]) {
  test(`em ${tela.width} px (tablet), a mensagem também aparece como faixa acima do campo`, async ({ page }) => {
    await page.setViewportSize(tela)
    await loginRest(page)
    const erro = await salvarEsperandoErro(page, '/admin/collections/paginas/create', { titulo, slug: 'admin' }, 'slug')
    await expectMensagemLegivel(page, 'slug', erro, 'O endereço /admin já é usado pelo site. Escolha outro slug.')
  })
}

test('no computador, o erro do campo continua no balão de sempre', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await loginRest(page)
  const erro = await salvarEsperandoErro(page, '/admin/collections/paginas/create', { titulo, slug: 'admin' }, 'slug')
  await expect(erro).toHaveText('O endereço /admin já é usado pelo site. Escolha outro slug.')
  await expect(erro).toHaveCSS('opacity', '1')
  // Balão por cima do campo, como o Payload desenha: fora do fluxo e numa linha só.
  await expect(erro).toHaveCSS('position', 'absolute')
  await expect(erro).toHaveCSS('white-space', 'nowrap')
  await expect(erro).toHaveCSS('display', 'block')
})
