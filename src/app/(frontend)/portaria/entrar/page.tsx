import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { EntrarNaPortaria } from '@/components/portaria/Portaria'
import { podeEntrarNaPortaria, ROTA_PORTARIA } from '@/lib/portaria'
import { getUsuarioLogado } from '@/lib/usuario-logado'

// Login da portaria (issue #60). Quem já entrou com papel portaria ou admin
// vai direto para a página da portaria.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Entrar na portaria | Atlética Madrasta',
}

export default async function EntrarNaPortariaPage() {
  if (podeEntrarNaPortaria(await getUsuarioLogado())) redirect(ROTA_PORTARIA)
  return <EntrarNaPortaria />
}
