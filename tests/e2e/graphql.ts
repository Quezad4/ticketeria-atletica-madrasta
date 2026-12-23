import { configToSchema } from '@payloadcms/graphql'
import type { Payload } from 'payload'

let mutacoes: string[] | undefined

/**
 * Nomes das mutações da API GraphQL do site.
 *
 * Monta o schema a partir da config do Payload, com a mesma função que a rota
 * /api/graphql usa no servidor (configToSchema). Substitui a pergunta
 * `{ __schema { ... } }`, porque a introspecção vem desligada em produção e
 * os e2e do CI rodam contra o build de produção (issue #50).
 *
 * As mutações continuam sendo enviadas ao servidor: um nome que o servidor
 * não conhecesse voltaria como erro de validação, não como 403, e o teste falharia.
 */
export function nomesDasMutacoes(payload: Payload): string[] {
  // O schema é montado uma vez por processo: a função registra os tipos na
  // config, e montar de novo repetiria os nomes.
  mutacoes ??= Object.keys(configToSchema(payload.config).schema.getMutationType()?.getFields() ?? {})
  return mutacoes
}
