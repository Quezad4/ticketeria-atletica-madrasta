import { afterEach, describe, expect, it, vi } from 'vitest'

// Cookie de sessão da coleção users, que autentica a portaria e os admins
// (PR #70). O Payload lê a configuração ao carregar a coleção, então cada
// caso carrega o módulo de novo com o NODE_ENV do ambiente.
async function cookiesComNodeEnv(nodeEnv: string) {
  vi.stubEnv('NODE_ENV', nodeEnv)
  vi.resetModules()
  const { Users } = await import('./Users')
  return Users.auth && typeof Users.auth === 'object' ? Users.auth.cookies : undefined
}

// Carregar a coleção de novo puxa o Payload inteiro; com a suíte toda em
// paralelo, isso passa dos 5 s padrão do Vitest.
describe('cookie de sessão de users', { timeout: 30_000 }, () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('no build de produção sai com Secure e SameSite=Lax', async () => {
    expect(await cookiesComNodeEnv('production')).toEqual({ secure: true, sameSite: 'Lax' })
  })

  it('no next dev (http na própria máquina) sai sem Secure e com SameSite=Lax', async () => {
    expect(await cookiesComNodeEnv('development')).toEqual({ secure: false, sameSite: 'Lax' })
  })
})
