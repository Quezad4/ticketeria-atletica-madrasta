import { MENSAGEM_ENTRADA_INDISPONIVEL, TEXTOS_ENTRAR } from '@/lib/entrar-textos'

import { FormularioDoCodigo } from './FormularioDoCodigo'

// Tela /entrar do comprador (issue #62), no layout do site: o e-mail e, depois
// do envio, o código de 6 dígitos (issue #63). Com a entrada desligada (produção sem o proxy
// confiável), a tela mostra só o aviso, sem o formulário.
export function EntrarComCodigo({ indisponivel = false }: { indisponivel?: boolean }) {
  return (
    <section className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="font-display text-3xl font-bold uppercase tracking-wider desktop:text-5xl">{TEXTOS_ENTRAR.titulo}</h1>
      {indisponivel ? (
        <p role="status" className="mt-8 break-words border-l-4 border-preto bg-cinza-100 px-4 py-3 text-sm">
          {MENSAGEM_ENTRADA_INDISPONIVEL}
        </p>
      ) : (
        <>
          <p className="mt-4 text-cinza-700">{TEXTOS_ENTRAR.intro}</p>
          <FormularioDoCodigo />
          <p className="mt-6 text-sm text-cinza-600">{TEXTOS_ENTRAR.privacidade}</p>
        </>
      )}
    </section>
  )
}
