import { unstable_rethrow } from 'next/navigation'

import { type EstadoDoPedido, MENSAGEM_PEDIDO_FALHOU, MENSAGEM_PEDIDO_SEM_CONEXAO } from '@/lib/entrar-textos'

// Envio do pedido de código pelo navegador (issue #62), como no login da
// portaria (src/components/portaria/enviar-login.ts): se o pedido nem chega ao
// servidor, o erro vira mensagem na tela, com o e-mail ainda no campo, em vez
// da página de erro do Next.

type AcaoDoPedido = (anterior: EstadoDoPedido, dados: FormData) => Promise<EstadoDoPedido>

/** Mensagem para um erro no envio: sem conexão quando o navegador está offline ou o fetch falhou. */
export function mensagemDaFalhaNoPedido(erro: unknown, online: boolean): string {
  return !online || erro instanceof TypeError ? MENSAGEM_PEDIDO_SEM_CONEXAO : MENSAGEM_PEDIDO_FALHOU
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
