import Image from 'next/image'
import Link from 'next/link'

import type { SiteLogo } from '@/lib/site-settings'

import { MainNav } from './MainNav'

export const BRAND_NAME = 'Atlética Madrasta'

// Proporção usada só se o Payload não tiver gravado as dimensões da imagem.
const FALLBACK_LOGO_SIZE = { width: 160, height: 40 }

// Marca do topo: o logo das Configurações do site ou, sem logo, o nome em texto.
export function Brand({ logo }: { logo: SiteLogo | null }) {
  if (logo) {
    return (
      <Link href="/" className="block shrink-0">
        {/* O arquivo já sai do /api/media do Payload; o logo é pequeno e dispensa o otimizador. */}
        <Image
          src={logo.url}
          alt={logo.alt}
          width={logo.width ?? FALLBACK_LOGO_SIZE.width}
          height={logo.height ?? FALLBACK_LOGO_SIZE.height}
          unoptimized
          preload
          className="block h-10 w-auto max-w-48 object-contain"
        />
      </Link>
    )
  }

  return (
    <Link href="/" className="shrink-0 whitespace-nowrap font-display text-xl font-bold uppercase tracking-wider lg:text-2xl">
      {BRAND_NAME}
    </Link>
  )
}

export function SiteHeader({ logo }: { logo: SiteLogo | null }) {
  return (
    <header className="bg-preto text-branco">
      <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Brand logo={logo} />
        <MainNav />
      </div>
    </header>
  )
}
