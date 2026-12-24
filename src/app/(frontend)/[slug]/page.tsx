import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PaginaContent } from '@/components/paginas/Paginas'
import { getPagina } from '@/lib/get-paginas'

// Páginas de texto do /admin (issue #15), como a /associacao. Rotas próprias
// do site (/diretoria, /contato, /admin...) têm prioridade sobre esta.
// Lê a página no banco a cada acesso: o que for salvo no /admin aparece na
// próxima visita, sem novo deploy.
export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pagina = await getPagina((await params).slug)
  return { title: `${pagina?.titulo ?? 'Página não encontrada'} | Atlética Madrasta` }
}

/** Slug inexistente (ou fora do formato) responde 404. */
export default async function PaginaPage({ params }: Props) {
  const pagina = await getPagina((await params).slug)
  if (!pagina) notFound()
  return <PaginaContent pagina={pagina} />
}
