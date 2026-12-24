'use client'

import { useActionState, useSyncExternalStore } from 'react'

import { pedirCodigo } from '@/app/(frontend)/entrar/acoes'
import { ESTADO_INICIAL_DO_PEDIDO, TEXTOS_ENTRAR } from '@/lib/entrar-textos'

import { comFalhaDoPedidoNaTela } from './enviar-pedido'

const pedir = comFalhaDoPedidoNaTela(pedirCodigo)

// false no HTML do servidor e true depois que o React assume a página.
const nadaMuda = () => () => {}
const useHidratado = () =>
  useSyncExternalStore(
    nadaMuda,
    () => true,
    () => false,
  )

const CAMPO =
  'mt-1 block w-full min-w-0 border border-cinza-400 bg-branco px-3 py-2 text-base text-preto focus:border-preto focus:outline-none focus:ring-2 focus:ring-preto'

/** Formulário do pedido de código (issue #62): só o e-mail. */
export function FormularioDoCodigo() {
  const [estado, enviar, enviando] = useActionState(pedir, ESTADO_INICIAL_DO_PEDIDO)
  const hidratado = useHidratado()
  const idDaMensagem = 'mensagem-do-pedido'

  return (
    <form action={enviar} className="mt-8 space-y-5" aria-describedby={estado.mensagem ? idDaMensagem : undefined}>
      {estado.mensagem ? (
        <p
          id={idDaMensagem}
          role={estado.situacao === 'erro' ? 'alert' : 'status'}
          className="break-words border-l-4 border-preto bg-cinza-100 px-4 py-3 text-sm"
        >
          {estado.mensagem}
        </p>
      ) : null}
      <label className="block text-sm font-semibold">
        {TEXTOS_ENTRAR.rotuloEmail}
        <input
          // Mantém o e-mail digitado depois de cada resposta.
          key={`email-${estado.email}`}
          className={CAMPO}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          maxLength={254}
          defaultValue={estado.email}
          required
        />
      </label>
      <button
        type="submit"
        // Antes de o React assumir a página, o envio não faria nada: o botão
        // só fica ativo quando o formulário já funciona.
        disabled={enviando || !hidratado}
        className="w-full bg-preto px-4 py-3 font-display text-lg font-bold uppercase tracking-wider text-branco hover:bg-cinza-800 disabled:opacity-60"
      >
        {enviando ? TEXTOS_ENTRAR.botaoPedindo : TEXTOS_ENTRAR.botaoPedir}
      </button>
    </form>
  )
}
