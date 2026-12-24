import type { Access } from 'payload'

// Regras de acesso reaproveitadas pelas coleções e globais do conteúdo do site.
//
// Papéis dos usuários do painel (issue #59, docs/PRODUTO.md):
// - admin: entra no /admin e gerencia o conteúdo e os usuários;
// - portaria: não entra no /admin e não altera nada; só vai usar a tela de
//   check-in (#60). Para o conteúdo, vale como visitante.
// O comprador (#61 à #63) não fica na coleção users.

/** Papéis possíveis no campo Papel da coleção users. */
export const PAPEIS = ['admin', 'portaria'] as const
export type Papel = (typeof PAPEIS)[number]

/** Slug da coleção dos usuários do painel. */
export const COLECAO_USUARIOS = 'users'

/**
 * Usuário logado da coleção users com papel admin. Qualquer outra coisa
 * (visitante, portaria, papel ausente ou desconhecido, outra coleção de
 * login no futuro) não é admin.
 */
export function ehAdmin(user: unknown): boolean {
  if (!user || typeof user !== 'object') return false
  const { collection, papel } = user as { collection?: unknown; papel?: unknown }
  return collection === COLECAO_USUARIOS && papel === 'admin'
}

/** Qualquer pessoa, logada ou não. Usado para leitura do conteúdo público do site. */
export const anyone: Access = () => true

/** Só usuário com papel admin. Usado para criar, editar e apagar conteúdo. */
export const apenasAdmin: Access = ({ req }) => ehAdmin(req.user)

/**
 * Ninguém, nem o admin, pela REST, pelo GraphQL ou pelo painel. Só o próprio
 * servidor, pela Local API com overrideAccess (issue #62).
 */
export const ninguem: Access = () => false
