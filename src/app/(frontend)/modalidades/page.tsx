import type { Metadata } from 'next'

import { ModalidadesContent } from '@/components/modalidades/Modalidades'
import { getModalidades } from '@/lib/get-modalidades'

// Lê as modalidades no banco a cada acesso: o que for salvo no /admin
// aparece na próxima visita, sem novo deploy.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Modalidades | Atlética Madrasta',
}

export default async function ModalidadesPage() {
  const modalidades = await getModalidades()
  return <ModalidadesContent modalidades={modalidades} />
}
