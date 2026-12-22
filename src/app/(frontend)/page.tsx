import { PatrocinadoresFaixa } from '@/components/patrocinadores/Patrocinadores'
import { getPatrocinadores } from '@/lib/get-patrocinadores'

// Página inicial provisória: o conteúdo real da Início vem nas próximas
// issues (a #16 monta a home definitiva).

// Lê os patrocinadores no banco a cada acesso: o que for salvo no /admin
// aparece na próxima visita, sem novo deploy.
export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const patrocinadores = await getPatrocinadores()

  return (
    <>
      <section className="mx-auto flex max-w-6xl items-center justify-center px-4 py-24">
        <h1 className="text-center font-display text-4xl font-bold uppercase tracking-wider desktop:text-6xl">
          Atlética Madrasta
        </h1>
      </section>
      <PatrocinadoresFaixa patrocinadores={patrocinadores} />
    </>
  )
}
