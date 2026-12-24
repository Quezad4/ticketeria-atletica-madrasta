import { unstable_rethrow } from 'next/navigation'

import { type EstadoDoLogin, MENSAGEM_LOGIN_FALHOU, MENSAGEM_SEM_CONEXAO } from '@/lib/portaria-textos'

// Envio do login da portaria pelo navegador (PR #70). A Server Action já
// devolve as recusas e as falhas do servidor como mensagem na tela. O que
// sobra é o pedido nem chegar ao servidor: sem internet, o fetch da Server
// Action falha no navegador e, sem tratamento, o erro trocava a tela inteira
// pela página de erro do Next, em inglês, e o e-mail digitado se perdia. A
// portaria usa essa tela no portão, onde a conexão costuma falhar.

type AcaoDoLogin = (anterior: EstadoDoLogin, dados: FormData) => Promise<EstadoDoLogin>

/** E-mail do formulário, para continuar no campo depois da falha. */
function emailDoFormulario(dados: FormData): string {
  const email = dados.get('email')
  return typeof email === 'string' ? email.trim() : ''
}

/**
 * Mensagem para um erro no envio: sem conexão quando o navegador está
 * offline ou o fetch falhou (TypeError); outra falha é do servidor.
 */
export function mensagemDaFalhaNoEnvio(erro: unknown, online: boolean): string {
  return !online || erro instanceof TypeError ? MENSAGEM_SEM_CONEXAO : MENSAGEM_LOGIN_FALHOU
}

/**
 * Envolve a Server Action do login: um erro no envio vira mensagem na própria
 * tela de login, com o e-mail ainda no campo. O redirecionamento depois do
 * login (e outros controles do Next) segue normalmente.
 */
export function comFalhaNoEnvioNaTela(acao: AcaoDoLogin, online: () => boolean = () => navigator.onLine): AcaoDoLogin {
  return async (anterior, dados) => {
    try {
      return await acao(anterior, dados)
    } catch (erro) {
      unstable_rethrow(erro)
      return { erro: mensagemDaFalhaNoEnvio(erro, online()), email: emailDoFormulario(dados) }
    }
  }
}
