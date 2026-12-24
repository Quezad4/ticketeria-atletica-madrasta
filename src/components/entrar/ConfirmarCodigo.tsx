'use client'

import { useActionState } from 'react'

import { confirmarCodigo } from '@/app/(frontend)/entrar/acoes'
import { ESTADO_INICIAL_DA_CONFIRMACAO, TEXTOS_ENTRAR } from '@/lib/entrar-textos'

import { comFalhaDaConfirmacaoNaTela } from './enviar-pedido'
import { useHidratado } from './use-hidratado'

const confirmar = comFalhaDaConfirmacaoNaTela(confirmarCodigo)

export const ID_DO_AVISO_DO_CODIGO = 'mensagem-do-codigo'

const CAMPO_DO_CODIGO =
  'mt-1 block w-full min-w-0 border border-cinza-400 bg-branco px-3 py-2 text-center font-display text-3xl tracking-[0.5em] text-preto focus:border-preto focus:outline-none focus:ring-2 focus:ring-preto'

/**
 * Segunda etapa de /entrar (issue #63): o código de 6 dígitos. No celular, o
 * campo abre o teclado numérico e aceita o código sugerido pelo aparelho a
 * partir do e-mail ou SMS (autocomplete one-time-code). Com o código certo, a
 * ação grava a sessão e leva para /minha-conta.
 */
export function ConfirmarCodigo({
  email,
  aviso,
  aoTrocarEmail,
}: {
  email: string
  aviso: string | null
  aoTrocarEmail: () => void
}) {
  const [estado, enviar, confirmando] = useActionState(confirmar, ESTADO_INICIAL_DA_CONFIRMACAO)
  const hidratado = useHidratado()

  return (
    <div className="mt-8 space-y-5">
      {aviso ? (
        <p id="mensagem-do-pedido" role="status" className="break-words border-l-4 border-preto bg-cinza-100 px-4 py-3 text-sm">
          {aviso}
        </p>
      ) : null}
      <form action={enviar} className="space-y-5" aria-describedby={estado.mensagem ? ID_DO_AVISO_DO_CODIGO : undefined}>
        {estado.mensagem ? (
          // A chave muda a cada resposta: o leitor de tela anuncia de novo
          // mesmo quando a mensagem se repete.
          <p
            key={`aviso-${estado.tentativa}`}
            id={ID_DO_AVISO_DO_CODIGO}
            role="alert"
            className="break-words border-l-4 border-preto bg-cinza-100 px-4 py-3 text-sm"
          >
            {estado.mensagem}
          </p>
        ) : null}
        <input type="hidden" name="email" value={email} />
        <label className="block text-sm font-semibold">
          {TEXTOS_ENTRAR.rotuloCodigo}
          <input
            // Campo limpo depois de cada recusa, pronto para o próximo código.
            key={`codigo-${estado.tentativa}`}
            className={CAMPO_DO_CODIGO}
            type="text"
            name="codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\s*(\d\s*){6}"
            maxLength={11}
            autoFocus
            required
          />
        </label>
        <button
          type="submit"
          disabled={confirmando || !hidratado}
          className="w-full bg-preto px-4 py-3 font-display text-lg font-bold uppercase tracking-wider text-branco hover:bg-cinza-800 disabled:opacity-60"
        >
          {confirmando ? TEXTOS_ENTRAR.botaoConfirmando : TEXTOS_ENTRAR.botaoConfirmar}
        </button>
      </form>
      <button
        type="button"
        onClick={aoTrocarEmail}
        disabled={confirmando}
        className="w-full px-4 py-2 text-sm font-semibold underline underline-offset-4 hover:text-cinza-700 disabled:opacity-60"
      >
        {TEXTOS_ENTRAR.botaoOutroEmail}
      </button>
    </div>
  )
}
