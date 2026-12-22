import Image from 'next/image'

import { TextoRicoSeguro } from '@/components/texto-rico/TextoRico'
import type { Pagina } from '@/lib/paginas'
import type { SiteSettings } from '@/lib/site-settings'

// Proporção usada só se o Payload não tiver gravado as dimensões da imagem.
const FALLBACK_SIZE = { width: 1200, height: 675 }

export const CONTATO_VAZIO_MSG = 'Os canais de contato ainda não foram cadastrados. Volte em breve!'

const tituloClasses = 'font-display text-3xl font-bold uppercase tracking-wider desktop:text-5xl'
const subtituloClasses = 'font-display text-2xl font-bold uppercase tracking-wider'
const linkClasses = 'underline underline-offset-4 hover:text-cinza-700'

/** Página /<slug>: título, imagem de destaque e conteúdo; o que estiver vazio não aparece. */
export function PaginaContent({ pagina }: { pagina: Pagina }) {
  return (
    // wrap-anywhere: palavra muito longa quebra a linha em vez de criar rolagem lateral.
    <article className="mx-auto max-w-4xl px-4 py-12 wrap-anywhere">
      <h1 className={tituloClasses}>{pagina.titulo}</h1>
      {pagina.imagem && (
        // A imagem já sai do /api/media do Payload; dispensa o otimizador.
        <Image
          src={pagina.imagem.url}
          alt={pagina.imagem.alt}
          width={pagina.imagem.width ?? FALLBACK_SIZE.width}
          height={pagina.imagem.height ?? FALLBACK_SIZE.height}
          unoptimized
          className="mt-8 block h-auto w-full bg-cinza-200"
        />
      )}
      {pagina.conteudo && <TextoRicoSeguro texto={pagina.conteudo} className="mt-8" />}
    </article>
  )
}

type ContatoProps = {
  /** Contato e redes das Configurações do site (#10). */
  settings: Pick<SiteSettings, 'contato' | 'redes'>
  /** Página de slug "contato", se existir: o texto dela vem antes dos canais. */
  pagina: Pagina | null
}

/** Página /contato: texto da Página "contato" e os canais das Configurações. Sem formulário. */
export function ContatoContent({ settings, pagina }: ContatoProps) {
  const { contato, redes } = settings
  const temCanais = Boolean(contato.email || contato.telefone)
  const temAlgo = temCanais || redes.length > 0

  return (
    <article className="mx-auto max-w-4xl px-4 py-12 wrap-anywhere">
      <h1 className={tituloClasses}>Contato</h1>

      {pagina?.conteudo && <TextoRicoSeguro texto={pagina.conteudo} className="mt-8" />}

      {temCanais && (
        <section aria-labelledby="contato-canais" className="mt-12">
          <h2 id="contato-canais" className={subtituloClasses}>
            Fale com a gente
          </h2>
          <dl className="mt-4 space-y-4 text-lg">
            {contato.email && (
              <div>
                <dt className="font-bold">E-mail</dt>
                <dd>
                  <a href={`mailto:${contato.email}`} className={`${linkClasses} break-all`}>
                    {contato.email}
                  </a>
                </dd>
              </div>
            )}
            {contato.telefone && (
              <div>
                <dt className="font-bold">WhatsApp / telefone</dt>
                <dd>
                  <a href={contato.telefone.href} className={linkClasses}>
                    {contato.telefone.label}
                  </a>
                </dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {redes.length > 0 && (
        <section aria-labelledby="contato-redes" className="mt-12">
          <h2 id="contato-redes" className={subtituloClasses}>
            Redes sociais
          </h2>
          <ul className="mt-4 space-y-2 text-lg">
            {redes.map((rede) => (
              <li key={`${rede.label}-${rede.href}`}>
                <a href={rede.href} target="_blank" rel="noopener noreferrer" className={linkClasses}>
                  {rede.label}
                  <span className="sr-only"> (abre em nova aba)</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!temAlgo && !pagina?.conteudo && <p className="mt-6 text-cinza-700">{CONTATO_VAZIO_MSG}</p>}
    </article>
  )
}
