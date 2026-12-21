import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import { type JSXConvertersFunction, RichText } from '@payloadcms/richtext-lexical/react'
import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { type Competicao, type CompeticaoCard, type Imagem, safeHref } from '@/lib/competicoes'

// Proporção usada só se o Payload não tiver gravado as dimensões da imagem.
const FALLBACK_SIZE = { width: 800, height: 600 }

export const COMPETICOES_VAZIA_MSG = 'Nenhuma competição cadastrada ainda. Volte em breve!'

// Imagem padrão de competição sem imagem: um troféu em cinza, só decorativo
// (o nome está logo abaixo).
function ImagemPadrao() {
  return (
    <svg
      viewBox="0 0 80 60"
      aria-hidden="true"
      data-imagem-padrao=""
      className="block aspect-[4/3] w-full bg-cinza-200 text-cinza-400"
    >
      <g fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M30 14h20v12a10 10 0 0 1-20 0z" />
        <path d="M30 18h-6a6 6 0 0 0 6 8M50 18h6a6 6 0 0 1-6 8M40 36v6M32 46h16v-4H32z" />
      </g>
    </svg>
  )
}

function Foto({ imagem, className }: { imagem: Imagem; className: string }) {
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

export function CompeticaoCardItem({ competicao }: { competicao: CompeticaoCard }) {
  return (
    // O link do nome cobre o card todo (after:absolute), com um só link por card.
    <li className="relative min-w-0 border border-cinza-200 focus-within:outline focus-within:outline-2 focus-within:outline-preto">
      <article>
        {competicao.capa ? (
          <Foto imagem={competicao.capa} className="block aspect-[4/3] w-full bg-cinza-200 object-cover" />
        ) : (
          <ImagemPadrao />
        )}
        {/* wrap-anywhere: palavra muito longa quebra a linha em vez de criar rolagem lateral. */}
        <div className="p-4 wrap-anywhere">
          <h2 className="font-display text-xl font-bold uppercase tracking-wider">
            <Link
              href={`/competicoes/${competicao.slug}`}
              className="after:absolute after:inset-0 hover:underline focus:outline-none"
            >
              {competicao.nome}
            </Link>
          </h2>
          {competicao.resumo && <p className="mt-2 whitespace-pre-line text-cinza-700">{competicao.resumo}</p>}
        </div>
      </article>
    </li>
  )
}

/** Conteúdo da /competicoes: os cards ou, sem competições, um aviso. */
export function CompeticoesContent({ competicoes }: { competicoes: CompeticaoCard[] }) {
  return (
    <section className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="font-display text-3xl font-bold uppercase tracking-wider desktop:text-5xl">Competições</h1>
      {competicoes.length === 0 ? (
        <p className="mt-6 text-cinza-700">{COMPETICOES_VAZIA_MSG}</p>
      ) : (
        <ul className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 desktop:grid-cols-3">
          {competicoes.map((competicao) => (
            <CompeticaoCardItem key={competicao.id} competicao={competicao} />
          ))}
        </ul>
      )}
    </section>
  )
}

type LinkFields = { url?: unknown; newTab?: unknown }

/** Link do texto: só endereço seguro (safeHref); o resto vira texto comum. */
function LinkSeguro({ fields, children }: { fields: LinkFields; children: ReactNode }) {
  const href = safeHref(fields.url)
  if (!href) return <span>{children}</span>
  return fields.newTab === true ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    <a href={href}>{children}</a>
  )
}

const converters: JSXConvertersFunction = ({ defaultConverters }) => ({
  ...defaultConverters,
  link: ({ node, nodesToJSX }) => (
    <LinkSeguro fields={node.fields}>{nodesToJSX({ nodes: node.children })}</LinkSeguro>
  ),
  autolink: ({ node, nodesToJSX }) => (
    <LinkSeguro fields={node.fields}>{nodesToJSX({ nodes: node.children })}</LinkSeguro>
  ),
})

// Estilo do texto rico (sem plugin de tipografia): espaços, títulos, listas,
// citação e links.
const TEXTO_CLASSES = [
  'wrap-anywhere text-lg leading-relaxed',
  '[&_p]:mt-4 [&_p:first-child]:mt-0',
  '[&_h2]:mt-8 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:uppercase [&_h2]:tracking-wider',
  '[&_h3]:mt-6 [&_h3]:font-display [&_h3]:text-xl [&_h3]:font-bold [&_h3]:uppercase',
  '[&_ul]:mt-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:mt-4 [&_ol]:list-decimal [&_ol]:pl-6',
  '[&_blockquote]:mt-4 [&_blockquote]:border-l-4 [&_blockquote]:border-cinza-300 [&_blockquote]:pl-4 [&_blockquote]:text-cinza-700',
  '[&_a]:underline [&_a:hover]:text-cinza-700',
].join(' ')

/** Página /competicoes/[slug]: nome, texto, datas e galeria; o que estiver vazio não aparece. */
export function CompeticaoContent({ competicao }: { competicao: Competicao }) {
  return (
    <article className="mx-auto max-w-4xl px-4 py-12 wrap-anywhere">
      <p>
        <Link href="/competicoes" className="text-cinza-700 underline hover:text-preto">
          Todas as competições
        </Link>
      </p>
      <h1 className="mt-4 font-display text-3xl font-bold uppercase tracking-wider desktop:text-5xl">
        {competicao.nome}
      </h1>

      {competicao.texto && (
        <RichText
          data={competicao.texto as unknown as SerializedEditorState}
          converters={converters}
          className={`mt-8 ${TEXTO_CLASSES}`}
        />
      )}

      {competicao.datas.length > 0 && (
        <section aria-labelledby="datas" className="mt-12">
          <h2 id="datas" className="font-display text-2xl font-bold uppercase tracking-wider">
            Datas
          </h2>
          <ul className="mt-4 divide-y divide-cinza-200 border-y border-cinza-200">
            {competicao.datas.map((data, index) => (
              <li key={index} className="flex flex-col gap-1 py-3 sm:flex-row sm:gap-6">
                <time dateTime={data.iso} className="shrink-0 font-bold sm:w-56">
                  {data.texto}
                </time>
                <span>{data.descricao}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {competicao.galeria.length > 0 && (
        <section aria-labelledby="galeria" className="mt-12">
          <h2 id="galeria" className="font-display text-2xl font-bold uppercase tracking-wider">
            Galeria
          </h2>
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 desktop:grid-cols-3">
            {competicao.galeria.map((imagem, index) => (
              <li key={`${imagem.url}-${index}`} className="min-w-0">
                <a href={imagem.url} className="block focus:outline-2 focus:outline-preto">
                  <Foto imagem={imagem} className="block aspect-[4/3] w-full bg-cinza-200 object-cover" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  )
}
