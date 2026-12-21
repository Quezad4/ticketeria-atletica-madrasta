import type { Metadata } from 'next'

import { DiretoriaContent } from '@/components/diretoria/Diretoria'
import { getDiretoria } from '@/lib/get-diretoria'

// Lê a diretoria no banco a cada acesso: o que for salvo no /admin aparece
// na próxima visita, sem novo deploy.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Diretoria | Atlética Madrasta',
}

export default async function DiretoriaPage() {
  const diretoria = await getDiretoria()
  return <DiretoriaContent diretoria={diretoria} />
}
