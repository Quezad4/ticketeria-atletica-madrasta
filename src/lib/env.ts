export const DEFAULT_PORT = 3000

/**
 * Host do servidor de desenvolvimento: só a própria máquina (issue #19).
 * Precisa ser o mesmo usado em scripts/dev.mjs (--hostname).
 */
export const DEV_HOSTNAME = '127.0.0.1'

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
 * http://127.0.0.1:<PORT>, o mesmo host em que o `npm run dev` escuta. Remove a barra final para evitar "//" nas rotas.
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

  return `http://${DEV_HOSTNAME}:${resolvePort(env.PORT)}`
}
