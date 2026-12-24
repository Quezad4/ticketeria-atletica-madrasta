import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { EntrarComCodigo } from '@/components/entrar/EntrarComCodigo'
import { entradaLiberada } from '@/lib/codigo-de-entrada'
import { getCompradorLogado } from '@/lib/comprador-logado'
import { ROTA_MINHA_CONTA } from '@/lib/entrar-textos'
import { registrarEntradaIndisponivel } from '@/lib/registro-da-entrada'

// Entrada do comprador por código enviado por e-mail (issue #62). A variável
// de produção é lida a cada pedido, não no build.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Entrar | Atlética Madrasta',
}

export default async function EntrarPage() {
  // Quem já entrou vai direto para a conta (issue #63).
  if (await getCompradorLogado()) redirect(ROTA_MINHA_CONTA)
  const liberada = entradaLiberada()
  // Sem o proxy confiável em produção, a tela avisa e o log mostra a quem
  // opera o site que falta a configuração (veja entradaLiberada).
  if (!liberada) registrarEntradaIndisponivel()
  return <EntrarComCodigo indisponivel={!liberada} />
}
