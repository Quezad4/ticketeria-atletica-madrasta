import { PaginaInicialContent } from '@/components/pagina-inicial/PaginaInicial'
import { PatrocinadoresFaixa } from '@/components/patrocinadores/Patrocinadores'
import { getCompeticoes } from '@/lib/get-competicoes'
import { getPaginaInicial } from '@/lib/get-pagina-inicial'
import { getPatrocinadores } from '@/lib/get-patrocinadores'

// Página inicial (issue #16): destaque e "Quem somos" do global "Página
// inicial", chamadas para Diretoria, Modalidades e Competições, cards das
// competições e a faixa de patrocinadores.

// Lê o banco a cada acesso: o que for salvo no /admin aparece na próxima
// visita, sem novo deploy.
export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const [paginaInicial, competicoes, patrocinadores] = await Promise.all([
    getPaginaInicial(),
    getCompeticoes(),
    getPatrocinadores(),
  ])

  return (
    <>
      <PaginaInicialContent paginaInicial={paginaInicial} competicoes={competicoes} />
      <PatrocinadoresFaixa patrocinadores={patrocinadores} />
    </>
  )
}
