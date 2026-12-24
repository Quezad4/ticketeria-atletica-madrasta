import { expect, type Locator, type Page, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { mensagemMidiaInexistente } from '../../src/lib/midia'
import {
  MSG_LINK_FORMATO,
  MSG_TEXTO_SEM_LINK,
  msgLinkInexistente,
  PAGINA_INICIAL_SLUG,
} from '../../src/lib/pagina-inicial'
import config from '../../src/payload.config'
import { idDeMidiaInexistente } from './midia'

// Página inicial (issue #16): o que a diretoria salva no global "Página
// inicial" aparece na home, na ordem certa; seção vazia não aparece; todos os
// links levam a páginas que existem; visitante não altera nada.
//
// O teste usa a Local API do Payload (no banco do seu .env) para criar um
// usuário, duas imagens, uma Página e uma competição temporárias. No fim,
// devolve a Página inicial como estava e apaga o resto.

const SLUG = PAGINA_INICIAL_SLUG

// PNG 1x1 válido, só para as imagens de teste.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const suffix = randomBytes(4).toString('hex')
const admin = {
  email: `e2e-pagina-inicial-${suffix}@example.com`,
  password: randomBytes(18).toString('base64url'),
}

const pagina = { titulo: `Seja Sócio E2E ${suffix}`, slug: `e2e-inicio-${suffix}` }
const competicao = { nome: `Copa E2E ${suffix}`, slug: `e2e-copa-${suffix}` }

const VAZIO = {
  destaque: { titulo: '', subtitulo: '', imagem: null, textoBotao: '', linkBotao: '' },
  quemSomos: { titulo: '', texto: null, imagem: null },
}

const textoRico = (text: string) => ({
  root: {
    type: 'root',
    version: 1,
    direction: 'ltr' as const,
    format: '' as const,
    indent: 0,
    children: [
      {
        type: 'paragraph',
        version: 1,
        direction: 'ltr',
        format: '',
        indent: 0,
        textFormat: 0,
        children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }],
      },
    ],
  },
})

test.describe.configure({ mode: 'serial' })

let payload: Payload
let original: Record<string, unknown>
let userId: number | string | undefined
let paginaId: number | string | undefined
let competicaoId: number | string | undefined
const mediaIds: number[] = []

async function criarImagem(nome: string) {
  const media = await payload.create({
    collection: 'media',
    data: { alt: `${nome} ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `home-${nome}-${suffix}.png`, size: PNG_1X1.length },
  })
  mediaIds.push(media.id)
  return media.id
}

/** Conteúdo completo, com o botão para a Página de teste. */
function completo() {
  return {
    destaque: {
      titulo: `Bem-vindo E2E ${suffix}`,
      subtitulo: `Subtítulo do destaque ${suffix}`,
      imagem: mediaIds[0],
      textoBotao: 'Seja sócio',
      linkBotao: `/${pagina.slug}`,
    },
    quemSomos: { titulo: `Quem somos E2E ${suffix}`, texto: textoRico(`Texto do quem somos ${suffix}.`), imagem: mediaIds[1] },
  }
}

/** A imagem terminou de carregar e abriu (não é um ícone de imagem quebrada). */
async function expectImagemCarregada(imagem: Locator) {
  await expect(imagem).toBeVisible()
  await expect(imagem).toHaveJSProperty('complete', true)
  expect(await imagem.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
}

async function expectSemRolagemLateral(page: Page, largura: number) {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(scrollWidth).toBeLessThanOrEqual(largura)
}

test.beforeAll(async ({ request }) => {
  // Faz o servidor de dev subir o Payload (e criar as tabelas) antes de a
  // Local API deste processo se conectar ao mesmo banco.
  expect((await request.get(`/api/globals/${SLUG}`)).status()).toBe(200)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  // Chave própria no cache do getPayload: o destroy() do afterAll de outro
  // spec não pode fechar a instância deste.
  payload = await getPayload({ config, key: 'e2e-pagina-inicial' })

  // Num banco em que a Página inicial nunca foi salva, os grupos vêm vazios
  // ({}). Guardar cada campo com o vazio como padrão garante que o afterAll
  // apague o que o teste gravou.
  const atual = (await payload.findGlobal({ slug: SLUG, depth: 0 })) as unknown as typeof VAZIO
  original = {
    destaque: { ...VAZIO.destaque, ...atual.destaque },
    quemSomos: { ...VAZIO.quemSomos, ...atual.quemSomos },
  }

  const user = await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })
  userId = user.id
  await criarImagem('destaque')
  await criarImagem('quem-somos')

  const doc = await payload.create({ collection: 'paginas', data: pagina })
  paginaId = doc.id
  const comp = await payload.create({ collection: 'competicoes', data: { ...competicao, ordem: 999 } })
  competicaoId = comp.id

  await payload.updateGlobal({ slug: SLUG, data: VAZIO })
})

test.afterAll(async () => {
  if (!payload) return
  await payload.updateGlobal({ slug: SLUG, data: original })
  if (paginaId !== undefined) await payload.delete({ collection: 'paginas', id: paginaId })
  if (competicaoId !== undefined) await payload.delete({ collection: 'competicoes', id: competicaoId })
  for (const id of mediaIds) await payload.delete({ collection: 'media', id })
  if (userId !== undefined) await payload.delete({ collection: 'users', id: userId })
  await payload.destroy()
})

test('visitante lê a Página inicial, mas não altera', async ({ request }) => {
  expect((await request.get(`/api/globals/${SLUG}`)).status()).toBe(200)

  const update = await request.post(`/api/globals/${SLUG}`, { data: { destaque: { titulo: 'invasão' } } })
  expect(update.status()).toBe(403)

  const doc = await payload.findGlobal({ slug: SLUG, depth: 0 })
  expect(doc.destaque?.titulo ?? '').toBe('')
})

test('sem conteúdo cadastrado, a home mostra só o nome, as chamadas e o que vem das coleções', async ({ page }) => {
  await page.goto('/')
  const main = page.getByRole('main')

  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Atlética Madrasta')
  await expect(main.locator('[data-secao="destaque"]')).toHaveCount(0)
  await expect(main.locator('[data-secao="quem-somos"]')).toHaveCount(0)
  await expect(main.locator('[data-secao="chamadas"]')).toBeVisible()
  await expect(main.getByRole('heading', { name: 'Quem somos' })).toHaveCount(0)
})

test('logado no /admin: link do botão inválido ou para página que não existe é recusado com mensagem clara', async ({
  request,
}) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const casos: [Record<string, string>, string][] = [
    [{ textoBotao: 'Ir', linkBotao: '#' }, MSG_LINK_FORMATO],
    [{ textoBotao: 'Ir', linkBotao: 'javascript:alert(1)' }, MSG_LINK_FORMATO],
    [{ textoBotao: 'Ir', linkBotao: '//outro-site.com' }, MSG_LINK_FORMATO],
    [{ textoBotao: 'Ir', linkBotao: `/nao-existe-${suffix}` }, msgLinkInexistente(`/nao-existe-${suffix}`)],
    [{ textoBotao: 'Ir', linkBotao: `/competicoes/nao-existe-${suffix}` }, msgLinkInexistente(`/competicoes/nao-existe-${suffix}`)],
    [{ textoBotao: 'Ir', linkBotao: '' }, MSG_TEXTO_SEM_LINK],
  ]
  for (const [destaque, mensagem] of casos) {
    const res = await request.post(`/api/globals/${SLUG}`, { data: { destaque: { titulo: 'Não salva', ...destaque } } })
    expect(res.status(), destaque.linkBotao).toBe(400)
    expect(JSON.stringify(await res.json()), destaque.linkBotao).toContain(mensagem)
  }
  const doc = await payload.findGlobal({ slug: SLUG, depth: 0 })
  expect(doc.destaque?.titulo ?? '').toBe('')
})

test('imagem com id de Mídia inexistente ou fora do inteiro é recusada com 400 e mensagem clara', async ({
  request,
}) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)
  await payload.updateGlobal({
    slug: SLUG,
    data: { destaque: { ...VAZIO.destaque, imagem: mediaIds[0] }, quemSomos: { ...VAZIO.quemSomos, imagem: mediaIds[1] } },
  })
  const apagado = await idDeMidiaInexistente(payload, `pagina-inicial-${suffix}`)

  for (const imagem of [apagado, 2_147_483_648, 1.5]) {
    for (const grupo of ['destaque', 'quemSomos'] as const) {
      const res = await request.post(`/api/globals/${SLUG}`, { data: { [grupo]: { imagem } } })
      expect(res.status(), `${grupo}.imagem ${imagem}`).toBe(400)
      expect(JSON.stringify(await res.json()), `${grupo}.imagem ${imagem}`).toContain(mensagemMidiaInexistente([imagem]))
    }
  }
  const doc = await payload.findGlobal({ slug: SLUG, depth: 0 })
  expect(doc.destaque?.imagem).toBe(mediaIds[0])
  expect(doc.quemSomos?.imagem).toBe(mediaIds[1])

  await payload.updateGlobal({ slug: SLUG, data: VAZIO })
})

test('texto salvo no destaque pelo /admin aparece na home', async ({ page }) => {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(admin.email)
  await page.locator('input[name="password"]').fill(admin.password)
  await page.locator('button[type="submit"]').click()
  await expect(page).not.toHaveURL(/\/admin\/login/)

  const titulo = `Destaque pelo painel ${suffix}`
  await page.goto(`/admin/globals/${SLUG}`)
  await page.locator('#field-destaque__titulo').fill(titulo)
  await page.locator('#field-destaque__subtitulo').fill(`Subtítulo pelo painel ${suffix}`)
  await page.locator('#action-save').click()
  await expect(page.getByText(/updated successfully|atualizad/i).first()).toBeVisible()

  await page.goto('/')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(titulo)
  await expect(main.getByText(`Subtítulo pelo painel ${suffix}`)).toBeVisible()
})

test('home completa: destaque, Quem somos, chamadas, competições e patrocinadores, nesta ordem', async ({ page }) => {
  await payload.updateGlobal({ slug: SLUG, data: completo() })
  await page.goto('/')
  const main = page.getByRole('main')

  await expect(main.getByRole('heading', { level: 1 })).toHaveText(`Bem-vindo E2E ${suffix}`)
  await expect(main.getByText(`Subtítulo do destaque ${suffix}`)).toBeVisible()
  await expectImagemCarregada(main.getByRole('img', { name: `destaque ${suffix}` }))

  await expect(main.getByRole('heading', { level: 2, name: `Quem somos E2E ${suffix}` })).toBeVisible()
  await expect(main.getByText(`Texto do quem somos ${suffix}.`)).toBeVisible()
  await expectImagemCarregada(main.getByRole('img', { name: `quem-somos ${suffix}` }))

  await expect(main.getByRole('heading', { level: 3, name: competicao.nome })).toBeVisible()

  // Ordem no documento; a faixa de patrocinadores, se houver algum ativo, fica por último.
  const ordem = await main.evaluate((el) =>
    [...el.querySelectorAll('[data-secao], #patrocinadores-titulo')].map((n) =>
      n.id === 'patrocinadores-titulo' ? 'patrocinadores' : n.getAttribute('data-secao'),
    ),
  )
  expect(ordem.filter((s) => s !== 'patrocinadores')).toEqual(['destaque', 'quem-somos', 'chamadas', 'competicoes'])
  if (ordem.includes('patrocinadores')) expect(ordem.at(-1)).toBe('patrocinadores')
})

// Com a regra da Mídia (issue #27), o visitante só baixa imagem em uso público.
// As duas da Página inicial entram na lista enquanto estão nela.
test('visitante baixa as imagens da Página inicial só enquanto estão nela', async ({ request }) => {
  const urls: string[] = []
  for (const id of mediaIds) {
    const media = await payload.findByID({ collection: 'media', id })
    expect(media.url).toMatch(/^\/api\/media\/file\//)
    urls.push(media.url!)
  }

  await payload.updateGlobal({ slug: SLUG, data: completo() })
  for (const [i, id] of mediaIds.entries()) {
    expect((await request.get(`/api/media/${id}`)).status(), `api ${id}`).toBe(200)
    expect((await request.get(urls[i])).status(), urls[i]).toBe(200)
  }

  // Fora da Página inicial (e de qualquer outro uso), voltam a ser só do painel.
  await payload.updateGlobal({ slug: SLUG, data: VAZIO })
  for (const [i, id] of mediaIds.entries()) {
    expect((await request.get(`/api/media/${id}`)).status(), `api ${id}`).toBe(404)
    expect((await request.get(urls[i])).status(), urls[i]).toBe(403)
  }

  await payload.updateGlobal({ slug: SLUG, data: completo() })
})

test('o botão do destaque abre a página do link', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('main').getByRole('link', { name: 'Seja sócio' }).click()
  await expect(page).toHaveURL(new RegExp(`/${pagina.slug}$`))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(pagina.titulo)
})

test('as chamadas e os cards abrem as páginas certas', async ({ page }) => {
  // A Diretoria mostra o ano da gestão no título, quando há uma cadastrada.
  const destinos: [string, RegExp, string | RegExp][] = [
    ['Diretoria', /\/diretoria$/, /^Diretoria( \d{4})?$/],
    ['Modalidades', /\/modalidades$/, 'Modalidades'],
    ['Competições', /\/competicoes$/, 'Competições'],
    [competicao.nome, new RegExp(`/competicoes/${competicao.slug}$`), competicao.nome],
  ]
  for (const [nome, url, titulo] of destinos) {
    await page.goto('/')
    await page.getByRole('main').getByRole('link', { name: nome, exact: true }).click()
    await expect(page).toHaveURL(url)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(titulo)
  }
})

test('todos os links da home levam a páginas que existem', async ({ page, request }) => {
  await page.goto('/')
  const hrefs = await page
    .getByRole('main')
    .locator('a')
    .evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))
  expect(hrefs.length).toBeGreaterThan(0)

  for (const href of new Set(hrefs)) {
    expect(href, 'link vazio ou só com "#"').not.toMatch(/^(#.*)?$/)
    if (href.startsWith('/')) {
      expect((await request.get(href)).status(), href).toBe(200)
    } else {
      // Links externos (patrocinadores) são http(s) completos.
      expect(href, href).toMatch(/^https?:\/\//)
    }
  }
})

test('se a página do link for apagada depois, o botão some da home', async ({ page }) => {
  await payload.delete({ collection: 'paginas', id: paginaId! })
  paginaId = undefined

  await page.goto('/')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(`Bem-vindo E2E ${suffix}`)
  await expect(main.getByRole('link', { name: 'Seja sócio' })).toHaveCount(0)
})

test.describe('no celular (360 px)', () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })

  test('home completa sem rolagem lateral, mesmo com palavra muito longa', async ({ page }) => {
    const dados = completo()
    await payload.updateGlobal({
      slug: SLUG,
      data: { ...dados, destaque: { ...dados.destaque, titulo: `TituloMuitoLongoSemEspacoNenhum${suffix}`, textoBotao: '', linkBotao: '' } },
    })
    await page.goto('/')

    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
    await expectSemRolagemLateral(page, 360)
  })
})
