'use server'

import config from '@payload-config'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { armazemDaSessao } from '@/lib/armazem-da-sessao'
import { armazemDoPayload } from '@/lib/armazem-de-codigos'
import {
  entradaLiberada,
  type EstadoDoPedido,
  ipDoPedido,
  mensagemDeCodigoEnviado,
  mensagemDeEspera,
  MENSAGEM_EMAIL_INVALIDO,
  MENSAGEM_ENTRADA_INDISPONIVEL,
  MENSAGEM_PEDIDO_FALHOU,
  normalizarEmail,
  pedirCodigoDeEntrada,
} from '@/lib/codigo-de-entrada'
import { enviarEmail } from '@/lib/email'
import {
  type EstadoDaConfirmacao,
  MENSAGEM_CODIGO_INCOMPLETO,
  MENSAGEM_CODIGO_RECUSADO,
  MENSAGEM_CONFIRMACAO_FALHOU,
  ROTA_MINHA_CONTA,
} from '@/lib/entrar-textos'
import {
  registrarEntradaIndisponivel,
  registrarFalhaNaConfirmacao,
  registrarFalhaNoPedido,
} from '@/lib/registro-da-entrada'
import {
  confirmarCodigoDeEntrada,
  NOME_DO_COOKIE_DO_COMPRADOR,
  opcoesDoCookieDoComprador,
  type ResultadoDaConfirmacao,
} from '@/lib/sessao-do-comprador'

/**
 * Pedido do código de entrada em /entrar (issue #62). A resposta para um
 * e-mail válido é sempre a mesma, já exista um comprador com ele ou não: o
 * pedido nem consulta os compradores (src/lib/codigo-de-entrada.ts).
 */
export async function pedirCodigo(_anterior: EstadoDoPedido, dados: FormData): Promise<EstadoDoPedido> {
  const digitado = dados.get('email')
  const email = typeof digitado === 'string' ? digitado.trim() : ''

  // Em produção sem o proxy confiável configurado, o pedido para aqui: nem lê
  // o IP, nem abre o banco, nem envia e-mail.
  if (!entradaLiberada()) {
    registrarEntradaIndisponivel()
    return { situacao: 'erro', mensagem: MENSAGEM_ENTRADA_INDISPONIVEL, email }
  }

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

/**
 * Confirmação do código de 6 dígitos em /entrar (issue #63). Com o código
 * certo, grava o cookie da sessão e leva para /minha-conta. Qualquer código
 * que não serve dá a mesma mensagem (src/lib/sessao-do-comprador.ts).
 */
export async function confirmarCodigo(anterior: EstadoDaConfirmacao, dados: FormData): Promise<EstadoDaConfirmacao> {
  const tentativa = anterior.tentativa + 1

  if (!entradaLiberada()) {
    registrarEntradaIndisponivel()
    return { mensagem: MENSAGEM_ENTRADA_INDISPONIVEL, tentativa }
  }

  let resultado: ResultadoDaConfirmacao
  try {
    const payload = await getPayload({ config })
    resultado = await confirmarCodigoDeEntrada(
      { email: dados.get('email'), codigo: dados.get('codigo') },
      { armazem: armazemDaSessao(payload) },
    )
  } catch {
    // O erro não vai para o log, só a categoria e a correlação.
    registrarFalhaNaConfirmacao()
    return { mensagem: MENSAGEM_CONFIRMACAO_FALHOU, tentativa }
  }

  if (resultado.situacao === 'incompleto') return { mensagem: MENSAGEM_CODIGO_INCOMPLETO, tentativa }
  if (resultado.situacao === 'recusado') return { mensagem: MENSAGEM_CODIGO_RECUSADO, tentativa }

  ;(await cookies()).set(NOME_DO_COOKIE_DO_COMPRADOR, resultado.token, opcoesDoCookieDoComprador(resultado.expiraEm))
  redirect(ROTA_MINHA_CONTA)
}
