// Textos da página "não autorizado" do /admin, que aparece para quem entra
// sem o papel admin, como a portaria (issue #59). O painel segue em inglês;
// só estas duas chaves mudam, e o Payload as usa apenas nessa página
// (@payloadcms/next, views/Unauthorized).

export const MENSAGEM_PAINEL_SO_ADMIN = 'Acesso negado: o painel é só para administradores.'

export const MENSAGEM_PAINEL_SEM_PERMISSAO =
  'O seu usuário não tem permissão para entrar no painel. Se precisar, peça acesso a um admin.'

/** Traduções passadas ao `i18n` da config do Payload. */
export const TRADUCOES_DO_PAINEL = {
  en: {
    error: {
      unauthorizedAdmin: MENSAGEM_PAINEL_SO_ADMIN,
      notAllowedToAccessPage: MENSAGEM_PAINEL_SEM_PERMISSAO,
    },
  },
}
