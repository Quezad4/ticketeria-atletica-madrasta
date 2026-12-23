import Image from 'next/image'
import Link from 'next/link'

import { CompeticaoCardItem } from '@/components/competicoes/Competicoes'
import { TextoRicoSeguro } from '@/components/texto-rico/TextoRico'
import type { CompeticaoCard } from '@/lib/competicoes'
import { type Botao, CHAMADAS, type Destaque, type PaginaInicial, type QuemSomos, TITULO_PADRAO } from '@/lib/pagina-inicial'
import type { ImagemDestaque } from '@/lib/paginas'

// Página inicial (issue #16), nesta ordem: destaque, Quem somos, chamadas,
// cards das competições. A faixa de patrocinadores vem depois, na própria
// página. Seção sem conteúdo não aparece.

// Proporção usada só se o Payload não tiver gravado as dimensões da imagem.
const FALLBACK_SIZE = { width: 1200, height: 800 }

const h2Classes = 'font-display text-2xl font-bold uppercase tracking-wider desktop:text-3xl'

function Foto({ imagem, className }: { imagem: ImagemDestaque; className: string }) {
  return (
    // A imagem já sai do /api/media do Payload; dispensa o otimizador.
    <Image
      src={imagem.url}
      alt={imagem.alt}
      width={imagem.width ?? FALLBACK_SIZE.width}
      height={imagem.height ?? FALLBACK_SIZE.height}
      unoptimized
      className={className}
    />
  )
}

function BotaoDestaque({ botao }: { botao: Botao }) {
  const classes =
    'mt-8 inline-block border-2 border-branco px-6 py-3 font-display font-bold uppercase tracking-wider hover:bg-branco hover:text-preto focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-branco'
  return botao.externo ? (
    <a href={botao.href} target="_blank" rel="noopener noreferrer" className={classes}>
      {botao.texto}
      <span className="sr-only"> (abre em nova aba)</span>
    </a>
  ) : (
    <Link href={botao.href} className={classes}>
      {botao.texto}
    </Link>
  )
}

/** Topo da home. Sem destaque cadastrado, só o nome da Atlética. */
function DestaqueSecao({ destaque }: { destaque: Destaque | null }) {
  if (!destaque) {
    return (
      <section className="mx-auto flex max-w-6xl items-center justify-center px-4 py-24">
        <h1 className="text-center font-display text-4xl font-bold uppercase tracking-wider desktop:text-6xl">
          {TITULO_PADRAO}
        </h1>
      </section>
    )
  }

  return (
    <section data-secao="destaque" className="bg-preto text-branco">
      {/* wrap-anywhere: palavra muito longa quebra a linha em vez de criar rolagem lateral. */}
      <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-16 wrap-anywhere desktop:grid-cols-2 desktop:py-24">
        <div>
          <h1 className="font-display text-4xl font-bold uppercase tracking-wider desktop:text-6xl">
            {destaque.titulo ?? TITULO_PADRAO}
          </h1>
          {destaque.subtitulo && (
            <p className="mt-4 whitespace-pre-line text-lg text-cinza-200 desktop:text-xl">{destaque.subtitulo}</p>
          )}
          {destaque.botao && <BotaoDestaque botao={destaque.botao} />}
        </div>
        {destaque.imagem && <Foto imagem={destaque.imagem} className="block h-auto w-full bg-cinza-800" />}
      </div>
    </section>
  )
}

function QuemSomosSecao({ quemSomos }: { quemSomos: QuemSomos }) {
  return (
    <section data-secao="quem-somos" aria-labelledby="quem-somos-titulo" className="mx-auto max-w-6xl px-4 py-16">
      <div className={`grid items-start gap-8 wrap-anywhere ${quemSomos.imagem ? 'desktop:grid-cols-2' : ''}`}>
        <div>
          <h2 id="quem-somos-titulo" className={h2Classes}>
            {quemSomos.titulo}
          </h2>
          {quemSomos.texto && <TextoRicoSeguro texto={quemSomos.texto} className="mt-6" />}
        </div>
        {quemSomos.imagem && <Foto imagem={quemSomos.imagem} className="block h-auto w-full bg-cinza-200" />}
      </div>
    </section>
  )
}

function ChamadasSecao() {
  return (
    <section data-secao="chamadas" aria-label="Conheça a Atlética" className="border-y border-cinza-200 bg-cinza-50">
      <ul className="mx-auto grid max-w-6xl gap-6 px-4 py-12 desktop:grid-cols-3">
        {CHAMADAS.map((chamada) => (
          // O link do título cobre o card todo (after:absolute), com um só link por card.
          <li
            key={chamada.href}
            className="relative border border-cinza-200 bg-branco p-6 focus-within:outline focus-within:outline-2 focus-within:outline-preto"
          >
            <h2 className="font-display text-xl font-bold uppercase tracking-wider">
              <Link href={chamada.href} className="after:absolute after:inset-0 hover:underline focus:outline-none">
                {chamada.titulo}
              </Link>
            </h2>
            <p className="mt-2 text-cinza-700">{chamada.texto}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

function CompeticoesSecao({ competicoes }: { competicoes: CompeticaoCard[] }) {
  return (
    <section data-secao="competicoes" aria-labelledby="home-competicoes" className="mx-auto max-w-6xl px-4 py-16">
      <h2 id="home-competicoes" className={h2Classes}>
        Competições
      </h2>
      <ul className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 desktop:grid-cols-3">
        {competicoes.map((competicao) => (
          <CompeticaoCardItem key={competicao.id} competicao={competicao} nivel="h3" />
        ))}
      </ul>
    </section>
  )
}

type Props = {
  paginaInicial: PaginaInicial
  competicoes: CompeticaoCard[]
}

/** Conteúdo da home, antes da faixa de patrocinadores. */
export function PaginaInicialContent({ paginaInicial, competicoes }: Props) {
  return (
    <>
      <DestaqueSecao destaque={paginaInicial.destaque} />
      {paginaInicial.quemSomos && <QuemSomosSecao quemSomos={paginaInicial.quemSomos} />}
      <ChamadasSecao />
      {competicoes.length > 0 && <CompeticoesSecao competicoes={competicoes} />}
    </>
  )
}
