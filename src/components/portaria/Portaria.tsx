import { ROTA_PORTARIA_SAIR, TEXTOS_PORTARIA } from '@/lib/portaria-textos'

import { FormularioDeEntrada } from './FormularioDeEntrada'
import { RecarregarAoVoltar } from './RecarregarAoVoltar'

// Telas da portaria (issue #60), no layout do site.

const SECAO = 'mx-auto w-full max-w-md px-4 py-12'
const TITULO = 'font-display text-3xl font-bold uppercase tracking-wider desktop:text-5xl'

/** Tela de login da portaria. */
export function EntrarNaPortaria() {
  return (
    <section className={SECAO}>
      <h1 className={TITULO}>{TEXTOS_PORTARIA.tituloEntrar}</h1>
      <p className="mt-4 text-cinza-700">{TEXTOS_PORTARIA.introEntrar}</p>
      <FormularioDeEntrada />
      <p className="mt-6 text-sm text-cinza-600">{TEXTOS_PORTARIA.ajudaSenha}</p>
    </section>
  )
}

/**
 * Página da portaria depois do login. A coleção users não tem campo de nome,
 * então mostra o e-mail de quem entrou. O check-in chega na Fase 5.
 */
export function PaginaDaPortaria({ email }: { email: string }) {
  return (
    <section className={SECAO}>
      <RecarregarAoVoltar />
      <h1 className={TITULO}>{TEXTOS_PORTARIA.titulo}</h1>
      <p className="mt-4 break-words text-cinza-700">
        {TEXTOS_PORTARIA.logadoComo} <strong className="text-preto">{email}</strong>
      </p>
      <p className="mt-8 border border-cinza-300 bg-cinza-50 px-4 py-6 text-center font-display text-xl font-bold uppercase tracking-wider">
        {TEXTOS_PORTARIA.checkinEmBreve}
      </p>
      {/* Formulário comum (sem JavaScript): a resposta do Sair carrega a página inteira. */}
      <form method="post" action={ROTA_PORTARIA_SAIR} className="mt-8">
        <button
          type="submit"
          className="w-full border-2 border-preto px-4 py-3 font-display text-lg font-bold uppercase tracking-wider hover:bg-preto hover:text-branco"
        >
          {TEXTOS_PORTARIA.botaoSair}
        </button>
      </form>
    </section>
  )
}
