import Image from 'next/image'

import type { DiretoriaView, Membro } from '@/lib/diretoria'

// Proporção usada só se o Payload não tiver gravado as dimensões da foto.
const FALLBACK_FOTO_SIZE = 400

export const DIRETORIA_VAZIA_MSG = 'A diretoria ainda não foi cadastrada. Volte em breve!'

// Imagem padrão de quem não tem foto: silhueta em cinza, só decorativa (o
// nome está logo abaixo).
function FotoPadrao() {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      data-foto-padrao=""
      className="block aspect-square w-full bg-cinza-200 fill-current text-cinza-400"
    >
      <circle cx="32" cy="24" r="12" />
      <path d="M10 60c0-13 10-22 22-22s22 9 22 22z" />
    </svg>
  )
}

export function MembroCard({ membro }: { membro: Membro }) {
  return (
    <li className="min-w-0">
      <figure>
        {membro.foto ? (
          // A foto já sai do /api/media do Payload; dispensa o otimizador.
          <Image
            src={membro.foto.url}
            alt={membro.foto.alt}
            width={membro.foto.width ?? FALLBACK_FOTO_SIZE}
            height={membro.foto.height ?? FALLBACK_FOTO_SIZE}
            unoptimized
            className="block aspect-square w-full bg-cinza-200 object-cover"
          />
        ) : (
          <FotoPadrao />
        )}
        {/* wrap-anywhere: nome ou cargo muito longo quebra a linha em vez de criar rolagem lateral. */}
        <figcaption className="mt-2 wrap-anywhere">
          <span className="block font-semibold">{membro.nome}</span>
          {membro.cargo && <span className="block text-sm text-cinza-600">{membro.cargo}</span>}
        </figcaption>
      </figure>
    </li>
  )
}

/** Conteúdo da /diretoria: a gestão por setor ou, sem membros, um aviso. */
export function DiretoriaContent({ diretoria }: { diretoria: DiretoriaView | null }) {
  if (!diretoria) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="font-display text-3xl font-bold uppercase tracking-wider desktop:text-5xl">Diretoria</h1>
        <p className="mt-6 text-cinza-700">{DIRETORIA_VAZIA_MSG}</p>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="font-display text-3xl font-bold uppercase tracking-wider desktop:text-5xl">
        Diretoria {diretoria.ano}
      </h1>
      {diretoria.setores.map((grupo) => (
        <section key={grupo.setor} aria-labelledby={`setor-${grupo.setor}`} className="mt-10">
          <h2
            id={`setor-${grupo.setor}`}
            className="border-b border-cinza-300 pb-2 font-display text-xl font-bold uppercase tracking-wider desktop:text-2xl"
          >
            {grupo.titulo}
          </h2>
          <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 desktop:grid-cols-4">
            {grupo.membros.map((membro) => (
              <MembroCard key={membro.id} membro={membro} />
            ))}
          </ul>
        </section>
      ))}
    </section>
  )
}
