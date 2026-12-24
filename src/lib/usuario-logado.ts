import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

/**
 * Usuário logado na requisição atual (cookie de sessão do Payload), ou null.
 * Só para componentes do servidor, rotas e Server Actions.
 */
export async function getUsuarioLogado() {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await headers() })
  return user ?? null
}
