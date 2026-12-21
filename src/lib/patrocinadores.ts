// Regras da faixa de patrocinadores (issue #14), sem acesso ao banco, para
// serem testadas isoladamente: quem aparece e em que ordem.

import { isSafeHttpUrl } from './validators'

/** Logo do patrocinador já pronto para a página. */
export type PatrocinadorLogo = { url: string; width: number | null; height: number | null }

export type Patrocinador = {
  id: number | string
  nome: string
  logo: PatrocinadorLogo
  /** Só http:// ou https://; null quando não há link (o logo aparece sem link). */
  link: string | null
}

/** Formato do documento da coleção Patrocinadores lido com depth 1 (logo populado). */
export type PatrocinadorDoc = {
  id: number | string
  nome?: string | null
  link?: string | null
  ordem?: number | null
  ativo?: boolean | null
  logo?: number | string | { url?: string | null; width?: number | null; height?: number | null } | null
}

function text(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

function toLogo(logo: PatrocinadorDoc['logo']): PatrocinadorLogo | null {
  // Sem depth (só o id) ou imagem apagada: sem logo não há o que mostrar.
  if (!logo || typeof logo !== 'object') return null
  const url = text(logo.url)
  if (!url) return null
  return {
    url,
    width: typeof logo.width === 'number' ? logo.width : null,
    height: typeof logo.height === 'number' ? logo.height : null,
  }
}

// Ordem crescente; sem ordem vai para o fim. Empate: nome em ordem alfabética.
function compare(a: PatrocinadorDoc & { nome: string }, b: PatrocinadorDoc & { nome: string }): number {
  const ordemA = typeof a.ordem === 'number' ? a.ordem : Number.POSITIVE_INFINITY
  const ordemB = typeof b.ordem === 'number' ? b.ordem : Number.POSITIVE_INFINITY
  if (ordemA !== ordemB) return ordemA < ordemB ? -1 : 1
  return a.nome.localeCompare(b.nome, 'pt-BR')
}

/**
 * Patrocinadores da faixa: só os ativos, com nome e logo, ordenados pelo
 * campo ordem. Um link que não seja http(s) é descartado (o logo aparece sem
 * link), mesmo que tenha passado por fora da validação do painel.
 */
export function toPatrocinadores(docs: PatrocinadorDoc[]): Patrocinador[] {
  return docs
    .filter((doc) => doc.ativo === true && text(doc.nome) !== '')
    .map((doc) => ({ ...doc, nome: text(doc.nome) }))
    .sort(compare)
    .flatMap((doc) => {
      const logo = toLogo(doc.logo)
      if (!logo) return []
      const link = isSafeHttpUrl(doc.link) ? doc.link.trim() : null
      return [{ id: doc.id, nome: doc.nome, logo, link }]
    })
}
