// Formato de slug (a parte final do endereço), igual para Competições e
// Páginas. Funções puras, testadas em competicoes.test.ts e paginas.test.ts.

export const SLUG_MAX_LENGTH = 60

/** Letras minúsculas sem acento, números e hífens entre eles: "maior-inter". */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isValidSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= SLUG_MAX_LENGTH && SLUG_PATTERN.test(value)
}

// ------------------------------------------------------- slug da cópia (#41)
// Ao duplicar, o Payload acrescentaria " - Copy" ao slug (campo único), o que
// não passa no formato acima. A cópia recebe "<slug>-copia", e "-copia-2",
// "-copia-3"... se já existir, cortando o fim do slug original para caber
// nos 60 caracteres.

/** Sufixo da n-ésima cópia: "-copia", "-copia-2", "-copia-3"... */
export function sufixoDaCopia(n: number): string {
  return n <= 1 ? '-copia' : `-copia-${n}`
}

/**
 * Slug da n-ésima cópia de `original`, com no máximo 60 caracteres. Se for
 * preciso cortar o original, o corte não deixa hífen sobrando no fim.
 */
export function slugDaCopia(original: string, n = 1): string {
  const sufixo = sufixoDaCopia(n)
  const base = original.slice(0, SLUG_MAX_LENGTH - sufixo.length).replace(/-+$/, '')
  return `${base}${sufixo}`
}

/** Os `quantidade` candidatos a slug da cópia, a partir da `inicio`-ésima. */
export function candidatosDaCopia(original: string, inicio: number, quantidade: number): string[] {
  return Array.from({ length: quantidade }, (_, i) => slugDaCopia(original, inicio + i))
}

// ------------------------------------------------------ slug repetido (#53)
// O índice único do banco recusaria com "Value must be unique" (texto do
// Payload, em inglês). O validate do slug confere antes e recusa em
// português, no mesmo estilo das outras recusas do slug.

export function mensagemSlugEmUso(slug: string): string {
  return `O slug "${slug}" já está em uso. Escolha outro.`
}
