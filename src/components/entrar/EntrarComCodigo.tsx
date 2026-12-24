import { TEXTOS_ENTRAR } from '@/lib/entrar-textos'

import { FormularioDoCodigo } from './FormularioDoCodigo'

// Tela /entrar do comprador (issue #62), no layout do site. A confirmação do
// código chega na #63.
export function EntrarComCodigo() {
  return (
    <section className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="font-display text-3xl font-bold uppercase tracking-wider desktop:text-5xl">{TEXTOS_ENTRAR.titulo}</h1>
      <p className="mt-4 text-cinza-700">{TEXTOS_ENTRAR.intro}</p>
      <FormularioDoCodigo />
      <p className="mt-6 text-sm text-cinza-600">{TEXTOS_ENTRAR.privacidade}</p>
    </section>
  )
}
