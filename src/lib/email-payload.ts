import type { PayloadEmailAdapter, SendEmailOptions } from 'payload'

import { enviarEmail, type OpcoesDeEnvio, REMETENTE_LOCAL_PADRAO, separarRemetente } from './email'

// Adaptador de e-mail do Payload (issue #61). Faz os e-mails do próprio
// Payload (ex.: "esqueci minha senha" do painel) passarem pelo ponto único
// de envio, src/lib/email.ts. Sem ele, o Payload usaria o adaptador de
// console, que escreve o destinatário no log.

type Destinatario = string | { address: string; name?: string }

/** Junta os destinatários do formato do Payload (texto, objeto ou lista) em um texto. */
export function destinatariosEmTexto(to: SendEmailOptions['to']): string {
  if (!to) return ''
  const lista = (Array.isArray(to) ? to : [to]) as Destinatario[]
  return lista
    .map((item) => (typeof item === 'string' ? item : item.address))
    .filter(Boolean)
    .join(', ')
}

function comoTexto(valor: unknown): string | undefined {
  return typeof valor === 'string' ? valor : undefined
}

/**
 * O remetente é sempre o da configuração (EMAIL_REMETENTE), lido no envio.
 * O `from` que o Payload monta com defaultFromName/defaultFromAddress é
 * ignorado; esses dois campos só existem porque o Payload os exige.
 *
 * Falhas não sobem para o Payload: o enviarEmail já as registra no log (sem
 * dados do e-mail), e o "esqueci minha senha" é público. Se o erro subisse,
 * a rota responderia erro só para e-mails cadastrados (o Payload só envia
 * quando o usuário existe) e revelaria quem tem conta.
 */
export function adaptadorDeEmailDoPayload(opcoes: OpcoesDeEnvio = {}): PayloadEmailAdapter {
  return () => {
    // Não valida nada aqui: o Payload chama esta função ao iniciar, e a
    // falta de configuração não pode derrubar o site, só o envio.
    const { nome, endereco } = separarRemetente((opcoes.env ?? process.env).EMAIL_REMETENTE?.trim() || REMETENTE_LOCAL_PADRAO)

    return {
      name: 'madrasta',
      defaultFromName: nome,
      defaultFromAddress: endereco,
      sendEmail: async (message) => {
        try {
          return await enviarEmail(
            {
              para: destinatariosEmTexto(message.to),
              assunto: comoTexto(message.subject) ?? '',
              texto: comoTexto(message.text),
              html: comoTexto(message.html),
            },
            opcoes,
          )
        } catch {
          return undefined
        }
      },
    }
  }
}
