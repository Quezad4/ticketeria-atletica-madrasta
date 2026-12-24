import type { Metadata } from 'next'

import { EntrarComCodigo } from '@/components/entrar/EntrarComCodigo'

// Entrada do comprador por código enviado por e-mail (issue #62).
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Entrar | Atlética Madrasta',
}

export default function EntrarPage() {
  return <EntrarComCodigo />
}
