import { expect, test } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import config from '../../src/payload.config'
import type { Pagina } from '../../src/payload-types'

// Contato (issue #15): a /contato mostra o e-mail, o telefone e as redes das
// Configurações do site e, se existir, o texto da Página "contato" acima.
// Campo vazio não aparece, e não há formulário.
//
// O teste muda as Configurações do site, que aparecem em todas as páginas:
// roda no projeto chromium-contato, depois dos demais (ver
// playwright.config.ts). No fim, devolve as Configurações e a Página
// "contato" como estavam.

const GLOBAL = 'configuracoes-do-site'
const PAGINAS = 'paginas'

const suffix = randomBytes(4).toString('hex')
const email = `contato-${suffix}@example.com`
const telefone = '(62) 99999-0000'
const instagram = `https://instagram.com/madrasta-${suffix}`
const textoTopo = `Respondemos em até 2 dias ${suffix}.`

const CONTATO_VAZIO = { email: '', telefone: '' }
const REDES_VAZIAS = { instagram: '', facebook: '', youtube: '', outras: [] }

const conteudo = (text: string): Pagina['conteudo'] => ({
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
        children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }],
      },
    ],
  },
})

test.describe.configure({ mode: 'serial' })

let payload: Payload
let original: { contato: Record<string, unknown>; redes: Record<string, unknown> }
/** Página "contato" que já existia: o conteúdo dela é devolvido no fim. */
let paginaOriginal: { id: number | string; conteudo: unknown } | null = null
/** Página "contato" criada pelo teste: é apagada no fim. */
let paginaCriadaId: number | string | undefined

test.beforeAll(async ({ request }) => {
  // Faz o servidor de dev subir o Payload antes de a Local API deste
  // processo se conectar ao mesmo banco.
  expect((await request.get(`/api/${PAGINAS}`)).status()).toBe(200)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  // Chave própria no cache do getPayload: o destroy() do afterAll de outro
  // spec não pode fechar a instância deste, como acontece com --workers=1
  // (padrão no CI), e vice-versa.
  payload = await getPayload({ config, key: 'e2e-contato' })

  // Num banco em que as Configurações nunca foram salvas, contato e redes vêm
  // vazios ({}): com o vazio como padrão, o afterAll apaga o que o teste gravou.
  const atual = await payload.findGlobal({ slug: GLOBAL, depth: 0 })
  original = {
    contato: { ...CONTATO_VAZIO, ...atual.contato },
    redes: { ...REDES_VAZIAS, ...atual.redes },
  }

  await payload.updateGlobal({
    slug: GLOBAL,
    data: { contato: { email, telefone }, redes: { ...REDES_VAZIAS, instagram } },
  })

  const { docs } = await payload.find({ collection: PAGINAS, where: { slug: { equals: 'contato' } }, limit: 1 })
  if (docs[0]) {
    paginaOriginal = { id: docs[0].id, conteudo: docs[0].conteudo ?? null }
    await payload.update({ collection: PAGINAS, id: docs[0].id, data: { conteudo: conteudo(textoTopo) } })
  } else {
    const doc = await payload.create({
      collection: PAGINAS,
      data: { titulo: 'Contato', slug: 'contato', conteudo: conteudo(textoTopo) },
    })
    paginaCriadaId = doc.id
  }
})

test.afterAll(async () => {
  if (!payload) return
  if (original) await payload.updateGlobal({ slug: GLOBAL, data: original })
  if (paginaOriginal) {
    await payload.update({
      collection: PAGINAS,
      id: paginaOriginal.id,
      data: { conteudo: paginaOriginal.conteudo as Pagina['conteudo'] },
    })
  }
  if (paginaCriadaId !== undefined) await payload.delete({ collection: PAGINAS, id: paginaCriadaId })
  await payload.destroy()
})

test('a /contato mostra o e-mail, o telefone e as redes configurados', async ({ page }) => {
  await page.goto('/contato')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Contato')

  await expect(main.getByRole('link', { name: email })).toHaveAttribute('href', `mailto:${email}`)
  await expect(main.getByRole('link', { name: telefone })).toHaveAttribute('href', /^tel:/)
  const rede = main.getByRole('link', { name: /Instagram/ })
  await expect(rede).toHaveAttribute('href', instagram)
  await expect(rede).toHaveAttribute('rel', 'noopener noreferrer')
})

test('o texto da Página "contato" aparece acima dos canais, e não há formulário', async ({ page }) => {
  await page.goto('/contato')
  const main = page.getByRole('main')

  const texto = main.getByText(textoTopo)
  await expect(texto).toBeVisible()
  const topoTexto = (await texto.boundingBox())?.y ?? Infinity
  const topoEmail = (await main.getByRole('link', { name: email }).boundingBox())?.y ?? -Infinity
  expect(topoTexto).toBeLessThan(topoEmail)

  await expect(main.locator('form, input, textarea, select')).toHaveCount(0)
})

test('campo vazio não aparece', async ({ page }) => {
  await payload.updateGlobal({
    slug: GLOBAL,
    data: { contato: { email, telefone: '' }, redes: REDES_VAZIAS },
  })

  await page.goto('/contato')
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: email })).toBeVisible()
  await expect(main.locator('a[href^="tel:"]')).toHaveCount(0)
  await expect(main.getByText('WhatsApp')).toHaveCount(0)
  await expect(main.getByRole('heading', { name: 'Redes sociais' })).toHaveCount(0)
})

test('no celular (360 px), sem rolagem lateral', async ({ page }) => {
  await payload.updateGlobal({
    slug: GLOBAL,
    data: {
      contato: { email: `contato-com-endereco-bem-comprido-${suffix}@atleticamadrasta.example.com`, telefone },
      redes: { ...REDES_VAZIAS, instagram },
    },
  })

  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/contato')
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})
