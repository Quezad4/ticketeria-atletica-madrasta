'use client'

import { useActionState, useState } from 'react'

import { pedirCodigo } from '@/app/(frontend)/entrar/acoes'
import { ESTADO_INICIAL_DO_PEDIDO, type EstadoDoPedido, TEXTOS_ENTRAR } from '@/lib/entrar-textos'

import { ConfirmarCodigo } from './ConfirmarCodigo'
import { comFalhaDoPedidoNaTela } from './enviar-pedido'
import { useHidratado } from './use-hidratado'

const pedir = comFalhaDoPedidoNaTela(pedirCodigo)

const CAMPO =
  'mt-1 block w-full min-w-0 border border-cinza-400 bg-branco px-3 py-2 text-base text-preto focus:border-preto focus:outline-none focus:ring-2 focus:ring-preto'

/**
 * Formulário do pedido de código (issue #62): só o e-mail. Com o código
 * enviado, a tela passa para o campo do código (issue #63); o botão de usar
 * outro e-mail volta para cá, com o e-mail no campo.
 */
export function FormularioDoCodigo() {
  const [estado, enviar, enviando] = useActionState(pedir, ESTADO_INICIAL_DO_PEDIDO)
  // Resposta da qual a pessoa voltou para o e-mail. Cada resposta nova é
  // outro objeto, então um novo envio aceito leva de novo ao código.
  const [voltouDe, setVoltouDe] = useState<EstadoDoPedido | null>(null)
  const hidratado = useHidratado()
  const idDaMensagem = 'mensagem-do-pedido'
  const voltou = voltouDe === estado

  if (estado.situacao === 'enviado' && !voltou) {
    return <ConfirmarCodigo email={estado.email} aviso={estado.mensagem} aoTrocarEmail={() => setVoltouDe(estado)} />
  }
  const mensagem = voltou ? null : estado.mensagem

  return (
    <form action={enviar} className="mt-8 space-y-5" aria-describedby={mensagem ? idDaMensagem : undefined}>
      {mensagem ? (
        <p
          id={idDaMensagem}
          role={estado.situacao === 'erro' ? 'alert' : 'status'}
          className="break-words border-l-4 border-preto bg-cinza-100 px-4 py-3 text-sm"
        >
          {mensagem}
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
          // Ao voltar do código, o foco fica no e-mail.
          autoFocus={voltou}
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
