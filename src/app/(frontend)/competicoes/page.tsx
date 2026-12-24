import type { Metadata } from 'next'

import { CompeticoesContent } from '@/components/competicoes/Competicoes'
import { getCompeticoes } from '@/lib/get-competicoes'

// Lê as competições no banco a cada acesso: o que for salvo no /admin
// aparece na próxima visita, sem novo deploy.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Competições | Atlética Madrasta',
}

export default async function CompeticoesPage() {
  const competicoes = await getCompeticoes()
  return <CompeticoesContent competicoes={competicoes} />
}
