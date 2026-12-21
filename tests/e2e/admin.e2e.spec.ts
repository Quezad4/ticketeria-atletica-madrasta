import { expect, test } from '@playwright/test'

// Sem usuário logado, o /admin leva para o login ou, com o banco vazio,
// para a criação do primeiro usuário. Nunca mostra o painel.
test('o /admin sem login mostra a tela de login ou de primeiro usuário', async ({ page }) => {
  await page.goto('/admin')

  await expect(page).toHaveURL(/\/admin\/(login|create-first-user)/)
  await expect(page.locator('input[name="email"]')).toBeVisible()
  await expect(page.locator('input[name="password"]')).toBeVisible()
})

test('a API de usuários recusa leitura sem login', async ({ request }) => {
  const response = await request.get('/api/users')

  expect(response.status()).toBe(403)
})

// Sem cadastro público: criar usuário pela API exige login, com o banco
// vazio ou não (o primeiro usuário só nasce pela tela própria do Payload).
test('a API de usuários recusa cadastro sem login', async ({ request }) => {
  const response = await request.post('/api/users', {
    data: { email: 'cadastro-publico@example.com', password: 'Qualquer-Senha-123' },
  })

  expect(response.status()).toBe(403)
})

test('o login do /admin cabe numa tela de celular pequena', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()

  await page.goto('/admin')
  await expect(page).toHaveURL(/\/admin\/(login|create-first-user)/)
  await expect(page.locator('input[name="email"]')).toBeInViewport()

  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(scrollWidth).toBeLessThanOrEqual(320)

  await context.close()
})
