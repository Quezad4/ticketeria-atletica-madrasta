import type { Access, PayloadRequest, Where } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { gestaoAtual, idsDeMidiaPublica, lerDiretoria, lerMidia } from './conteudo-publico'
import { USUARIO_ADMIN, USUARIO_PORTARIA, USUARIO_SEM_PAPEL } from './usuarios-de-teste'

type AccessArgs = Parameters<Access>[0]

type Membro = { gestao: number; foto?: unknown }

type Banco = {
  diretoria?: Membro[]
  logo?: unknown
  patrocinadores?: { logo?: unknown }[]
  modalidades?: { imagem?: unknown }[]
  competicoes?: { imagens?: unknown }[]
  paginas?: { imagem?: unknown }[]
  paginaInicial?: { destaque?: { imagem?: unknown } | null; quemSomos?: { imagem?: unknown } | null }
}

// Banco falso: responde às consultas que as regras fazem e registra cada uma.
function fakeReq(banco: Banco, user: unknown = null) {
  const find = vi.fn(async (args: { collection: string; where?: Where; sort?: string; limit?: number; overrideAccess?: boolean }) => {
    if (args.collection === 'diretoria') {
      let docs = [...(banco.diretoria ?? [])]
      const ano = (args.where?.gestao as { equals?: number } | undefined)?.equals
      if (ano !== undefined) docs = docs.filter((doc) => doc.gestao === ano)
      if (args.sort === '-gestao') docs.sort((a, b) => b.gestao - a.gestao)
      if (args.limit) docs = docs.slice(0, args.limit)
      return { docs }
    }
    const docs = (banco as Record<string, unknown[] | undefined>)[args.collection]
    if (!docs) throw new Error(`coleção inesperada: ${args.collection}`)
    return { docs }
  })
  const findGlobal = vi.fn(async (args: { slug: string }) => {
    if (args.slug === 'configuracoes-do-site') return { logo: banco.logo ?? null }
    if (args.slug === 'pagina-inicial') return { ...banco.paginaInicial }
    throw new Error(`global inesperado: ${args.slug}`)
  })
  const req = { user, context: {}, payload: { find, findGlobal } } as unknown as PayloadRequest
  return { req, find, findGlobal }
}


const banco: Banco = {
  diretoria: [
    { gestao: 2025, foto: 1 },
    { gestao: 2026, foto: 2 },
    { gestao: 2026 },
    { gestao: 2024, foto: 3 },
    // Mesma foto numa gestão anterior e na atual: continua pública.
    { gestao: 2025, foto: 4 },
    { gestao: 2026, foto: 4 },
    // Foto de gestão anterior também usada como imagem de modalidade.
    { gestao: 2025, foto: 5 },
  ],
  logo: 10,
  patrocinadores: [{ logo: 11 }, { logo: { id: 12 } }],
  modalidades: [{ imagem: 5 }, { imagem: null }],
  competicoes: [{ imagens: [13, 14] }, { imagens: [] }],
  paginas: [{ imagem: 15 }, {}],
  paginaInicial: { destaque: { imagem: 16 }, quemSomos: { imagem: { id: 17 } } },
}

describe('gestaoAtual', () => {
  it('é a gestão mais recente, lida sem as regras de acesso', async () => {
    const { req, find } = fakeReq(banco)
    expect(await gestaoAtual(req.payload, req)).toBe(2026)
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ sort: '-gestao', limit: 1, overrideAccess: true }))
  })

  it('é null sem nenhum membro', async () => {
    const { req } = fakeReq({ diretoria: [] })
    expect(await gestaoAtual(req.payload, req)).toBeNull()
  })
})

describe('leitura da Diretoria', () => {
  it('admin lê todas as gestões, sem consultar o banco', async () => {
    const { req, find } = fakeReq(banco, USUARIO_ADMIN)
    expect(await lerDiretoria({ req } as AccessArgs)).toBe(true)
    expect(find).not.toHaveBeenCalled()
  })

  it('visitante lê só a gestão atual', async () => {
    const { req } = fakeReq(banco)
    expect(await lerDiretoria({ req } as AccessArgs)).toEqual({ gestao: { equals: 2026 } })
  })

  it('portaria e usuário sem papel leem como visitante, só a gestão atual (issue #59)', async () => {
    for (const user of [USUARIO_PORTARIA, USUARIO_SEM_PAPEL]) {
      const { req } = fakeReq(banco, user)
      expect(await lerDiretoria({ req } as AccessArgs)).toEqual({ gestao: { equals: 2026 } })
    }
  })

  it('cadastrar uma gestão nova tira a anterior do público sozinha', async () => {
    const { req } = fakeReq({ diretoria: [...banco.diretoria!, { gestao: 2027 }] })
    expect(await lerDiretoria({ req } as AccessArgs)).toEqual({ gestao: { equals: 2027 } })
  })

  it('sem nenhum membro, não há o que filtrar', async () => {
    const { req } = fakeReq({ diretoria: [] })
    expect(await lerDiretoria({ req } as AccessArgs)).toBe(true)
  })
})

describe('leitura da Mídia', () => {
  it('admin lê todas as imagens, sem consultar o banco', async () => {
    const { req, find, findGlobal } = fakeReq(banco, USUARIO_ADMIN)
    expect(await lerMidia({ req } as AccessArgs)).toBe(true)
    expect(find).not.toHaveBeenCalled()
    expect(findGlobal).not.toHaveBeenCalled()
  })

  it('visitante lê só imagens em uso público: gestão atual, logo, patrocinadores, modalidades, competições, páginas e Página inicial', async () => {
    const { req } = fakeReq(banco)
    // Fica de fora: 1 e 3, usadas só por gestões anteriores.
    expect(await lerMidia({ req } as AccessArgs)).toEqual({ id: { in: [2, 4, 5, 10, 11, 12, 13, 14, 15, 16, 17] } })
  })

  it('portaria lê como visitante, só imagens em uso público (issue #59)', async () => {
    const { req } = fakeReq(banco, USUARIO_PORTARIA)
    expect(await lerMidia({ req } as AccessArgs)).toEqual({ id: { in: [2, 4, 5, 10, 11, 12, 13, 14, 15, 16, 17] } })
  })

  it('depois da troca de gestão, as fotos da gestão que saiu deixam de ser públicas', async () => {
    const { req } = fakeReq({ ...banco, diretoria: [...banco.diretoria!, { gestao: 2027, foto: 1 }] })
    expect(await lerMidia({ req } as AccessArgs)).toEqual({ id: { in: [1, 5, 10, 11, 12, 13, 14, 15, 16, 17] } })
  })

  it('sem nada em uso público, o filtro não libera nenhuma imagem', async () => {
    const { req } = fakeReq({ diretoria: [{ gestao: 2025, foto: 1 }], patrocinadores: [], modalidades: [], competicoes: [], paginas: [] })
    // Nenhum membro na gestão atual tem foto.
    expect(await lerMidia({ req } as AccessArgs)).toEqual({ id: { in: [1] } })

    const vazio = fakeReq({ diretoria: [], patrocinadores: [], modalidades: [], competicoes: [], paginas: [] })
    expect(await lerMidia({ req: vazio.req } as AccessArgs)).toEqual({ id: { in: [] } })
  })

  it('as imagens da Página inicial são lidas dentro dos grupos, só o campo da imagem', async () => {
    const { req, findGlobal } = fakeReq(banco)
    await idsDeMidiaPublica(req)
    expect(findGlobal).toHaveBeenCalledWith(expect.objectContaining({ slug: 'pagina-inicial', select: { destaque: { imagem: true } } }))
    expect(findGlobal).toHaveBeenCalledWith(expect.objectContaining({ slug: 'pagina-inicial', select: { quemSomos: { imagem: true } } }))
  })

  it('Página inicial sem imagem, ou ainda nunca salva, não libera nada', async () => {
    for (const paginaInicial of [{}, { destaque: null, quemSomos: null }, { destaque: { imagem: null }, quemSomos: {} }]) {
      const { req } = fakeReq({ diretoria: [], patrocinadores: [], modalidades: [], competicoes: [], paginas: [], paginaInicial })
      expect(await lerMidia({ req } as AccessArgs), JSON.stringify(paginaInicial)).toEqual({ id: { in: [] } })
    }
  })

  it('as consultas internas ignoram as regras de acesso e não populam nada', async () => {
    const { req, find, findGlobal } = fakeReq(banco)
    await idsDeMidiaPublica(req)
    for (const [args] of [...find.mock.calls, ...findGlobal.mock.calls]) {
      expect(args).toMatchObject({ overrideAccess: true, depth: 0, req })
    }
  })

  it('no mesmo pedido, consulta o banco uma vez só', async () => {
    const { req, find, findGlobal } = fakeReq(banco)
    await lerMidia({ req } as AccessArgs)
    const consultas = find.mock.calls.length + findGlobal.mock.calls.length
    await lerMidia({ req } as AccessArgs)
    await lerDiretoria({ req } as AccessArgs)
    expect(find.mock.calls.length + findGlobal.mock.calls.length).toBe(consultas)
  })
})
