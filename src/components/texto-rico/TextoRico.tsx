import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import { type JSXConvertersFunction, RichText } from '@payloadcms/richtext-lexical/react'
import type { ReactNode } from 'react'

import { safeHref, type TextoRico } from '@/lib/rich-text'

// Texto rico de Competições e Páginas, com o mesmo estilo e o mesmo filtro de
// links nos dois lugares.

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

/** Texto rico já conferido por `toTexto` (não vazio). */
export function TextoRicoSeguro({ texto, className = '' }: { texto: TextoRico; className?: string }) {
  return (
    <RichText
      data={texto as unknown as SerializedEditorState}
      converters={converters}
      className={`${className} ${TEXTO_CLASSES}`.trim()}
    />
  )
}
