import { expect, test } from '@playwright/test'

test('a página inicial responde e mostra o título', async ({ page }) => {
  const response = await page.goto('/')

  expect(response?.status()).toBe(200)
  await expect(page).toHaveTitle(/Atlética Madrasta/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Atlética Madrasta')
})
