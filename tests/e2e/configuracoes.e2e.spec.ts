import { expect, test, type Locator } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { mensagemMidiaInexistente } from '../../src/lib/midia'
import config from '../../src/payload.config'
import { idDeMidiaInexistente } from './midia'

// Configurações do site e Mídia (issue #10): o que a diretoria salva no /admin
// aparece no header e no footer, e visitante não altera nada.
//
// O teste usa a Local API do Payload (no banco do seu .env) para criar um
// usuário temporário, deixar as Configurações num estado conhecido e, no fim,
// devolver tudo como estava e apagar o usuário e a imagem de teste.

const SLUG = 'configuracoes-do-site'

// PNG 1x1 válido, só para o teste de upload.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const suffix = randomBytes(4).toString('hex')
const admin = {
  email: `e2e-configuracoes-${suffix}@example.com`,
  password: randomBytes(18).toString('base64url'),
}

const VAZIO = {
  logo: null,
  contato: { email: '', telefone: '' },
  redes: { instagram: '', facebook: '', youtube: '', outras: [] },
  rodape: { frase: '', copyright: '' },
}

test.describe.configure({ mode: 'serial' })

let payload: Payload
let original: Record<string, unknown>
let userId: number | string | undefined
let mediaId: number | string | undefined

test.beforeAll(async ({ request }) => {
  // Faz o servidor de dev subir o Payload (e criar as tabelas) antes de a
  // Local API deste processo se conectar ao mesmo banco.
  expect((await request.get(`/api/globals/${SLUG}`)).status()).toBe(200)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config })

  // Num banco em que as Configurações nunca foram salvas, contato e redes vêm
  // vazios ({}). Guardar cada campo com o vazio como padrão garante que o
  // afterAll apague o que o teste gravou, em vez de deixar os dados de teste.
  const atual = await payload.findGlobal({ slug: SLUG, depth: 0 })
  original = {
    logo: atual.logo ?? null,
    contato: { ...VAZIO.contato, ...atual.contato },
    redes: { ...VAZIO.redes, ...atual.redes },
    rodape: { ...VAZIO.rodape, ...atual.rodape },
  }

  const user = await payload.create({ collection: 'users', data: { ...admin, papel: 'admin' } })
  userId = user.id

  await payload.updateGlobal({ slug: SLUG, data: VAZIO })
})

test.afterAll(async () => {
  if (!payload) return
  await payload.updateGlobal({ slug: SLUG, data: original })
  if (mediaId !== undefined) await payload.delete({ collection: 'media', id: mediaId })
  if (userId !== undefined) await payload.delete({ collection: 'users', id: userId })
  await payload.destroy()
})

test('visitante lê as Configurações, mas não altera', async ({ request }) => {
  expect((await request.get(`/api/globals/${SLUG}`)).status()).toBe(200)

  const update = await request.post(`/api/globals/${SLUG}`, {
    data: { rodape: { frase: 'invasão' } },
  })
  expect(update.status()).toBe(403)

  const doc = await payload.findGlobal({ slug: SLUG, depth: 0 })
  expect(doc.rodape?.frase ?? '').toBe('')
})

test('visitante vê a Mídia, mas não envia imagem', async ({ request }) => {
  expect((await request.get('/api/media')).status()).toBe(200)

  const upload = await request.post('/api/media', {
    multipart: {
      file: { name: 'visitante.png', mimeType: 'image/png', buffer: PNG_1X1 },
      _payload: JSON.stringify({ alt: 'Imagem de visitante' }),
    },
  })
  expect(upload.status()).toBe(403)
})

test('com tudo vazio, o rodapé não mostra seções nem copyright', async ({ page }) => {
  await page.goto('/')

  const footer = page.getByRole('contentinfo')
  await expect(footer).toBeVisible()
  await expect(footer.getByRole('heading')).toHaveCount(0)
  await expect(footer.getByRole('link')).toHaveCount(0)
  await expect(footer.locator('p')).toHaveCount(0)
})

test('valor salvo nas Configurações no /admin aparece no rodapé', async ({ page }) => {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(admin.email)
  await page.locator('input[name="password"]').fill(admin.password)
  await page.locator('button[type="submit"]').click()
  await expect(page).not.toHaveURL(/\/admin\/login/)

  await page.goto(`/admin/globals/${SLUG}`)
  await page.locator('#field-contato__email').fill('contato-e2e@example.com')
  await page.locator('#field-contato__telefone').fill('+55 62 99999-0000')
  await page.locator('#field-redes__instagram').fill('https://instagram.com/madrasta-e2e')
  await page.locator('#field-rodape__frase').fill(`Frase de teste ${suffix}`)
  await page.locator('#field-rodape__copyright').fill('© {ano} Madrasta e2e')
  await page.locator('#action-save').click()
  await expect(page.getByText(/updated successfully|atualizad/i).first()).toBeVisible()

  await page.goto('/')
  const footer = page.getByRole('contentinfo')

  await expect(footer.getByRole('link', { name: 'contato-e2e@example.com' })).toHaveAttribute(
    'href',
    'mailto:contato-e2e@example.com',
  )
  await expect(footer.getByRole('link', { name: '+55 62 99999-0000' })).toHaveAttribute('href', 'tel:+5562999990000')

  const instagram = footer.getByRole('link', { name: /Instagram/ })
  await expect(instagram).toHaveAttribute('href', 'https://instagram.com/madrasta-e2e')
  await expect(instagram).toHaveAttribute('target', '_blank')
  await expect(instagram).toHaveAttribute('rel', 'noopener noreferrer')

  // Campos deixados vazios não aparecem.
  await expect(footer.getByRole('link', { name: /Facebook|YouTube/ })).toHaveCount(0)

  await expect(footer.getByText(`Frase de teste ${suffix}`)).toBeVisible()
  await expect(footer.getByText(`© ${new Date().getFullYear()} Madrasta e2e`)).toBeVisible()
})

test('link inseguro ou sem https nas redes é recusado, com a mesma regra na mensagem', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  for (const instagram of ['javascript:alert(1)', 'http://instagram.com/madrasta']) {
    const response = await request.post(`/api/globals/${SLUG}`, { data: { redes: { instagram } } })
    expect(response.status()).toBe(400)
    expect(JSON.stringify(await response.json())).toContain('Informe um link completo começando com https://')
  }

  const doc = await payload.findGlobal({ slug: SLUG, depth: 0 })
  expect(doc.redes?.instagram).toBe('https://instagram.com/madrasta-e2e')
})

test('nem logado a Mídia importa imagem por URL', async ({ request }) => {
  const login = await request.post('/api/users/login', { data: admin })
  expect(login.status()).toBe(200)

  // A recusa tem de vir da configuração (importação por URL desligada), e não
  // de uma falha qualquer ao baixar o link: por isso o teste confere a mensagem.

  // Endpoint do painel que baixa a imagem de um link no servidor.
  const paste = await request.get(`/api/media/paste-url?src=${encodeURIComponent('https://example.com/logo.png')}`)
  expect(paste.status()).toBe(400)
  expect(JSON.stringify(await paste.json())).toContain('Pasting from URL is not enabled for this collection.')

  // Criar a imagem mandando só a URL do arquivo também é recusado.
  const viaUrl = await request.post('/api/media', {
    data: { alt: 'Imagem por URL', filename: 'remota.png', url: 'https://example.com/logo.png' },
  })
  expect(viaUrl.status()).toBe(400)
  expect(JSON.stringify(await viaUrl.json())).toContain('Uploading files from URLs is disabled for this collection.')
  expect((await payload.find({ collection: 'media', where: { alt: { equals: 'Imagem por URL' } } })).totalDocs).toBe(0)
})

test('logo com id de Mídia inexistente é recusado com 400 e mensagem clara', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)
  const inexistente = await idDeMidiaInexistente(payload, `configuracoes-${suffix}`)

  const res = await request.post(`/api/globals/${SLUG}`, { data: { logo: inexistente } })
  expect(res.status()).toBe(400)
  expect(JSON.stringify(await res.json())).toContain(mensagemMidiaInexistente([inexistente]))
  expect((await payload.findGlobal({ slug: SLUG, depth: 0 })).logo ?? null).toBeNull()

  // Com uma imagem que existe, o logo continua sendo salvo pela API.
  const media = await payload.create({
    collection: 'media',
    data: { alt: `Logo válido ${suffix}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `logo-valido-e2e-${suffix}.png`, size: PNG_1X1.length },
  })
  try {
    const valido = await request.post(`/api/globals/${SLUG}`, { data: { logo: media.id } })
    expect(valido.status()).toBe(200)
    expect((await payload.findGlobal({ slug: SLUG, depth: 0 })).logo).toBe(media.id)
  } finally {
    await payload.updateGlobal({ slug: SLUG, data: { logo: null } })
    await payload.delete({ collection: 'media', id: media.id })
  }
})

test('logo com id grande demais ou com casas decimais é recusado com 400, não 500', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  for (const logo of [2_147_483_648, 1.5, 1e20]) {
    const res = await request.post(`/api/globals/${SLUG}`, { data: { logo } })
    expect(res.status(), `logo ${logo}`).toBe(400)
    expect(JSON.stringify(await res.json())).toContain(mensagemMidiaInexistente([logo]))
    expect((await payload.findGlobal({ slug: SLUG, depth: 0 })).logo ?? null).toBeNull()
  }
})

test('header mostra o logo das Configurações e volta ao texto sem logo', async ({ page, request }) => {
  const media = await payload.create({
    collection: 'media',
    data: { alt: 'Logo de teste da Atlética Madrasta' },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `logo-e2e-${suffix}.png`, size: PNG_1X1.length },
  })
  mediaId = media.id
  await payload.updateGlobal({ slug: SLUG, data: { logo: media.id } })

  await page.goto('/')
  const brand = page.getByRole('banner').getByRole('link', { name: 'Logo de teste da Atlética Madrasta' })
  await expect(brand).toHaveAttribute('href', '/')
  const logo = brand.getByRole('img')
  const src = await logo.getAttribute('src')
  expect(src).toBeTruthy()
  expect((await request.get(src!)).status()).toBe(200)
  await expect(logo).toHaveJSProperty('complete', true)

  await payload.updateGlobal({ slug: SLUG, data: { logo: null } })
  await page.goto('/')
  await expect(page.getByRole('banner').getByRole('link', { name: 'Atlética Madrasta', exact: true })).toBeVisible()
  await expect(page.getByRole('banner').getByRole('img')).toHaveCount(0)
})

// Issue #24: uma palavra enorme, sem espaço, salva nas Configurações não pode
// empurrar a página para o lado; e textos comuns não podem ser quebrados no
// meio das palavras.

const PALAVRA_LONGA = {
  frase: 'Madrasta'.repeat(15),
  rede: 'RedeSocial'.repeat(12),
  copyright: 'Direitos'.repeat(15),
}

const TEXTO_COMUM = {
  frase: 'Garra, raça e coração: a Atlética Madrasta está em todas as competições do ano.',
  rede: 'TikTok da Madrasta',
  copyright: '© 2026 Atlética Madrasta. Todos os direitos reservados.',
}

function rodapeCom(textos: typeof TEXTO_COMUM) {
  return {
    ...VAZIO,
    redes: { ...VAZIO.redes, outras: [{ nome: textos.rede, link: 'https://example.com/madrasta' }] },
    rodape: { frase: textos.frase, copyright: textos.copyright },
  }
}

// Palavras do elemento que o navegador desenhou em mais de uma linha.
async function palavrasQuebradas(locator: Locator): Promise<string[]> {
  return locator.evaluate((el) => {
    const quebradas: string[] = []
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const texto = node.textContent ?? ''
      for (const match of texto.matchAll(/\S+/g)) {
        const range = document.createRange()
        range.setStart(node, match.index)
        range.setEnd(node, match.index + match[0].length)
        if (range.getClientRects().length > 1) quebradas.push(match[0])
      }
    }
    return quebradas
  })
}

test('palavra longa sem espaço no rodapé não gera rolagem lateral', async ({ page }) => {
  for (const palavra of Object.values(PALAVRA_LONGA)) expect(palavra).toHaveLength(120)
  await payload.updateGlobal({ slug: SLUG, data: rodapeCom(PALAVRA_LONGA) })

  try {
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/')
      const footer = page.getByRole('contentinfo')

      for (const palavra of Object.values(PALAVRA_LONGA)) {
        const texto = footer.getByText(palavra)
        await expect(texto, `${palavra.slice(0, 12)}… em ${width}px`).toBeVisible()
        const box = await texto.boundingBox()
        expect(box!.x + box!.width, `${palavra.slice(0, 12)}… em ${width}px`).toBeLessThanOrEqual(width)
      }

      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(scrollWidth, `rolagem lateral em ${width}px`).toBeLessThanOrEqual(width)
    }
  } finally {
    await payload.updateGlobal({ slug: SLUG, data: VAZIO })
  }
})

test('texto comum no rodapé não é quebrado no meio das palavras', async ({ page }) => {
  await payload.updateGlobal({ slug: SLUG, data: rodapeCom(TEXTO_COMUM) })

  try {
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/')
      const footer = page.getByRole('contentinfo')

      for (const texto of Object.values(TEXTO_COMUM)) {
        const locator = footer.getByText(texto)
        await expect(locator).toBeVisible()
        expect(await palavrasQuebradas(locator), `${texto} em ${width}px`).toEqual([])
      }
    }
  } finally {
    await payload.updateGlobal({ slug: SLUG, data: VAZIO })
  }
})
