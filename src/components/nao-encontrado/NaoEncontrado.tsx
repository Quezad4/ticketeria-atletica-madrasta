import Link from 'next/link'

// Página "não encontrada" do site (issue #34): em português, dentro do layout
// do site (cabeçalho, menu e rodapé), com um caminho de volta para o Início.

export const NAO_ENCONTRADO = {
  titulo: 'Página não encontrada',
  mensagem: 'O endereço que você abriu não existe ou foi removido.',
  link: 'Voltar para o início',
} as const

export function NaoEncontrado() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="font-display text-3xl font-bold uppercase tracking-wider desktop:text-5xl">
        {NAO_ENCONTRADO.titulo}
      </h1>
      <p className="mt-6 text-cinza-700">{NAO_ENCONTRADO.mensagem}</p>
      <p className="mt-6">
        <Link href="/" className="font-semibold underline underline-offset-4 hover:text-cinza-700">
          {NAO_ENCONTRADO.link}
        </Link>
      </p>
    </section>
  )
}
