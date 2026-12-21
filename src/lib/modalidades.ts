// Regras da página /modalidades (issue #12), sem acesso ao banco, para serem
// testadas isoladamente: quais modalidades aparecem e em que ordem.

/** Imagem da modalidade já pronta para a página. */
export type ModalidadeImagem = { url: string; alt: string; width: number | null; height: number | null }

export type Modalidade = {
  id: number | string
  nome: string
  descricao: string | null
  imagem: ModalidadeImagem | null
}

/** Formato do documento da coleção Modalidades lido com depth 1 (imagem populada). */
export type ModalidadeDoc = {
  id: number | string
  nome?: string | null
  descricao?: string | null
  ordem?: number | null
  imagem?: number | string | { url?: string | null; alt?: string | null; width?: number | null; height?: number | null } | null
}

function text(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

function toImagem(imagem: ModalidadeDoc['imagem'], nome: string): ModalidadeImagem | null {
  // Sem depth (só o id) ou sem arquivo: a página usa a imagem padrão.
  if (!imagem || typeof imagem !== 'object') return null
  const url = text(imagem.url)
  if (!url) return null
  return {
    url,
    alt: text(imagem.alt) || nome,
    width: typeof imagem.width === 'number' ? imagem.width : null,
    height: typeof imagem.height === 'number' ? imagem.height : null,
  }
}

// Ordem crescente; sem ordem vai para o fim. Empate: nome em ordem alfabética.
function compare(a: ModalidadeDoc & { nome: string }, b: ModalidadeDoc & { nome: string }): number {
  const ordemA = typeof a.ordem === 'number' ? a.ordem : Number.POSITIVE_INFINITY
  const ordemB = typeof b.ordem === 'number' ? b.ordem : Number.POSITIVE_INFINITY
  if (ordemA !== ordemB) return ordemA < ordemB ? -1 : 1
  return a.nome.localeCompare(b.nome, 'pt-BR')
}

/** Modalidades para a página, ordenadas pelo campo ordem. Sem nome, não aparece. */
export function toModalidades(docs: ModalidadeDoc[]): Modalidade[] {
  return docs
    .filter((doc) => text(doc.nome) !== '')
    .map((doc) => ({ ...doc, nome: text(doc.nome) }))
    .sort(compare)
    .map((doc) => ({
      id: doc.id,
      nome: doc.nome,
      descricao: text(doc.descricao) || null,
      imagem: toImagem(doc.imagem, doc.nome),
    }))
}
