import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { MinhaConta } from '@/components/minha-conta/MinhaConta'
import { getCompradorLogado } from '@/lib/comprador-logado'
import { PARAMETRO_SAIR_FALHOU, ROTA_ENTRAR } from '@/lib/entrar-textos'

// Conta do comprador (issue #63). Sem sessão válida, vai para /entrar. Confere
// a sessão a cada acesso. Os ingressos chegam na Fase 4.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Minha conta | Atlética Madrasta',
  // Página pessoal: fora dos buscadores.
  robots: { index: false, follow: false },
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function MinhaContaPage({ searchParams }: Props) {
  const comprador = await getCompradorLogado()
  if (!comprador) redirect(ROTA_ENTRAR)
  // O Sair volta com ?sair=falhou quando não conseguiu apagar a sessão no banco.
  const falhaAoSair = (await searchParams)[PARAMETRO_SAIR_FALHOU.nome] === PARAMETRO_SAIR_FALHOU.valor
  return <MinhaConta email={comprador.email} falhaAoSair={falhaAoSair} />
}
