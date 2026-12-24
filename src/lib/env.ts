export const DEFAULT_PORT = 3000

/**
 * Host do servidor de desenvolvimento: só a própria máquina (issue #19).
 * Precisa ser o mesmo usado em scripts/dev.mjs (--hostname).
 */
export const DEV_HOSTNAME = '127.0.0.1'

/**
 * Host da URL base dos testes e2e. O nome localhost aponta para a própria
 * máquina, onde o servidor escuta (DEV_HOSTNAME). Não é 127.0.0.1 por causa
 * do cookie de sessão com Secure no build de produção (PR #70): o navegador
 * aceita esse cookie por http em localhost e em 127.0.0.1, mas o cliente HTTP
 * do Playwright (`request`) só o envia por http para localhost.
 */
export const E2E_HOSTNAME = 'localhost'

type Env = Record<string, string | undefined>

/**
 * Lê uma variável obrigatória. Falha cedo, com mensagem clara, em vez de
 * seguir com valor vazio (ex.: PAYLOAD_SECRET vazio deixaria tokens fracos).
 */
export function requireEnv(name: string, env: Env = process.env): string {
  const value = env[name]?.trim()
  if (!value) {
    throw new Error(`Variável de ambiente ${name} não definida. Confira o seu .env (veja .env.example).`)
  }
  return value
}

/** Porta do servidor local. Cada agente usa a sua (DEV 3000, QA 3001...). */
export function resolvePort(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return DEFAULT_PORT

  const trimmed = value.trim()
  const port = Number(trimmed)
  if (!/^\d+$/.test(trimmed) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT inválida: "${value}". Use um número entre 1 e 65535.`)
  }
  return port
}

/**
 * URL base dos testes e2e. Usa E2E_BASE_URL se existir; senão,
 * http://localhost:<PORT>, o servidor local da própria máquina (E2E_HOSTNAME). Remove a barra final para evitar "//" nas rotas.
 */
export function resolveBaseUrl(env: Env = process.env): string {
  const explicit = env.E2E_BASE_URL?.trim()
  if (explicit) {
    let url: URL
    try {
      url = new URL(explicit)
    } catch {
      throw new Error(`E2E_BASE_URL inválida: "${explicit}".`)
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`E2E_BASE_URL precisa usar http ou https: "${explicit}".`)
    }
    return explicit.replace(/\/+$/, '')
  }

  return `http://${E2E_HOSTNAME}:${resolvePort(env.PORT)}`
}

/**
 * Se o cookie de sessão do Payload (payload-token, da coleção users) sai com
 * o atributo Secure, que manda o navegador enviá-lo só por HTTPS. O mesmo
 * cookie autentica a portaria e os admins.
 *
 * Liga sempre no build de produção (`next build` e `next start`, que é o que
 * roda nos ambientes com HTTPS). Fica desligado só no `next dev` e no Vitest,
 * que rodam na própria máquina por http. Os testes e2e contra o build de
 * produção (CI) acessam o site por http://localhost (E2E_HOSTNAME), onde o
 * navegador e o Playwright aceitam e enviam o cookie Secure; assim eles
 * continuam entrando e conferem o atributo.
 */
export function cookieDeSessaoSeguro(env: Env = process.env): boolean {
  return env.NODE_ENV === 'production'
}
