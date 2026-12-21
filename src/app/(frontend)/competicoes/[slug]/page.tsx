import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { CompeticaoContent } from '@/components/competicoes/Competicoes'
import { getCompeticao } from '@/lib/get-competicoes'

// Lê a competição no banco a cada acesso: o que for salvo no /admin
// aparece na próxima visita, sem novo deploy.
export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const competicao = await getCompeticao((await params).slug)
  return { title: `${competicao?.nome ?? 'Competição não encontrada'} | Atlética Madrasta` }
}

/** Slug inexistente (ou fora do formato) responde 404. */
export default async function CompeticaoPage({ params }: Props) {
  const competicao = await getCompeticao((await params).slug)
  if (!competicao) notFound()
  return <CompeticaoContent competicao={competicao} />
}
