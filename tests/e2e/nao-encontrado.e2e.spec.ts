import { expect, test } from '@playwright/test'

// Página não encontrada (issue #34): endereços que não existem mostram uma
// página em português, dentro do layout do site, com status 404 e um link
// para o Início. O /admin e o /api continuam com o 404 deles.

for (const caminho of ['/rota-inexistente', '/a/b/c', '/diretoria/nao-existe', '/api']) {
  test(`${caminho} mostra o 404 do site, em português e com o layout`, async ({ page }) => {
    const res = await page.goto(caminho)
    expect(res?.status()).toBe(404)

    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
    await expect(page.getByRole('heading', { level: 1, name: 'Página não encontrada' })).toBeVisible()
    await expect(page.getByText('O endereço que você abriu não existe ou foi removido.')).toBeVisible()
    await expect(page.getByText('This page could not be found')).toHaveCount(0)

    // Cabeçalho, menu e rodapé do site.
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Menu principal' })).toBeAttached()
    await expect(page.getByRole('contentinfo')).toBeVisible()
  })
}

test('o link do 404 volta para o Início', async ({ page }) => {
  await page.goto('/rota-inexistente')
  await page.getByRole('main').getByRole('link', { name: 'Voltar para o início' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Atlética Madrasta' })).toBeVisible()
})

test('no celular (360 px) o 404 não tem rolagem horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/um-endereco-bem-comprido-que-nao-existe-no-site-da-atletica')
  await expect(page.getByRole('heading', { level: 1, name: 'Página não encontrada' })).toBeVisible()
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(scrollWidth).toBeLessThanOrEqual(360)
})

test('o /api e o /admin continuam com o 404 deles, sem o layout do site', async ({ page, request }) => {
  const api = await request.get('/api/rota-inexistente')
  expect(api.status()).toBe(404)
  expect(api.headers()['content-type']).toContain('application/json')

  await page.goto('/admin/rota-inexistente')
  await expect(page.getByRole('navigation', { name: 'Menu principal' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toHaveCount(0)
})

// Testes do QA (PR #35): competição inexistente e o que os robôs veem.

test('uma competição inexistente também mostra o 404 do site', async ({ page }) => {
  // Antes do #29 cai na rota pega-tudo; depois, no notFound() da página da
  // competição. Nos dois casos, o resultado tem de ser o mesmo.
  const res = await page.goto('/competicoes/competicao-que-nao-existe')
  expect(res?.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1, name: 'Página não encontrada' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Menu principal' })).toBeAttached()
  await expect(page.getByRole('contentinfo')).toBeVisible()
})

test('o 404 do site não é indexado e responde 404 também a POST e HEAD', async ({ page, request }) => {
  await page.goto('/rota-inexistente')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)

  expect((await request.post('/rota-inexistente', { form: { campo: 'valor' } })).status()).toBe(404)
  expect((await request.head('/rota-inexistente')).status()).toBe(404)
})
