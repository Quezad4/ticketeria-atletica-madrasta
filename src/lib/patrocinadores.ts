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

// Quantos nomes a mensagem de logo em uso lista antes de resumir ("e mais N").
const NOMES_NA_MENSAGEM = 3

function listaComE(itens: string[]): string {
  if (itens.length <= 1) return itens.join('')
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`
}

/**
 * Mensagem para quem tenta apagar da Mídia uma imagem que ainda é logo de
 * patrocinador (ativo ou inativo). O logo é obrigatório, então a exclusão é
 * recusada e a pessoa precisa trocar o logo ou excluir o patrocinador antes.
 */
export function mensagemLogoEmUso(nomes: (string | null | undefined)[]): string {
  const validos = nomes.map(text).filter((nome) => nome !== '')
  const total = Math.max(validos.length, nomes.length)
  const citados = validos.slice(0, NOMES_NA_MENSAGEM).map((nome) => `"${nome}"`)
  const resto = total - citados.length
  if (resto > 0 && citados.length > 0) citados.push(`mais ${resto}`)

  if (total <= 1) {
    const quem = validos.length === 1 ? ` ${citados[0]}` : ''
    return `Esta imagem é o logo do patrocinador${quem}. Troque o logo ou exclua o patrocinador antes de apagar a imagem.`
  }
  const quem = validos.length > 0 ? ` ${listaComE(citados)}` : ''
  return `Esta imagem é o logo dos patrocinadores${quem}. Troque os logos ou exclua os patrocinadores antes de apagar a imagem.`
}
