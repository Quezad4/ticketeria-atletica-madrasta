import Image from 'next/image'

import type { Patrocinador } from '@/lib/patrocinadores'

// Proporção usada só se o Payload não tiver gravado as dimensões do logo.
const FALLBACK_LOGO_SIZE = { width: 320, height: 160 }

function Logo({ patrocinador }: { patrocinador: Patrocinador }) {
  const { logo, nome } = patrocinador
  return (
    // O logo já sai do /api/media do Payload; dispensa o otimizador.
    // Altura fixa e largura limitada: logos de formatos diferentes ficam
    // alinhados e nenhum cria rolagem lateral no celular.
    <Image
      src={logo.url}
      alt={nome}
      width={logo.width ?? FALLBACK_LOGO_SIZE.width}
      height={logo.height ?? FALLBACK_LOGO_SIZE.height}
      unoptimized
      className="block h-12 w-auto max-w-40 object-contain desktop:h-16 desktop:max-w-48"
    />
  )
}

/**
 * Faixa de logos dos patrocinadores ativos (issue #14). Sem nenhum para
 * mostrar, não renderiza nada, nem o título.
 */
export function PatrocinadoresFaixa({ patrocinadores }: { patrocinadores: Patrocinador[] }) {
  if (patrocinadores.length === 0) return null

  return (
    <section aria-labelledby="patrocinadores-titulo" className="border-t border-cinza-200 bg-cinza-50">
      <div className="mx-auto max-w-6xl px-4 py-12">
        <h2
          id="patrocinadores-titulo"
          className="text-center font-display text-xl font-bold uppercase tracking-wider desktop:text-2xl"
        >
          Patrocinadores
        </h2>
        <ul className="mt-8 flex flex-wrap items-center justify-center gap-x-10 gap-y-8">
          {patrocinadores.map((patrocinador) => (
            <li key={patrocinador.id} className="min-w-0">
              {patrocinador.link ? (
                <a
                  href={patrocinador.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-preto"
                >
                  <Logo patrocinador={patrocinador} />
                  <span className="sr-only"> (abre em nova aba)</span>
                </a>
              ) : (
                <Logo patrocinador={patrocinador} />
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
