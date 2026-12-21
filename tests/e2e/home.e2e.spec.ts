import { expect, test } from '@playwright/test'

test('a página inicial responde e mostra o título', async ({ page }) => {
  const response = await page.goto('/')

  expect(response?.status()).toBe(200)
  await expect(page).toHaveTitle(/Atlética Madrasta/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Atlética Madrasta')
})

test.describe('em tela de celular pequena (320 px)', () => {
  test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true })

  test('a página inicial mostra o título sem rolagem lateral', async ({ page }) => {
    await page.goto('/')

    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport()
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(scrollWidth).toBeLessThanOrEqual(320)
  })
})
