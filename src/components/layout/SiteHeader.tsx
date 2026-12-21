import Link from 'next/link'

import { MainNav } from './MainNav'

// A marca é texto provisório: a imagem do logo entra pelo admin na issue #10.
export function SiteHeader() {
  return (
    <header className="bg-preto text-branco">
      <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="shrink-0 whitespace-nowrap font-display text-xl font-bold uppercase tracking-wider lg:text-2xl">
          Atlética Madrasta
        </Link>
        <MainNav />
      </div>
    </header>
  )
}
