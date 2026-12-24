import type { Access, Payload, PayloadRequest, Where } from 'payload'

import {
  CAMPO_FOTO_DA_DIRETORIA,
  DIRETORIA,
  USOS_PUBLICOS_DE_MIDIA,
  type UsoPublicoDeMidia,
  idsSalvosNoCampo,
  juntarIds,
  selectDoCampo,
  valorDoCampo,
} from '../lib/midia-publica'

import { ehAdmin } from './index'

// Leitura pública só do que aparece no site (issue #27): da Diretoria, só a
// gestão atual; da Mídia, só imagens em uso público. O admin continua lendo
// tudo. A portaria (issue #59) lê como visitante, porque não entra no /admin.
//
// As consultas internas usam overrideAccess: true só para descobrir o que é
// público (ano da gestão atual e ids de imagens em uso). O visitante recebe
// apenas um filtro (where), que o Payload aplica em REST, GraphQL, Local API
// com overrideAccess: false e no download do arquivo (/api/media/file/...).

// Resultado guardado no req.context, para não repetir as consultas quando o
// Payload checa o acesso várias vezes no mesmo pedido (ex.: foto populada de
// vários membros). Só vale para visitante, que não grava nada.
const CACHE_GESTAO = 'conteudoPublico:gestaoAtual'
const CACHE_MIDIA = 'conteudoPublico:idsDeMidia'

/**
 * Ano da gestão atual: a mais recente cadastrada, a mesma regra da página
 * /diretoria. Ao cadastrar uma gestão nova, a anterior deixa de ser a atual.
 * Devolve null se não houver nenhum membro.
 */
export async function gestaoAtual(payload: Payload, req?: PayloadRequest): Promise<number | null> {
  const { docs } = await payload.find({
    collection: DIRETORIA,
    sort: '-gestao',
    limit: 1,
    depth: 0,
    select: { gestao: true },
    overrideAccess: true,
    req,
  })
  const ano = docs[0]?.gestao
  return typeof ano === 'number' ? ano : null
}

function lembrar<T>(req: PayloadRequest, chave: string, calcular: () => Promise<T>): Promise<T> {
  const guardado = req.context[chave] as Promise<T> | undefined
  if (guardado) return guardado
  const promessa = calcular()
  req.context[chave] = promessa
  return promessa
}

function gestaoAtualDoPedido(req: PayloadRequest): Promise<number | null> {
  return lembrar(req, CACHE_GESTAO, () => gestaoAtual(req.payload, req))
}

async function idsDoUso(req: PayloadRequest, uso: UsoPublicoDeMidia): Promise<number[]> {
  const select = selectDoCampo(uso.campo)
  if (uso.tipo === 'global') {
    const doc = await req.payload.findGlobal({ slug: uso.slug, depth: 0, select, overrideAccess: true, req })
    return idsSalvosNoCampo(valorDoCampo(doc, uso.campo))
  }
  const { docs } = await req.payload.find({
    collection: uso.slug,
    pagination: false,
    depth: 0,
    select,
    overrideAccess: true,
    req,
  })
  return docs.flatMap((doc) => idsSalvosNoCampo(valorDoCampo(doc, uso.campo)))
}

async function idsDasFotosDaGestaoAtual(req: PayloadRequest): Promise<number[]> {
  const ano = await gestaoAtualDoPedido(req)
  if (ano === null) return []
  const { docs } = await req.payload.find({
    collection: DIRETORIA,
    where: { gestao: { equals: ano } },
    pagination: false,
    depth: 0,
    select: { [CAMPO_FOTO_DA_DIRETORIA]: true },
    overrideAccess: true,
    req,
  })
  return docs.flatMap((doc) => idsSalvosNoCampo((doc as unknown as Record<string, unknown>)[CAMPO_FOTO_DA_DIRETORIA]))
}

/** Ids de todas as imagens que aparecem no site para qualquer visitante. */
export function idsDeMidiaPublica(req: PayloadRequest): Promise<number[]> {
  return lembrar(req, CACHE_MIDIA, async () =>
    juntarIds(await Promise.all([idsDasFotosDaGestaoAtual(req), ...USOS_PUBLICOS_DE_MIDIA.map((uso) => idsDoUso(req, uso))])),
  )
}

/** Diretoria: admin lê tudo; visitante e portaria, só os membros da gestão atual. */
export const lerDiretoria: Access = async ({ req }) => {
  if (ehAdmin(req.user)) return true
  const ano = await gestaoAtualDoPedido(req)
  // Coleção vazia: não há nada a esconder.
  if (ano === null) return true
  const where: Where = { gestao: { equals: ano } }
  return where
}

/**
 * Mídia: admin lê tudo; visitante e portaria, só imagens em uso público.
 * Imagem fora da lista dá 404 na API e 403 no arquivo. Lista vazia não libera nada.
 */
export const lerMidia: Access = async ({ req }) => {
  if (ehAdmin(req.user)) return true
  const where: Where = { id: { in: await idsDeMidiaPublica(req) } }
  return where
}
