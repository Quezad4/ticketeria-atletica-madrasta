import type { CollectionConfig, SanitizedConfig } from 'payload'

import { apenasAdmin } from './index'

// Travas de edição do painel (revisão de segurança do PR #64, issue #59).
//
// O Payload cria sozinho a coleção interna payload-locked-documents, que
// guarda quem está editando cada documento. A regra padrão dela
// (defaultAdminPanelUserAccess) só confere se a conta é da coleção do painel
// (users), então a portaria podia ler, criar, editar e apagar travas,
// inclusive as de um admin. Aqui as quatro operações ficam só para admin.
//
// A coleção não existe na config que escrevemos: o Payload a acrescenta ao
// montar a config (buildConfig). Por isso a regra é aplicada na config já
// montada, sem mexer no código do Payload. O próprio painel lê, assume e
// solta travas pela API com o usuário logado, que é admin.

/** Slug da coleção interna de travas de edição do Payload. */
export const COLECAO_TRAVAS = 'payload-locked-documents'

/** Regras da coleção de travas: tudo só para admin. */
export const ACESSO_DAS_TRAVAS = {
  create: apenasAdmin,
  read: apenasAdmin,
  update: apenasAdmin,
  delete: apenasAdmin,
} satisfies CollectionConfig['access']

/**
 * Troca as regras da coleção de travas na config montada pelo Payload.
 *
 * Se a coleção não estiver lá (outro slug numa versão nova do Payload, por
 * exemplo), falha ao subir em vez de deixar as travas com a regra padrão.
 */
export function restringirTravasAAdmin(config: SanitizedConfig): SanitizedConfig {
  const travas = config.collections.find((collection) => collection.slug === COLECAO_TRAVAS)
  if (!travas) {
    throw new Error(`A coleção ${COLECAO_TRAVAS} não está na config do Payload; revise src/access/travas.ts.`)
  }
  travas.access = { ...travas.access, ...ACESSO_DAS_TRAVAS }
  return config
}
