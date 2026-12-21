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
