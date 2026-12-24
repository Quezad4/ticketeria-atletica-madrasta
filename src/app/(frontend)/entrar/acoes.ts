'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import { armazemDoPayload } from '@/lib/armazem-de-codigos'
import {
  type EstadoDoPedido,
  ipDoPedido,
  mensagemDeCodigoEnviado,
  mensagemDeEspera,
  MENSAGEM_EMAIL_INVALIDO,
  MENSAGEM_PEDIDO_FALHOU,
  normalizarEmail,
  pedirCodigoDeEntrada,
} from '@/lib/codigo-de-entrada'
import { enviarEmail } from '@/lib/email'
import { registrarFalhaNoPedido } from '@/lib/registro-da-entrada'

/**
 * Pedido do código de entrada em /entrar (issue #62). A resposta para um
 * e-mail válido é sempre a mesma, já exista um comprador com ele ou não: o
 * pedido nem consulta os compradores (src/lib/codigo-de-entrada.ts).
 */
export async function pedirCodigo(_anterior: EstadoDoPedido, dados: FormData): Promise<EstadoDoPedido> {
  const digitado = dados.get('email')
  const email = typeof digitado === 'string' ? digitado.trim() : ''

  try {
    const ip = ipDoPedido((await headers()).get('x-forwarded-for'))
    const payload = await getPayload({ config })
    const resultado = await pedirCodigoDeEntrada(
      { email, ip },
      { armazem: armazemDoPayload(payload), enviar: (mensagem) => enviarEmail(mensagem) },
    )
    switch (resultado.situacao) {
      case 'enviado':
        return { situacao: 'enviado', mensagem: mensagemDeCodigoEnviado(normalizarEmail(email)), email }
      case 'email-invalido':
        return { situacao: 'erro', mensagem: MENSAGEM_EMAIL_INVALIDO, email }
      case 'aguarde':
        return { situacao: 'erro', mensagem: mensagemDeEspera(resultado.esperaMs), email }
      case 'falhou':
        return { situacao: 'erro', mensagem: MENSAGEM_PEDIDO_FALHOU, email }
    }
  } catch {
    // O erro não vai para o log, só a categoria e a correlação.
    registrarFalhaNoPedido()
    return { situacao: 'erro', mensagem: MENSAGEM_PEDIDO_FALHOU, email }
  }
}
