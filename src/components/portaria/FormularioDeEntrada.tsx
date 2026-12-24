'use client'

import { useActionState } from 'react'

import { entrarNaPortaria } from '@/app/(frontend)/portaria/entrar/acoes'
import { ESTADO_INICIAL_DO_LOGIN, TEXTOS_PORTARIA } from '@/lib/portaria-textos'

import { comFalhaNoEnvioNaTela } from './enviar-login'

// Sem internet, o erro vira mensagem nesta tela, e não a página de erro do Next.
const entrar = comFalhaNoEnvioNaTela(entrarNaPortaria)

const CAMPO =
  'mt-1 block w-full min-w-0 border border-cinza-400 bg-branco px-3 py-2 text-base text-preto focus:border-preto focus:outline-none focus:ring-2 focus:ring-preto'

/**
 * Formulário de login da portaria (issue #60). O erro vem da Server Action ou,
 * se o pedido nem chegar ao servidor, do envio (enviar-login.ts).
 */
export function FormularioDeEntrada() {
  const [estado, enviar, enviando] = useActionState(entrar, ESTADO_INICIAL_DO_LOGIN)

  return (
    <form action={enviar} className="mt-8 space-y-5" aria-describedby={estado.erro ? 'erro-login' : undefined}>
      {estado.erro ? (
        <p id="erro-login" role="alert" className="border-l-4 border-preto bg-cinza-100 px-4 py-3 text-sm">
          {estado.erro}
        </p>
      ) : null}
      <label className="block text-sm font-semibold">
        {TEXTOS_PORTARIA.rotuloEmail}
        <input
          // Mantém o e-mail digitado depois de uma recusa; a senha volta vazia.
          key={`email-${estado.email}`}
          className={CAMPO}
          type="email"
          name="email"
          autoComplete="username"
          inputMode="email"
          defaultValue={estado.email}
          required
        />
      </label>
      <label className="block text-sm font-semibold">
        {TEXTOS_PORTARIA.rotuloSenha}
        <input className={CAMPO} type="password" name="password" autoComplete="current-password" required />
      </label>
      <button
        type="submit"
        disabled={enviando}
        className="w-full bg-preto px-4 py-3 font-display text-lg font-bold uppercase tracking-wider text-branco hover:bg-cinza-800 disabled:opacity-60"
      >
        {enviando ? TEXTOS_PORTARIA.botaoEntrando : TEXTOS_PORTARIA.botaoEntrar}
      </button>
    </form>
  )
}
