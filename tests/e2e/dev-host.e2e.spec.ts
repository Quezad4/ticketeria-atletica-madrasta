import { connect } from 'node:net'
import { networkInterfaces } from 'node:os'

import { expect, test } from '@playwright/test'

import { DEV_HOSTNAME, E2E_HOSTNAME } from '../../src/lib/env'

// O `npm run dev` escuta só na própria máquina (issue #19). Estes testes
// valem para o servidor local; com E2E_BASE_URL apontando para outro host,
// não há o que conferir aqui. A URL base padrão usa localhost (E2E_HOSTNAME),
// que é o mesmo servidor local.

function baseUrl(): URL {
  const value = test.info().project.use.baseURL
  if (!value) throw new Error('baseURL não definida no playwright.config.ts')
  return new URL(value)
}

/** Endereços IPv4 desta máquina fora do loopback (rede local, Wi-Fi, Docker...). */
function externalIPv4Addresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((info) => info !== undefined && info.family === 'IPv4' && !info.internal)
    .map((info) => info!.address)
}

/** Tenta abrir uma conexão TCP. true = alguém aceitou a conexão. */
function canConnect(host: string, port: number, timeoutMs = 2_000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port })
    const finish = (connected: boolean) => {
      socket.destroy()
      resolve(connected)
    }
    socket.setTimeout(timeoutMs, () => finish(false))
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
  })
}

test.describe('servidor de desenvolvimento só na própria máquina', () => {
  test.beforeEach(() => {
    const host = baseUrl().hostname
    test.skip(host !== DEV_HOSTNAME && host !== E2E_HOSTNAME, 'E2E_BASE_URL aponta para outro host')
  })

  test('abre pelo endereço localhost, site e /admin', async ({ page }) => {
    const local = baseUrl()
    local.hostname = 'localhost'

    const home = await page.goto(new URL('/', local).href)
    expect(home?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Atlética Madrasta')

    await page.goto(new URL('/admin', local).href)
    await expect(page).toHaveURL(/\/admin\/(login|create-first-user)/)
    await expect(page.locator('input[name="email"]')).toBeVisible()
  })

  test('não aceita conexões pelos endereços de rede da máquina', async () => {
    const port = Number(baseUrl().port)
    // Garante que o servidor está no ar, para a recusa abaixo ter sentido.
    expect(await canConnect(DEV_HOSTNAME, port)).toBe(true)

    const addresses = externalIPv4Addresses()
    test.skip(addresses.length === 0, 'esta máquina não tem endereço de rede além do loopback')

    for (const address of addresses) {
      expect(await canConnect(address, port), `porta ${port} aberta em ${address}`).toBe(false)
    }
  })
})
