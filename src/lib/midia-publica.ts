// Quais imagens da Mídia um visitante sem login pode ver (issue #27), sem
// acesso ao banco, para serem testadas isoladamente.
//
// Regra: uma imagem é pública só quando aparece no site. A foto de um membro
// da Diretoria aparece só enquanto ele é da gestão atual; as imagens dos
// campos abaixo aparecem sempre. Imagem que não está em nenhum desses usos
// (de gestão anterior, de membro excluído ou ainda não usada) fica visível
// só para quem está logado no /admin.

import type { SelectIncludeType } from 'payload'

import { MAIOR_ID_DE_MIDIA } from './midia'

/** Coleção da Diretoria. Igual a DIRETORIA_SLUG, repetido para não criar import circular com as regras de acesso. */
export const DIRETORIA = 'diretoria'

/** Campo da foto do membro da Diretoria: pública só na gestão atual. */
export const CAMPO_FOTO_DA_DIRETORIA = 'foto'

export type UsoPublicoDeMidia =
  | { tipo: 'colecao'; slug: 'competicoes' | 'modalidades' | 'paginas' | 'patrocinadores'; campo: string }
  | { tipo: 'global'; slug: 'configuracoes-do-site' | 'pagina-inicial'; campo: string }

/**
 * Campos de imagem cujo conteúdo é sempre público. Campo de imagem novo numa
 * coleção ou global precisa entrar aqui (ou ser tratado como a Diretoria):
 * o teste midia-publica.test.ts quebra enquanto isso não for decidido.
 * Campo dentro de grupo usa o caminho com ponto (ex.: destaque.imagem).
 */
export const USOS_PUBLICOS_DE_MIDIA: readonly UsoPublicoDeMidia[] = [
  { tipo: 'global', slug: 'configuracoes-do-site', campo: 'logo' },
  { tipo: 'colecao', slug: 'patrocinadores', campo: 'logo' },
  { tipo: 'colecao', slug: 'modalidades', campo: 'imagem' },
  { tipo: 'colecao', slug: 'competicoes', campo: 'imagens' },
  // Toda página é de leitura pública, inclusive a imagem da de contato, que a /contato não mostra.
  { tipo: 'colecao', slug: 'paginas', campo: 'imagem' },
  { tipo: 'global', slug: 'pagina-inicial', campo: 'destaque.imagem' },
  { tipo: 'global', slug: 'pagina-inicial', campo: 'quemSomos.imagem' },
]

/** Select do Payload que traz só o campo, inclusive dentro de grupo: destaque.imagem vira { destaque: { imagem: true } }. */
export function selectDoCampo(campo: string): SelectIncludeType {
  const partes = campo.split('.')
  let select: SelectIncludeType = { [partes[partes.length - 1]]: true }
  for (const parte of partes.slice(0, -1).reverse()) select = { [parte]: select }
  return select
}

/** Valor do campo no documento, seguindo o caminho com ponto. Caminho que não existe devolve undefined. */
export function valorDoCampo(doc: unknown, campo: string): unknown {
  let valor = doc
  for (const parte of campo.split('.')) {
    if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) return undefined
    valor = (valor as Record<string, unknown>)[parte]
  }
  return valor
}

function idValido(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isInteger(valor) && valor >= 1 && valor <= MAIOR_ID_DE_MIDIA
}

/**
 * Ids de Mídia guardados num campo de imagem, lido com depth 0 (só o id) ou
 * populado (objeto com id). Aceita campo simples ou com várias imagens.
 * Vazio, nulo ou formato inesperado não entra.
 *
 * Diferente do idsDoCampo de midia.ts, que olha o valor que chega para ser
 * salvo e mantém id inválido para o validador recusar com mensagem; aqui o
 * valor já está no banco e só interessa o id que pode ser liberado.
 */
export function idsSalvosNoCampo(valor: unknown): number[] {
  const itens = Array.isArray(valor) ? valor : [valor]
  const ids: number[] = []
  for (const item of itens) {
    const id = item !== null && typeof item === 'object' && 'id' in item ? (item as { id: unknown }).id : item
    if (idValido(id)) ids.push(id)
  }
  return ids
}

/** Junta os ids de vários campos, sem repetir, em ordem crescente. */
export function juntarIds(listas: Iterable<number[]>): number[] {
  const todos = new Set<number>()
  for (const lista of listas) for (const id of lista) todos.add(id)
  return [...todos].sort((a, b) => a - b)
}
