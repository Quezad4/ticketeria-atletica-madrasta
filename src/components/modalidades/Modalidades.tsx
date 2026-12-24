import Image from 'next/image'

import type { Modalidade } from '@/lib/modalidades'

// Proporção usada só se o Payload não tiver gravado as dimensões da imagem.
const FALLBACK_SIZE = { width: 800, height: 600 }

export const MODALIDADES_VAZIA_MSG = 'Nenhuma modalidade cadastrada ainda. Volte em breve!'

// Imagem padrão de modalidade sem imagem: uma bola em cinza, só decorativa
// (o nome está logo abaixo).
function ImagemPadrao() {
  return (
    <svg
      viewBox="0 0 80 60"
      aria-hidden="true"
      data-imagem-padrao=""
      className="block aspect-[4/3] w-full bg-cinza-200 text-cinza-400"
    >
      <g fill="none" stroke="currentColor" strokeWidth="2.5">
        <circle cx="40" cy="30" r="16" />
        <path d="M24 30h32M40 14v32M29 18c5 7 5 17 0 24M51 18c-5 7-5 17 0 24" />
      </g>
    </svg>
  )
}

export function ModalidadeCard({ modalidade }: { modalidade: Modalidade }) {
  return (
    <li className="min-w-0 border border-cinza-200">
      <article>
        {modalidade.imagem ? (
          // A imagem já sai do /api/media do Payload; dispensa o otimizador.
          <Image
            src={modalidade.imagem.url}
            alt={modalidade.imagem.alt}
            width={modalidade.imagem.width ?? FALLBACK_SIZE.width}
            height={modalidade.imagem.height ?? FALLBACK_SIZE.height}
            unoptimized
            className="block aspect-[4/3] w-full bg-cinza-200 object-cover"
          />
        ) : (
          <ImagemPadrao />
        )}
        {/* wrap-anywhere: palavra muito longa quebra a linha em vez de criar rolagem lateral. */}
        <div className="p-4 wrap-anywhere">
          <h2 className="font-display text-xl font-bold uppercase tracking-wider">{modalidade.nome}</h2>
          {modalidade.descricao && (
            <p className="mt-2 whitespace-pre-line text-cinza-700">{modalidade.descricao}</p>
          )}
        </div>
      </article>
    </li>
  )
}

/** Conteúdo da /modalidades: os cards ou, sem modalidades, um aviso. */
export function ModalidadesContent({ modalidades }: { modalidades: Modalidade[] }) {
  return (
    <section className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="font-display text-3xl font-bold uppercase tracking-wider desktop:text-5xl">Modalidades</h1>
      {modalidades.length === 0 ? (
        <p className="mt-6 text-cinza-700">{MODALIDADES_VAZIA_MSG}</p>
      ) : (
        <ul className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 desktop:grid-cols-3">
          {modalidades.map((modalidade) => (
            <ModalidadeCard key={modalidade.id} modalidade={modalidade} />
          ))}
        </ul>
      )}
    </section>
  )
}
