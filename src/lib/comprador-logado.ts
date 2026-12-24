import config from '@payload-config'
import { cookies } from 'next/headers'
import { getPayload } from 'payload'
import { cache } from 'react'

import { armazemDaSessao } from './armazem-da-sessao'
import { compradorDaSessao, NOME_DO_COOKIE_DO_COMPRADOR, tokenTemFormato } from './sessao-do-comprador'

/**
 * Comprador logado na requisição atual (cookie madrasta-comprador), ou null
 * (issue #63). Só para componentes do servidor, rotas e Server Actions. Uma
 * consulta por requisição: o topo do site e a página dividem o resultado.
 * Sem cookie, nem abre o banco.
 */
export const getCompradorLogado = cache(async () => {
  const token = (await cookies()).get(NOME_DO_COOKIE_DO_COMPRADOR)?.value
  if (!tokenTemFormato(token)) return null
  const payload = await getPayload({ config })
  return compradorDaSessao(token, { armazem: armazemDaSessao(payload) })
})
