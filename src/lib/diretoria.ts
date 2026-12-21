// Regras da página /diretoria (issue #11), sem acesso ao banco, para serem
// testadas isoladamente: qual gestão aparece e como os membros se agrupam.

/** Setores da diretoria, na ordem em que aparecem na página. */
export const SETORES = [
  { value: 'presidencia', label: 'Presidência' },
  { value: 'secretaria-tesouraria', label: 'Secretaria e Tesouraria' },
  { value: 'esportivo', label: 'Esportivo' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'bazar', label: 'Bazar' },
  { value: 'eventos', label: 'Eventos' },
  { value: 'associacao', label: 'Associação' },
  { value: 'patrocinio', label: 'Patrocínio' },
] as const

export type Setor = (typeof SETORES)[number]['value']

/** Primeiro e último ano aceitos no campo gestão (evita erro de digitação, como 20226). */
export const GESTAO_MIN = 2000
export const GESTAO_MAX = 2100

/** Foto do membro já pronta para a página. */
export type MembroFoto = { url: string; alt: string; width: number | null; height: number | null }

export type Membro = {
  id: number | string
  nome: string
  cargo: string | null
  foto: MembroFoto | null
}

export type GrupoDoSetor = { setor: Setor; titulo: string; membros: Membro[] }

export type DiretoriaView = { ano: number; setores: GrupoDoSetor[] }

/** Formato do documento da coleção Diretoria lido com depth 1 (foto populada). */
export type DiretoriaDoc = {
  id: number | string
  nome?: string | null
  cargo?: string | null
  setor?: string | null
  gestao?: number | null
  ordem?: number | null
  foto?: number | string | { url?: string | null; alt?: string | null; width?: number | null; height?: number | null } | null
}

function text(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** Ano da gestão mais recente entre os documentos, ou null se não houver nenhum válido. */
export function latestGestao(docs: DiretoriaDoc[]): number | null {
  let latest: number | null = null
  for (const doc of docs) {
    if (typeof doc.gestao === 'number' && Number.isInteger(doc.gestao) && (latest === null || doc.gestao > latest)) {
      latest = doc.gestao
    }
  }
  return latest
}

function toFoto(foto: DiretoriaDoc['foto'], nome: string): MembroFoto | null {
  // Sem depth (só o id) ou sem arquivo: a página usa a imagem padrão.
  if (!foto || typeof foto !== 'object') return null
  const url = text(foto.url)
  if (!url) return null
  return {
    url,
    alt: text(foto.alt) || `Foto de ${nome}`,
    width: typeof foto.width === 'number' ? foto.width : null,
    height: typeof foto.height === 'number' ? foto.height : null,
  }
}

// Ordem crescente; sem ordem vai para o fim do setor. Empate: nome em ordem alfabética.
function compareMembros(a: DiretoriaDoc & { nome: string }, b: DiretoriaDoc & { nome: string }): number {
  const ordemA = typeof a.ordem === 'number' ? a.ordem : Number.POSITIVE_INFINITY
  const ordemB = typeof b.ordem === 'number' ? b.ordem : Number.POSITIVE_INFINITY
  if (ordemA !== ordemB) return ordemA < ordemB ? -1 : 1
  return a.nome.localeCompare(b.nome, 'pt-BR')
}

/**
 * Agrupa os membros por setor, na ordem de SETORES, e ordena cada setor pelo
 * campo ordem. Setor sem membros não entra; membro sem nome ou com setor
 * desconhecido é ignorado.
 */
export function groupBySetor(docs: DiretoriaDoc[]): GrupoDoSetor[] {
  return SETORES.map(({ value, label }) => {
    const membros = docs
      .filter((doc) => doc.setor === value && text(doc.nome) !== '')
      .map((doc) => ({ ...doc, nome: text(doc.nome) }))
      .sort(compareMembros)
      .map((doc) => ({
        id: doc.id,
        nome: doc.nome,
        cargo: text(doc.cargo) || null,
        foto: toFoto(doc.foto, doc.nome),
      }))
    return { setor: value, titulo: label, membros }
  }).filter((grupo) => grupo.membros.length > 0)
}

/**
 * Monta a página: só a gestão mais recente, agrupada por setor. Devolve null
 * quando não há nenhum membro para mostrar.
 */
export function toDiretoriaView(docs: DiretoriaDoc[]): DiretoriaView | null {
  const ano = latestGestao(docs)
  if (ano === null) return null
  const setores = groupBySetor(docs.filter((doc) => doc.gestao === ano))
  return setores.length > 0 ? { ano, setores } : null
}
