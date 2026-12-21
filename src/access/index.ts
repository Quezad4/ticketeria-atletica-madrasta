import type { Access } from 'payload'

// Regras de acesso reaproveitadas pelas coleções e globais do conteúdo do site.
//
// Na Fase 1 só existem usuários do /admin (coleção users). Quando a Fase 2
// trouxer os papéis (admin, portaria, comprador), `authenticated` precisa ser
// trocado por uma checagem de papel admin.

/** Qualquer pessoa, logada ou não. Usado para leitura do conteúdo público do site. */
export const anyone: Access = () => true

/** Só quem está logado no /admin. */
export const authenticated: Access = ({ req }) => Boolean(req.user)
