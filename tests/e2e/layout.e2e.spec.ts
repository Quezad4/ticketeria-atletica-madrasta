import { expect, type Page, test } from '@playwright/test'

import { gotoComMenuPronto, menu } from './menu'

// Layout base (issue #9): header com marca e menu, footer, menu "hambúrguer"
// até 768 px. Páginas ainda não criadas dão 404; aqui só importa a navegação.
// Antes de clicar, tocar ou usar o teclado no menu, os testes esperam ele
// ficar pronto (gotoComMenuPronto), para não clicar antes da hidratação (#31).

const TOP_LEVEL = ['Início', 'Associação', 'Modalidades', 'Competições', 'Diretoria', 'Contato']
const COMPETICOES = [
  ['Jim', '/competicoes/jim'],
  ['Maior Inter', '/competicoes/maior-inter'],
  ['Interbixos', '/competicoes/interbixos'],
  ['Intermed', '/competicoes/intermed'],
  ['Copinha', '/competicoes/copinha'],
] as const

const competicoesButton = (page: Page) => menu(page).getByRole('button', { name: 'Competições' })

async function expectNoHorizontalScroll(page: Page, width: number) {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(scrollWidth).toBeLessThanOrEqual(width)
}

test.describe('no computador', () => {
  test('mostra a marca, o menu na ordem certa e o rodapé', async ({ page }) => {
    await page.goto('/')

    const brand = page.getByRole('banner').getByRole('link', { name: 'Atlética Madrasta' })
    await expect(brand).toHaveAttribute('href', '/')

    await expect(menu(page).getByRole('button', { name: 'Menu' })).toBeHidden()
    const items = menu(page).locator(':scope > ul > li > :is(a, button)')
    await expect(items).toHaveText(TOP_LEVEL)
    await expect(menu(page).getByRole('link', { name: 'Início' })).toHaveAttribute('aria-current', 'page')

    // O conteúdo do rodapé vem das Configurações do site (issue #10) e cada
    // seção só aparece se preenchida: o teste completo está em
    // configuracoes.e2e.spec.ts. Aqui basta o rodapé estar na página.
    await expect(page.getByRole('contentinfo')).toBeVisible()
  })

  test('abre o submenu de Competições e navega para uma competição', async ({ page }) => {
    await gotoComMenuPronto(page)

    const button = competicoesButton(page)
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')

    const submenu = page.locator('#submenu-competicoes')
    for (const [label, href] of COMPETICOES) {
      await expect(submenu.getByRole('link', { name: label, exact: true })).toHaveAttribute('href', href)
    }

    await submenu.getByRole('link', { name: 'Maior Inter' }).click()
    // Com a página da competição (issue #13), o primeiro clique faz o
    // npm run dev compilar a rota na hora; com os testes em paralelo isso
    // levou ~6 s. A verificação é a mesma, só espera mais que os 5 s padrão.
    await expect(page).toHaveURL(/\/competicoes\/maior-inter$/, { timeout: 15_000 })
  })

  test('navega pelo menu com o teclado, com foco visível', async ({ page }) => {
    await gotoComMenuPronto(page)

    // O primeiro Tab mostra o atalho para pular direto ao conteúdo.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toBeFocused()
    await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toBeVisible()

    const button = competicoesButton(page)
    await button.focus()
    const outline = await button.evaluate((el) => getComputedStyle(el).outlineStyle)
    expect(outline).not.toBe('none')

    await page.keyboard.press('Enter')
    await expect(button).toHaveAttribute('aria-expanded', 'true')

    await page.keyboard.press('Tab')
    await expect(page.locator('#submenu-competicoes').getByRole('link', { name: 'Jim' })).toBeFocused()

    // Esc fecha o submenu e devolve o foco ao botão.
    await page.keyboard.press('Escape')
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await expect(button).toBeFocused()

    // Sair do submenu com Tab (depois de Copinha) fecha o submenu.
    await page.keyboard.press('Enter')
    for (let i = 0; i < 6; i++) await page.keyboard.press('Tab')
    await expect(menu(page).getByRole('link', { name: 'Diretoria' })).toBeFocused()
    await expect(button).toHaveAttribute('aria-expanded', 'false')

    // Enter num link do menu navega.
    await menu(page).getByRole('link', { name: 'Diretoria' }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/diretoria$/)
  })

  for (const width of [769, 800, 850, 1024]) {
    test(`com ${width} px a marca fica numa linha e o menu numa fileira só`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/')

      const brand = page.getByRole('banner').getByRole('link', { name: 'Atlética Madrasta' })
      const { height, lineHeight } = await brand.evaluate((el) => ({
        height: el.getBoundingClientRect().height,
        lineHeight: parseFloat(getComputedStyle(el).lineHeight),
      }))
      expect(height).toBeLessThan(lineHeight * 1.5)

      const tops = await menu(page)
        .locator(':scope > ul > li')
        .evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)))
      expect(new Set(tops).size).toBe(1)

      await expectNoHorizontalScroll(page, width)
    })
  }

  test('com 769 px de largura o menu já aparece em linha', async ({ page }) => {
    await page.setViewportSize({ width: 769, height: 800 })
    await page.goto('/')

    await expect(menu(page).getByRole('button', { name: 'Menu' })).toBeHidden()
    await expect(menu(page).getByRole('link', { name: 'Contato' })).toBeVisible()
    await expectNoHorizontalScroll(page, 769)
  })
})

test.describe('no celular', () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })

  test('abre o hambúrguer e navega para uma página', async ({ page }) => {
    await gotoComMenuPronto(page)

    const toggle = menu(page).getByRole('button', { name: 'Menu' })
    await expect(toggle).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(menu(page).getByRole('link', { name: 'Associação' })).toBeHidden()

    await toggle.tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(menu(page).getByRole('link', { name: 'Associação' })).toBeVisible()
    await expectNoHorizontalScroll(page, 360)

    await toggle.tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(menu(page).getByRole('link', { name: 'Associação' })).toBeHidden()

    await toggle.tap()
    await menu(page).getByRole('link', { name: 'Associação' }).tap()
    // Com as Páginas (issue #15), /associacao passa a ser a rota /[slug], que o
    // npm run dev compila no primeiro acesso e pode passar dos 5 s padrão.
    await expect(page).toHaveURL(/\/associacao$/, { timeout: 15_000 })
  })

  test('o submenu de Competições funciona no toque', async ({ page }) => {
    await gotoComMenuPronto(page)

    await menu(page).getByRole('button', { name: 'Menu' }).tap()
    const button = competicoesButton(page)
    await button.tap()
    await expect(button).toHaveAttribute('aria-expanded', 'true')

    const copinha = page.locator('#submenu-competicoes').getByRole('link', { name: 'Copinha' })
    await expect(copinha).toBeVisible()
    await expectNoHorizontalScroll(page, 360)

    await copinha.tap()
    await expect(page).toHaveURL(/\/competicoes\/copinha$/)
  })

  // Com o submenu aberto, os itens abaixo dele (Diretoria e Contato) também
  // precisam funcionar com um toque só, sem o menu mudar de lugar no meio dele.
  for (const [label, path] of [
    ['Diretoria', '/diretoria'],
    ['Contato', '/contato'],
  ] as const) {
    test(`com o submenu de Competições aberto, um toque em ${label} navega`, async ({ page }) => {
      await gotoComMenuPronto(page)

      await menu(page).getByRole('button', { name: 'Menu' }).tap()
      const button = competicoesButton(page)
      await button.tap()
      await expect(button).toHaveAttribute('aria-expanded', 'true')

      await menu(page).getByRole('link', { name: label, exact: true }).tap()
      // /contato é rota nova (issue #15): mesma espera da compilação acima.
      await expect(page).toHaveURL(new RegExp(`${path}$`), { timeout: 15_000 })
    })
  }

  test('com 768 px de largura ainda usa o hambúrguer', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.goto('/')

    await expect(menu(page).getByRole('button', { name: 'Menu' })).toBeVisible()
    await expect(menu(page).getByRole('link', { name: 'Contato' })).toBeHidden()
  })

  test('não tem rolagem horizontal em 360 px', async ({ page }) => {
    await page.goto('/')
    await expectNoHorizontalScroll(page, 360)
  })
})

test('o /admin não usa o layout do site', async ({ page }) => {
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/admin\/(login|create-first-user)/)

  await expect(page.getByRole('navigation', { name: 'Menu principal' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toHaveCount(0)
})
