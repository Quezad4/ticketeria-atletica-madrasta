import { unstable_rethrow } from 'next/navigation'

import {
  type EstadoDaConfirmacao,
  type EstadoDoPedido,
  MENSAGEM_CONFIRMACAO_FALHOU,
  MENSAGEM_PEDIDO_FALHOU,
  MENSAGEM_PEDIDO_SEM_CONEXAO,
} from '@/lib/entrar-textos'

// Envio do pedido de código pelo navegador (issue #62), como no login da
// portaria (src/components/portaria/enviar-login.ts): se o pedido nem chega ao
// servidor, o erro vira mensagem na tela, com o e-mail ainda no campo, em vez
// da página de erro do Next.

type AcaoDoPedido = (anterior: EstadoDoPedido, dados: FormData) => Promise<EstadoDoPedido>

/** Mensagem para um erro no envio: sem conexão quando o navegador está offline ou o fetch falhou. */
export function mensagemDaFalhaNoPedido(erro: unknown, online: boolean, falhou: string = MENSAGEM_PEDIDO_FALHOU): string {
  return !online || erro instanceof TypeError ? MENSAGEM_PEDIDO_SEM_CONEXAO : falhou
}

export function comFalhaDoPedidoNaTela(acao: AcaoDoPedido, online: () => boolean = () => navigator.onLine): AcaoDoPedido {
  return async (anterior, dados) => {
    try {
      return await acao(anterior, dados)
    } catch (erro) {
      unstable_rethrow(erro)
      const email = dados.get('email')
      return {
        situacao: 'erro',
        mensagem: mensagemDaFalhaNoPedido(erro, online()),
        email: typeof email === 'string' ? email.trim() : '',
      }
    }
  }
}

type AcaoDaConfirmacao = (anterior: EstadoDaConfirmacao, dados: FormData) => Promise<EstadoDaConfirmacao>

/**
 * O mesmo para a confirmação do código (issue #63). O redirecionamento para
 * /minha-conta, que o Next lança como erro, segue adiante (unstable_rethrow).
 */
export function comFalhaDaConfirmacaoNaTela(
  acao: AcaoDaConfirmacao,
  online: () => boolean = () => navigator.onLine,
): AcaoDaConfirmacao {
  return async (anterior, dados) => {
    try {
      return await acao(anterior, dados)
    } catch (erro) {
      unstable_rethrow(erro)
      return {
        mensagem: mensagemDaFalhaNoPedido(erro, online(), MENSAGEM_CONFIRMACAO_FALHOU),
        tentativa: anterior.tentativa + 1,
      }
    }
  }
}
