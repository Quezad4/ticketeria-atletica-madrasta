import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { PaginaDaPortaria } from '@/components/portaria/Portaria'
import { podeEntrarNaPortaria, ROTA_PORTARIA_ENTRAR } from '@/lib/portaria'
import { getUsuarioLogado } from '@/lib/usuario-logado'

// Página da portaria (issue #60). Só para usuário da coleção users com papel
// portaria ou admin; os demais (sem sessão, comprador, outro papel) vão para
// o login. Por enquanto só mostra o aviso da Fase 5 (check-in) e o Sair.
// Confere a sessão a cada acesso.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Portaria | Atlética Madrasta',
}

export default async function PortariaPage() {
  const user = await getUsuarioLogado()
  if (!user || !podeEntrarNaPortaria(user)) redirect(ROTA_PORTARIA_ENTRAR)
  return <PaginaDaPortaria email={user.email} />
}
