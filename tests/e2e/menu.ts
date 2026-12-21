import { expect, type Page } from '@playwright/test'

import { MENU_PRONTO_ATTR } from '../../src/lib/navigation'

// Ajudantes de e2e para o menu principal (issue #31).

export const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu principal' })

/**
 * Abre a página e espera o menu ficar pronto (hidratado). Sem isso, com os
 * e2e em paralelo e o servidor ocupado, um clique ou toque pode chegar antes
 * do React assumir a página e se perder (o botão ainda não tem o handler).
 * Use antes de clicar, tocar ou usar o teclado nos botões do menu.
 */
export async function gotoComMenuPronto(page: Page, path = '/') {
  await page.goto(path)
  await expect(menu(page)).toHaveAttribute(MENU_PRONTO_ATTR, '')
}
