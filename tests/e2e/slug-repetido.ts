import { expect, type Page } from '@playwright/test'

// Slug repetido (issue #53), para os testes de Competições e Páginas.

type ErroDeCampo = { path?: string; message?: string }

/** Mensagens que a API devolveu para um campo, num 400 de validação. */
export function mensagensDoCampo(corpo: unknown, campo: string): string[] {
  const erros = (corpo as { errors?: { data?: { errors?: ErroDeCampo[] } }[] })?.errors ?? []
  return erros.flatMap((erro) => erro.data?.errors ?? []).flatMap((e) => (e.path === campo && e.message ? [e.message] : []))
}

/** O mesmo, numa resposta da GraphQL: o erro de campo vem em `extensions.data`. */
export function mensagensDoCampoGraphql(corpo: unknown, campo: string): string[] {
  const erros = (corpo as { errors?: { extensions?: { data?: { errors?: ErroDeCampo[] } } }[] })?.errors ?? []
  return erros
    .flatMap((erro) => erro.extensions?.data?.errors ?? [])
    .flatMap((e) => (e.path === campo && e.message ? [e.message] : []))
}

/**
 * No painel: abre `url`, preenche os campos (`#field-<nome>`), clica em Save
 * e espera `mensagem`. A página precisa estar logada.
 *
 * Um clique antes de o React assumir a página não faz nada (como no #50), e
 * o React pode apagar o que foi digitado antes disso: repete o preenchimento
 * e o clique até a mensagem aparecer. Como o slug é repetido, nenhum clique
 * salva.
 */
export async function salvarNoPainelEsperando(page: Page, url: string, campos: Record<string, string>, mensagem: string) {
  await page.goto(url)
  await expect(async () => {
    for (const [nome, valor] of Object.entries(campos)) await page.locator(`#field-${nome}`).fill(valor)
    await page.locator('#action-save').click()
    await expect(page.getByText(mensagem).first()).toBeVisible({ timeout: 5_000 })
  }).toPass({ timeout: 30_000 })
}
